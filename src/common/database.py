"""Database names and column names come exclusively from project constants."""

import sqlite3
from contextlib import contextmanager
from itertools import islice
from pathlib import Path

import pandas as pd

from src.config import CITIES, CLEAN, CODES, LANES, MEDIANS, META, OPTIONAL, RAW, SUMMARY

TEXT = {"city", "status_administratif", "region", "time", "weather_label",
        "rain_intensity_category", "vpd_stress_category"}
INTEGERS = {"is_raining", "weather_code", "relative_humidity_2m", "cloud_cover",
            "total_observasi", "jam_hujan_lebat"}


POSTGRES_TABLES = {
    "elt.weather_raw": "public.cuaca_jabar_elt_raw",
    "elt.weather_hourly": "public.cuaca_jabar_elt_clean",
    "etl.weather_hourly": "public.cuaca_jabar_etl_clean",
    "elt.city_summary": "public.cuaca_jabar_elt_city_summary",
    "etl.city_summary": "public.cuaca_jabar_etl_city_summary",
    "reference.cities": "public.ref_metadata_kota_jabar",
    "reference.weather_codes": "public.ref_wmo_weather_codes",
    "reference.precipitation_medians": "public.ref_precipitation_medians",
}


def definition(column, nullable):
    dtype = "TEXT" if column in TEXT else "INTEGER" if column in INTEGERS else "DOUBLE PRECISION"
    return f"{column} {dtype}" + ("" if column in nullable else " NOT NULL")


class Database:
    def __init__(self, connection):
        self.conn = connection
        self.postgres = not isinstance(connection, sqlite3.Connection)

    def name(self, table):
        return POSTGRES_TABLES[table] if self.postgres else table.replace(".", "_")

    @property
    def raw_table(self):
        return "elt.weather_raw" if self.postgres else "source.weather_raw"

    def execute(self, sql, params=()):
        cursor = self.conn.cursor()
        cursor.execute(sql.replace("?", "%s") if self.postgres else sql, params)
        return cursor

    def scalar(self, sql, params=()):
        return self.execute(sql, params).fetchone()[0]

    def frame(self, sql, params=()):
        cur = self.execute(sql, params)
        return pd.DataFrame.from_records(cur.fetchall(), columns=[c[0] for c in cur.description])

    @contextmanager
    def transaction(self):
        with self.conn:
            # Serialize ingestion and consumers so a new pending date cannot be lost.
            if self.postgres:
                self.execute("SET LOCAL TIME ZONE 'Asia/Jakarta'")
                self.execute("SELECT pg_advisory_xact_lock(20240101, 12)")
            else:
                self.execute("BEGIN IMMEDIATE")
            yield

    def upsert(self, table, frame, keys=("city", "time")):
        if frame.empty:
            return 0
        columns = list(frame.columns)
        values_to_set = [c for c in columns if c not in keys]
        updates = ", ".join(f"{c}=excluded.{c}" for c in values_to_set)
        action = "UPDATE SET " + updates if updates else "NOTHING"
        if self.postgres and updates:
            changes = " OR ".join(f"dest.{c} IS DISTINCT FROM excluded.{c}" for c in values_to_set)
            action += " WHERE " + changes
        stmt = (f"INSERT INTO {self.name(table)} AS dest ({', '.join(columns)}) VALUES {{values}} "
                f"ON CONFLICT ({', '.join(keys)}) DO {action}")
        # itertuples supplies native numbers. Convert pandas NaN to SQL NULL.
        rows = frame.astype(object).where(frame.notna(), None).itertuples(index=False, name=None)
        if self.postgres:
            from psycopg2.extras import execute_values
            affected = 0
            with self.conn.cursor() as cursor:
                # rowcount covers only the final statement in execute_values.
                while page := list(islice(rows, 2000)):
                    execute_values(cursor, stmt.format(values="%s"), page, page_size=len(page))
                    affected += cursor.rowcount
            return affected
        values = "(" + ", ".join("?" for _ in columns) + ")"
        return self.conn.executemany(stmt.format(values=values), rows).rowcount

    def is_empty(self):
        with self.transaction():
            return not self.scalar("""
                SELECT EXISTS(SELECT FROM pg_catalog.pg_tables
                              WHERE schemaname NOT IN ('pg_catalog', 'information_schema'))
            """)

    def initialize(self):
        with self.transaction():
            tables = [
                ("elt.weather_raw", RAW, "city, time"),
                ("reference.cities", META, "city"),
                ("reference.weather_codes", list(CODES.columns), "weather_code"),
                ("reference.precipitation_medians", list(MEDIANS.columns), "weather_code, is_raining"),
            ]
            if not self.postgres:
                tables.append(("source.weather_raw", RAW, "city, time"))
            for hourly, summary in LANES.values():
                tables.append((hourly, CLEAN, "city, time"))
                if not self.postgres:
                    tables.append((summary, SUMMARY, "city"))
            for table, columns, key in tables:
                nullable = OPTIONAL if columns == RAW else set()
                fields = ", ".join(
                    "time TIMESTAMP NOT NULL"
                    if self.postgres and table == "elt.weather_hourly" and c == "time"
                    else definition(c, nullable) for c in columns
                )
                if table == "reference.precipitation_medians":
                    fields += ", CHECK (is_raining IN (0, 1)), CHECK (median_probability BETWEEN 0 AND 100)"
                create = "CREATE TABLE" if self.postgres else "CREATE TABLE IF NOT EXISTS"
                self.execute(f"{create} {self.name(table)} ({fields}, PRIMARY KEY ({key}))")
                if self.postgres:
                    self.execute(f"ALTER TABLE {self.name(table)} ENABLE ROW LEVEL SECURITY")
            if self.postgres:
                from src.elt.transform import summary_sql
                for lane, (_, summary) in LANES.items():
                    self.execute(f"CREATE VIEW {self.name(summary)} WITH (security_invoker=true) "
                                 f"AS {summary_sql(self, lane)}")
            else:
                self._prepare_queue()
            self.upsert("reference.cities", CITIES[META], ["city"])
            self.upsert("reference.weather_codes", CODES, ["weather_code"])
            self.upsert("reference.precipitation_medians", MEDIANS, ["weather_code", "is_raining"])

    def _prepare_queue(self):
        self.execute(f"""CREATE TABLE IF NOT EXISTS {self.name('source.pending')} (
                lane TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (lane, day))""")
        # Reprocess old SQLite caches once when switching to fixed medians.
        lanes = []
        if not self.scalar("SELECT EXISTS(SELECT 1 FROM reference_precipitation_medians)"):
            lanes = list(LANES)
        elif not self.scalar("SELECT EXISTS(SELECT 1 FROM elt_weather_raw)"):
            lanes = ["elt"]
        for lane in lanes:
            self.execute("""
                INSERT INTO source_pending (lane, day)
                SELECT DISTINCT ?, substr(time, 1, 10) FROM source_weather_raw WHERE TRUE
                ON CONFLICT (lane, day) DO NOTHING
            """, (lane,))


@contextmanager
def connect(path=None, *, dsn=None):
    if dsn:
        import psycopg2
        # The existing Actions secret may use SQLAlchemy's psycopg2 URL scheme.
        if dsn.startswith("postgresql+psycopg2://"):
            dsn = "postgresql://" + dsn.removeprefix("postgresql+psycopg2://")
        try:
            params = psycopg2.extensions.parse_dsn(dsn)
            local = params.get("host") in {"localhost", "127.0.0.1", "::1"}
            options = {} if local else {"sslmode": "require"}
            conn = psycopg2.connect(dsn, connect_timeout=15, **options)
        except psycopg2.Error:
            raise ConnectionError("Check WEATHER_DATABASE_URL and database connectivity") from None
    else:
        if path is None:
            raise ValueError("Specify a SQLite file or PostgreSQL connection")
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(path, timeout=60)
    try:
        db = Database(conn)
        if not db.postgres:
            db.initialize()
        yield db
    finally:
        conn.close()
