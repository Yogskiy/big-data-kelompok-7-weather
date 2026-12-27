"""PostgreSQL-only ELT analytical export on an independent analysis database."""

import argparse
import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from time import perf_counter
from zoneinfo import ZoneInfo

from src.common.analysis_schema import EXTRA, INTEGERS, TEXT, WINDOWS
from src.common.database import connect
from src.config import CLEAN, HOURLY, LAST, RAW, ROOT, TIMEZONE
from src.elt.analysis_load import api_files, load_file, sources
from src.elt.transform import SQL
from src.ingestion.geography import location_reference
from src.ingestion.incremental import FIRST_UPDATE, date_ranges
from src.ingestion.openmeteo import extract_openmeteo, session
from src.ingestion.raw import Extraction

SCRIPTS = SQL / "analysis"
FEATURES = CLEAN + EXTRA
STEPS = {
    "01_sources": "observations",
    "02_deduplicate": "selected_hours",
    "03_clean": "cleaned",
    "04_features": "mart.elt_weather_features",
    "05_validate": "checks",
    "06_monthly": "mart.elt_weather_monthly",
}


def dtype(col):
    if col == "time":
        return "timestamptz"
    if col == "is_rain_outlier":
        return "boolean"
    if col in TEXT:
        return "text"
    return "integer" if col in INTEGERS else "float8"


def statements():
    # Only project constants are interpolated. Values from the user are bound separately.
    hourly = (SQL / "weather_hourly.sql").read_text(encoding="utf-8").format(
        raw="selected_hours", scope="", hour="b.time::timestamptz",
        cities="sites", codes="codes", medians="medians")
    limits = """b.time::timestamptz < '2024-01-01' OR b.time::timestamptz <> date_trunc('hour',b.time::timestamptz)
                OR b.time::date > current_setting('weather.through')::date
                OR b.dew_point_2m > b.temperature_2m OR least(b.rain,b.showers,b.precipitation) < 0
                OR b.relative_humidity_2m NOT BETWEEN 0 AND 100 OR b.cloud_cover NOT BETWEEN 0 AND 100
                OR b.precipitation_probability NOT BETWEEN 0 AND 100"""

    def range_checks(columns):
        numeric = ",".join("b." + c for c in columns if dtype(c) in ("float8", "integer"))
        return limits + f" OR ARRAY[{numeric}] && ARRAY['NaN','Infinity','-Infinity']::float8[]"

    values = {
        "fences_sql": (SQL / "fences.sql").read_text(encoding="utf-8"),
        "candidate_sql": (SQL / "candidate.sql").read_text(encoding="utf-8"),
        "csv_fields": ", ".join("r." + col for col in RAW),
        "api_fields": ", ".join("h." + col for col in ["time", *HOURLY]),
        "api_columns": ", ".join(["time", *HOURLY]),
        "array_lengths": " OR ".join(
            f"jsonb_array_length(body->'hourly'->'{col}') IS DISTINCT FROM source_rows" for col in HOURLY),
        "hourly_arrays": ",\n        ".join(
            f"jsonb_array_elements_text(a.body->'hourly'->'{col}')" for col in ["time", *HOURLY]),
        "typed_fields": ", ".join(col if col in ("city", "time") else f"{col}::{dtype(col)}"
                                  for col in RAW),
        "raw_fields": ", ".join(RAW), "hourly_sql": hourly,
        "raw_required": ", ".join("b." + c for c in RAW if c not in ("snow_depth", "snowfall")),
        "final_required": ", ".join("b." + c for c in FEATURES if c not in WINDOWS),
        "before_range": range_checks(RAW), "after_range": range_checks(FEATURES),
        "expected_types": ", ".join(f"('{stage}','{c}','{dtype(c)}')"
                                    for stage, cols in (("before", RAW), ("after", FEATURES)) for c in cols),
    }
    for step, table in STEPS.items():
        yield step, table, (SCRIPTS / (step + ".sql")).read_text(encoding="utf-8").format(**values)


def initialize(db):
    if not db.postgres:
        raise ValueError("The ELT analysis requires PostgreSQL")
    with db.transaction():
        if db.scalar("SELECT to_regclass('meta.analytical_publications') IS NOT NULL"):
            raise ValueError("Run the standalone ELT analysis in a separate database")
        db.execute((SCRIPTS / "00_storage.sql").read_text(encoding="utf-8"))


def copy_csv(db, query, path, params=()):
    with db.conn.cursor() as cursor, path.open("wb") as stream:
        sql = cursor.mogrify(query, params).decode("utf-8")
        cursor.copy_expert(f"COPY ({sql}) TO STDOUT WITH (FORMAT csv, HEADER, ENCODING 'UTF8')", stream)


def publish(db, run_id, through, demo, folder):
    """Run SQL in order. Failed attempts retain diagnostics but roll back the whole mart."""
    steps, checks = [], []
    try:
        with db.transaction():
            db.execute("""SELECT set_config('weather.run_id', ?, true),
                                 set_config('weather.through', ?, true),
                                 set_config('weather.demo', ?, true)""",
                       (run_id, through.isoformat(), "on" if demo else "off"))
            for step, table, sql in statements():
                when = datetime.now(ZoneInfo(TIMEZONE))
                start = perf_counter()
                count = None
                try:
                    db.execute(sql)
                    count = db.scalar(f"SELECT count(*) FROM {table}")
                    if step == "04_features":
                        if not db.scalar("SELECT wet_hours FROM fences"):
                            raise ValueError("No wet hours in the 2024 IQR reference")
                        copy_csv(db, "SELECT * FROM fences", folder / "iqr.csv")
                    if step == "05_validate":
                        checks = db.execute("SELECT * FROM checks").fetchall()
                        copy_csv(db, "SELECT * FROM city_distribution ORDER BY city, stage",
                                 folder / "distribution.csv")
                        if len(checks) != 6 or any(row[2] != 0 for row in checks):
                            raise ValueError("ELT validation failed. See validation.csv")
                except Exception as exc:
                    steps.append((run_id, step, when, perf_counter()-start, count, "FAILED", type(exc).__name__))
                    raise
                steps.append((run_id, step, when, perf_counter()-start, count, "SUCCESS", None))
            columns = ", ".join("to_char(time, 'YYYY-MM-DD HH24:MI:SS') AS time" if c == "time" else c
                                for c in FEATURES)
            copy_csv(db, f"SELECT {columns} FROM mart.elt_weather_features ORDER BY city, time",
                     folder / "features.tmp")
            copy_csv(db, "SELECT * FROM mart.elt_weather_monthly ORDER BY city, month_wib",
                     folder / "monthly.csv")
    finally:
        with db.transaction():
            with db.conn.cursor() as cursor:
                cursor.executemany("INSERT INTO meta.transform_log VALUES (%s,%s,%s,%s,%s,%s,%s)", steps)
                cursor.executemany("INSERT INTO meta.weather_quality VALUES (%s,%s,%s,%s)",
                                   [(run_id, *row) for row in checks])


def export_logs(db, run_id, folder):
    with db.transaction():
        for name in ("load_log", "transform_log"):
            copy_csv(db, f"SELECT * FROM meta.{name} WHERE run_id=%s ORDER BY 2,3",
                     folder / (name + ".csv"), (run_id,))
        copy_csv(db, """SELECT rule, before_violations,
                       CASE WHEN before_violations=0 THEN 'PASS' ELSE 'FAIL' END AS before_status,
                       after_violations, CASE WHEN after_violations=0 THEN 'PASS' ELSE 'FAIL' END AS after_status
                       FROM meta.weather_quality WHERE run_id=%s ORDER BY rule""",
                 folder / "validation.csv", (run_id,))


def download_logs(through):
    """Archive every API response before the first SQL transformation."""
    if not FIRST_UPDATE <= through < datetime.now(ZoneInfo(TIMEZONE)).date():
        raise ValueError(f"Choose a date from {FIRST_UPDATE} through yesterday WIB")
    days = (FIRST_UPDATE + timedelta(days=i) for i in range((through - FIRST_UPDATE).days + 1))
    with session() as client:
        for start, end in date_ranges(days):
            run = Extraction("ELT")
            for city in location_reference(run.geography()).itertuples(index=False):
                extract_openmeteo(run, client, city, start, end)
            yield run.log


def run_analysis(db, *, logs=(), demo=False, output_dir=ROOT):
    run = Extraction("ELT")
    folder = output_dir / "logs/elt_transform" / run.run_id
    folder.mkdir(parents=True)
    print("ELT", run.run_id)
    initialize(db)
    files, through = [], LAST
    try:
        for source, path in sources(run):
            load_file(db, run.run_id, source, path)
        for log in dict.fromkeys(logs):
            for code, path in api_files(log):
                if (code, path) in files:
                    continue
                load_file(db, run.run_id, "openmeteo", path, site_code=code)
                files.append((code, path))
                through = max(through, date.fromisoformat(path.stem.split("_")[-1]))
        if logs and not files:
            raise ValueError("No Open-Meteo responses in the supplied logs")
        publish(db, run.run_id, through, demo, folder)
    except Exception:
        (folder / "features.tmp").unlink(missing_ok=True)
        raise
    finally:
        export_logs(db, run.run_id, folder)
    output = output_dir / "data/output/elt" / ("features_demo.csv" if demo else "features.csv")
    output.parent.mkdir(parents=True, exist_ok=True)
    (folder / "features.tmp").replace(output)
    return output, folder, files, through


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    api = parser.add_mutually_exclusive_group()
    api.add_argument("--api-log", action="append", type=Path, default=[],
                     help="Include the exact Open-Meteo responses from a stored extraction log")
    api.add_argument("--through", type=date.fromisoformat, help="Download updates through YYYY-MM-DD (WIB)")
    parser.add_argument("--demo-duplicates", action="store_true")
    parser.add_argument("--compare", action="store_true", help="Independently recompute ETL from the same inputs")
    args = parser.parse_args()
    dsn = os.getenv("WEATHER_ANALYSIS_DATABASE_URL", "").strip()
    if not dsn:
        parser.error("Set WEATHER_ANALYSIS_DATABASE_URL to a dedicated analysis database")
    with connect(dsn=dsn) as db:
        logs = list(download_logs(args.through)) if args.through else args.api_log
        output, folder, files, through = run_analysis(db, logs=logs, demo=args.demo_duplicates)
    print(output.relative_to(ROOT), folder.relative_to(ROOT))
    if args.compare:
        from src.elt.analysis_compare import compare_features
        print(json.dumps(compare_features(output, folder, files, through), indent=2))


if __name__ == "__main__":
    main()
