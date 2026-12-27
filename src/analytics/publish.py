"""Publish compact analytical outputs without updating the three operational tables."""

import os
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryFile
from time import perf_counter
from uuid import uuid4
from zoneinfo import ZoneInfo

import pandas as pd

from src.common.analysis_schema import EXTRA
from src.common.validation import validate_calendar
from src.comparison import _differences
from src.config import CITIES, CLEAN, FIRST, LAST, META, ROOT, TIMEZONE
from src.elt.transform import SQL
from src.etl.features import enrich
from src.etl.warehouse import FACT, KEYS, copy_table, dimensions, receipts
from src.ingestion.geography import location_reference

COLUMNS = CLEAN + EXTRA
COMPACT = ["kode_wilayah", "date_wib", "hour_wib", "weather_code", "rain_intensity_code",
           "is_rain_outlier", "relative_humidity_2m_norm", "cloud_cover_norm",
           "rain_mm_last_3h", "pressure_change_3h", "dew_point_gap_c"]
HOURLY = ("dw.weather_hourly", "mart.elt_weather_features")


def install(db):
    """First installation only. Refuse a standalone warehouse or unrelated private schema."""
    if db.scalar("SELECT EXISTS (SELECT FROM pg_namespace WHERE nspname IN ('dw','mart','meta'))"):
        raise ValueError("Existing analytical schemas lack the compact deployment marker")
    db.execute((ROOT / "sql/migrations/002_compact_analytics.sql").read_text(encoding="utf-8"))
    columns = ["time::timestamp AT TIME ZONE 'Asia/Jakarta' AS time" if c == "time" else c for c in CLEAN]
    db.execute(Path(__file__).with_name("elt.sql").read_text(encoding="utf-8").format(
        clean_columns=", ".join(columns),
        fences_sql=(SQL / "fences.sql").read_text(encoding="utf-8"),
        candidate_sql=(SQL / "candidate.sql").read_text(encoding="utf-8")))
    db.execute((SQL / "analysis/06_monthly.sql").read_text(encoding="utf-8"))
    db.execute("ALTER VIEW mart.elt_weather_monthly SET (security_invoker=true)")
    # These schemas were created in this transaction. Do not change any public grant.
    roles = ["PUBLIC"]
    for role in ("anon", "authenticated"):
        if db.scalar("SELECT EXISTS (SELECT FROM pg_roles WHERE rolname=?)", (role,)):
            roles.append(role)
    grantees = ", ".join(roles)
    db.execute(f"REVOKE ALL ON SCHEMA dw, mart, meta FROM {grantees}")
    db.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA dw, mart, meta FROM {grantees}")


def coverage(db):
    """Only publish an entire common period. A shared missing hour must fail too."""
    end = db.scalar("SELECT max(time::date) FROM public.cuaca_jabar_etl_clean")
    if end is None or end < LAST:
        raise ValueError("Incomplete historical ETL data")
    expected = ((end - FIRST).days + 1) * 24 * len(CITIES)
    for table in ("etl.weather_hourly", "elt.weather_raw"):
        if validate_calendar(db, db.name(table), first=FIRST) != expected:
            raise ValueError("The raw and ETL calendars differ")
    if db.scalar("SELECT count(*) FROM public.cuaca_jabar_elt_clean") != expected:
        raise ValueError("Incomplete operational ELT output")
    return end, expected


def python_features(db, end):
    """Reuse the ETL transform and reference period, reading only its required inputs."""
    with TemporaryFile() as stream, db.conn.cursor() as cur:
        cur.copy_expert("""
            COPY (SELECT city, time, weather_code, precipitation, relative_humidity_2m, cloud_cover,
                         temperature_2m, dew_point_2m, surface_pressure, rain_intensity_category
                  FROM public.cuaca_jabar_etl_clean ORDER BY city, time)
            TO STDOUT WITH (FORMAT CSV, HEADER, ENCODING 'UTF8')
        """, stream)
        stream.seek(0)
        clean = pd.read_csv(stream, float_precision="round_trip")
    clean["time"] = pd.to_datetime(clean.time, format="ISO8601").dt.tz_localize(TIMEZONE)
    sites = location_reference(ROOT / "data/raw/wilayah_jabar.json")
    data, _ = enrich(clean, sites, lambda *args: None)
    data["date_wib"] = data.time.dt.date
    features = data[COMPACT]
    if (features.rain_mm_last_3h.isna().sum() != 2 * len(sites)
            or features.pressure_change_3h.isna().sum() != 3 * len(sites)):
        raise ValueError("Unexpected rolling window gaps")
    return {**dimensions(sites[["kode_wilayah", *META]], end), FACT: features}


def load(db, end, load_id):
    tables = python_features(db, end)
    records = []
    for name in KEYS:
        when = datetime.now(ZoneInfo(TIMEZONE))
        start = perf_counter()
        count, changed = copy_table(db, name, tables[name], compact=True)
        records.append(dict(load_id=load_id, transform_run_id=load_id, through_wib=end,
                            table_name=name, transform_rows=len(tables[name]), rows_after=count,
                            rows_changed=changed, started_at=when, duration_s=perf_counter()-start,
                            status="SUCCESS", error_type=None))
    receipts(db, records)
    return records[-1]["rows_changed"]


def verify(db, end, expected):
    for view in HOURLY:
        if [c.name for c in db.execute(f"SELECT * FROM {view} LIMIT 0").description] != COLUMNS:
            raise ValueError(f"Unexpected analytical columns in {view}")
    result = _differences(db, *(f"SELECT * FROM {view}" for view in HOURLY),
                          COLUMNS, ["city", "time"], ())
    if (result["etl"] != expected or result["elt"] != expected or result["different"]
            or result["only_etl"] or result["only_elt"]):
        raise ValueError(f"Analytical mismatch: {result}")
    months, hours = db.execute("SELECT count(*), sum(city_hours) FROM mart.elt_weather_monthly").fetchone()
    if months != ((end.year-FIRST.year)*12 + end.month) * len(CITIES) or hours != expected:
        raise ValueError("Monthly coverage mismatch")
    return dict(through=str(end), observations=expected, columns=len(COLUMNS),
                different_hours=result["different"], monthly_rows=months)


def publish(db, *, write=False):
    """Use one transaction and the same advisory lock as the operational pipelines."""
    with db.conn:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ" + ("" if write else ", READ ONLY"))
        db.execute("SET LOCAL TIME ZONE 'Asia/Jakarta'")
        db.execute("SELECT pg_advisory_xact_lock(20240101, 12)")
        return refresh(db, write=write)


def refresh(db, *, write):
    """Verify the complete projection before allowing the caller to commit."""
    installed = db.scalar("SELECT to_regclass('meta.analytical_publications') IS NOT NULL")
    if not installed and not write:
        raise ValueError("Compact analytics have not been published")
    end, expected = coverage(db)
    if not installed:
        install(db)
    if write:
        load_id = str(uuid4())
        changed = load(db, end, load_id)
    report = verify(db, end, expected)
    if write:
        db.execute("""
            INSERT INTO meta.analytical_publications
            (load_id, through_wib, city_hours, monthly_rows, changed_features, revision, layout_version)
            VALUES (?, ?, ?, ?, ?, ?, 1)
        """, (load_id, end, expected, report["monthly_rows"], changed, os.getenv("GITHUB_SHA", "local")))
        report.update(changed_features=changed, first_install=not installed)
    report["feature_mb"] = round(db.scalar("SELECT pg_total_relation_size('dw.fact_hourly_features')") / 1e6, 2)
    report["database_mb"] = round(db.scalar("SELECT pg_database_size(current_database())") / 1e6, 2)
    return report
