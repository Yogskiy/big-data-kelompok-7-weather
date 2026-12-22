"""Database names and column names come exclusively from project constants."""

import sqlite3
from contextlib import contextmanager
from pathlib import Path

import pandas as pd

from src.config import CITIES, CLEAN, CODES, LANES, META, OPTIONAL, RAW, SUMMARY

TEXT = {"city", "status_administratif", "region", "time", "weather_label",
        "rain_intensity_category", "vpd_stress_category"}
INTEGERS = {"weather_code", "relative_humidity_2m", "cloud_cover",
            "total_observasi", "jam_hujan_lebat"}


def definition(column, nullable):
    dtype = "TEXT" if column in TEXT else "INTEGER" if column in INTEGERS else "DOUBLE PRECISION"
    return f"{column} {dtype}" + ("" if column in nullable else " NOT NULL")


class Database:
    def __init__(self, connection):
        self.conn = connection
        self.postgres = not isinstance(connection, sqlite3.Connection)

    def name(self, table):
        return table if self.postgres else table.replace(".", "_")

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
                self.execute("SELECT pg_advisory_xact_lock(20240101, 12)")
            else:
                self.execute("BEGIN IMMEDIATE")
            yield

    def upsert(self, table, frame, keys=("city", "time")):
        if frame.empty:
            return
        columns = list(frame.columns)
        updates = ", ".join(f"{c}=excluded.{c}" for c in columns if c not in keys)
        action = "UPDATE SET " + updates if updates else "NOTHING"
        stmt = (f"INSERT INTO {self.name(table)} ({', '.join(columns)}) VALUES {{values}} "
                f"ON CONFLICT ({', '.join(keys)}) DO {action}")
        # itertuples supplies native numbers. Convert pandas NaN to SQL NULL.
        rows = frame.astype(object).where(frame.notna(), None).itertuples(index=False, name=None)
        if self.postgres:
            from psycopg2.extras import execute_values
            with self.conn.cursor() as cursor:
                execute_values(cursor, stmt.format(values="%s"), rows, page_size=2000)
        else:
            values = "(" + ", ".join("?" for _ in columns) + ")"
            self.conn.executemany(stmt.format(values=values), rows)

    def initialize(self):
        with self.transaction():
            if self.postgres:
                for schema in ("source", "etl", "elt", "reference"):
                    self.execute(f"CREATE SCHEMA IF NOT EXISTS {schema}")
            tables = [
                ("source.weather_raw", RAW, "city, time"),
                ("elt.weather_raw", RAW, "city, time"),
                ("reference.cities", META, "city"),
                ("reference.weather_codes", list(CODES.columns), "weather_code"),
            ]
            for hourly, summary in LANES.values():
                tables.extend([(hourly, CLEAN, "city, time"), (summary, SUMMARY, "city")])
            for table, columns, key in tables:
                nullable = OPTIONAL if columns == RAW else set()
                fields = ", ".join(definition(c, nullable) for c in columns)
                self.execute(f"CREATE TABLE IF NOT EXISTS {self.name(table)} "
                             f"({fields}, PRIMARY KEY ({key}))")
            self.execute(f"""CREATE TABLE IF NOT EXISTS {self.name('source.pending')} (
                lane TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (lane, day))""")
            # A database created before the ELT table rename may already have a
            # complete source and no queued dates. Include all stored API days too.
            if not self.scalar(f"SELECT EXISTS(SELECT 1 FROM {self.name('elt.weather_raw')})"):
                self.execute(f"""
                    INSERT INTO {self.name('source.pending')} (lane, day)
                    SELECT DISTINCT 'elt', substr(time, 1, 10)
                    FROM {self.name('source.weather_raw')} WHERE TRUE
                    ON CONFLICT (lane, day) DO NOTHING
                """)
            self.upsert("reference.cities", CITIES[META], ["city"])
            self.upsert("reference.weather_codes", CODES, ["weather_code"])


@contextmanager
def connect(path=None, *, dsn=None):
    if dsn:
        import psycopg2
        conn = psycopg2.connect(dsn, connect_timeout=15)
    else:
        if path is None:
            raise ValueError("Specify a SQLite file or PostgreSQL connection")
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(path, timeout=60)
    try:
        db = Database(conn)
        db.initialize()
        yield db
    finally:
        conn.close()
