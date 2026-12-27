"""Build the ETL star from the validated Python result, independently of operational data."""

import argparse
import io
import json
import os
from datetime import date, datetime
from tempfile import TemporaryFile
from time import perf_counter
from uuid import uuid4
from zoneinfo import ZoneInfo

import pandas as pd

from src.common.analysis_schema import EXTRA
from src.common.database import connect
from src.common.feature_comparison import differences
from src.config import CITIES, CLEAN, CODES, FIRST, LAST, ROOT, TIMEZONE
from src.etl.analysis import run_analysis
from src.etl.transform import RAIN_LABELS

SQL = ROOT / "sql"
FACT = "fact_weather_hourly"
KEYS = {
    "dim_date": ["date_wib"],
    "dim_hour": ["hour_wib"],
    "dim_location": ["kode_wilayah"],
    "dim_weather": ["weather_code"],
    "dim_rain": ["rain_intensity_code"],
    FACT: ["kode_wilayah", "date_wib", "hour_wib"],
}
QUERY_NAMES = ("counts", "orphans", "monthly", "peaks", "change", "ranking", "moving", "regions")


def prepare_tables(result, metadata):
    """Finish dimensional modelling in Python before sending any data to PostgreSQL."""
    data = result.data
    through = date.fromisoformat(metadata["through_wib"])
    if (metadata["pipeline"] != "ETL" or metadata["stage"] != "transform" or metadata["status"] != "SUCCESS"
            or metadata["demo_seed"] is not None or list(data) != CLEAN + EXTRA
            or metadata["output_columns"] != len(data.columns) or metadata["output_rows"] != len(data)
            or len(result.checks) != 6 or not result.checks.after_status.eq("PASS").all()
            or result.steps.iloc[-1].step != "validate_after" or result.steps.iloc[-1].rows_after != len(data)):
        raise ValueError("Expected a complete, validated ETL transform and matching run log")

    hours = data.time
    if (str(hours.dt.tz) != TIMEZONE or not hours.eq(hours.dt.floor("h")).all()
            or not data.hour_wib.eq(hours.dt.hour).all() or not data.month_wib.eq(hours.dt.month).all()
            or hours.min().date() != FIRST or hours.max().date() != through
            or len(data) != ((through - FIRST).days + 1) * 24 * len(CITIES)
            or data.duplicated(["kode_wilayah", "time"]).any()):
        raise ValueError("Incomplete, duplicated or shifted WIB hours")

    locations = data[["kode_wilayah", "city", "status_administratif", "region"]].drop_duplicates()
    if (set(locations.city) != set(CITIES.city) or len(locations) != len(CITIES)
            or not locations.kode_wilayah.is_unique or locations.isna().any().any()):
        raise ValueError("Ambiguous location dimension")
    weather = CODES.set_index("weather_code").weather_label
    rain = pd.Series(RAIN_LABELS, name="rain_intensity_category").rename_axis("rain_intensity_code")
    if (not data.weather_label.eq(data.weather_code.map(weather)).all()
            or not data.rain_intensity_category.eq(data.rain_intensity_code.map(rain)).all()):
        raise ValueError("Weather or rain codes do not match their labels")

    facts = data.drop(columns=["city", "status_administratif", "region", "time", "month_wib",
                               "weather_label", "rain_intensity_category"])
    facts["date_wib"] = hours.dt.date
    return {**dimensions(locations, through), FACT: facts}


def dimensions(locations, through):
    """Calendar and lookup rows shared by both physical layouts of the ETL star."""
    days = pd.date_range(FIRST, through)
    dates = pd.DataFrame({"date_wib": days.date, "year_wib": days.year, "month_wib": days.month,
                          "iso_weekday": days.dayofweek + 1, "is_weekend": days.dayofweek >= 5})
    blocks = ["00–05", "06–11", "12–17", "18–23"]
    clock = pd.DataFrame({"hour_wib": range(24), "hour_block": [blocks[h // 6] for h in range(24)]})
    rain = pd.Series(RAIN_LABELS, name="rain_intensity_category").rename_axis("rain_intensity_code")
    return {"dim_date": dates, "dim_hour": clock, "dim_location": locations, "dim_weather": CODES,
            "dim_rain": rain.reset_index()}


def copy_table(db, name, frame, *, compact=False):
    """Stage validated columns in batches, then change only inserted or corrected records."""
    keys = KEYS[name]
    columns = ", ".join(frame.columns)
    target = "dw.fact_hourly_features" if compact and name == FACT else "dw." + name
    stage = "incoming_" + name
    db.execute(f"CREATE TEMP TABLE {stage} (LIKE {target}) ON COMMIT DROP")
    update = ", ".join(f"{col}=EXCLUDED.{col}" for col in frame if col not in keys)
    merge = f"""
        INSERT INTO {target} AS dest ({columns}) SELECT {columns} FROM {stage}
        ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {update}
        WHERE dest.* IS DISTINCT FROM EXCLUDED.*
    """
    changed = 0
    with db.conn.cursor() as cursor:
        for start in range(0, len(frame), 10000):
            buf = io.StringIO()
            frame.iloc[start:start+10000].to_csv(buf, index=False, header=False)
            buf.seek(0)
            cursor.copy_expert(f"COPY {stage} ({columns}) FROM STDIN WITH (FORMAT CSV)", buf)
            if compact:
                # Bound the transient storage footprint on the hosted database.
                changed += db.execute(merge).rowcount
                db.execute(f"TRUNCATE pg_temp.{stage}")
    if not compact:
        changed = db.execute(merge).rowcount
    db.execute(f"DROP TABLE pg_temp.{stage}")
    count = db.scalar(f"SELECT count(*) FROM {target}")
    if count != len(frame):
        raise ValueError(f"Unexpected {target} row count. Use the full period or a separate database")
    return count, changed


def receipts(db, records):
    with db.conn.cursor() as cursor:
        cursor.executemany("""
            INSERT INTO meta.etl_load_log
            (load_id, transform_run_id, through_wib, table_name, transform_rows, rows_after,
             rows_changed, started_at, duration_s, status, error_type)
            VALUES (%(load_id)s, %(transform_run_id)s, %(through_wib)s, %(table_name)s, %(transform_rows)s,
                    %(rows_after)s, %(rows_changed)s, %(started_at)s, %(duration_s)s, %(status)s, %(error_type)s)
        """, records)


def load_warehouse(db, result, metadata, *, output_dir=ROOT):
    """Publish all six tables and success receipts atomically. Keep a separate failed-load audit."""
    if not db.postgres:
        raise ValueError("The ETL warehouse requires PostgreSQL")
    tables = prepare_tables(result, metadata)
    load_id = str(uuid4())
    folder = output_dir / "logs/warehouse" / load_id
    folder.mkdir(parents=True)
    (folder / "transform_run.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    records = []
    for name in KEYS:
        records.append(dict(load_id=load_id, transform_run_id=metadata["run_id"], through_wib=metadata["through_wib"],
                            table_name=name, transform_rows=len(tables[name]), rows_after=None, rows_changed=0,
                            started_at=None, duration_s=0.0, status="SKIPPED", error_type=None))
    with db.transaction():
        if db.scalar("SELECT to_regclass('meta.analytical_publications') IS NOT NULL"):
            raise ValueError("Run the standalone warehouse in a separate database")
        db.execute((SQL / "ddl_etl.sql").read_text(encoding="utf-8"))
    try:
        with db.transaction():
            for row in records:
                name = row["table_name"]
                row["started_at"] = datetime.now(ZoneInfo(TIMEZONE))
                started = perf_counter()
                try:
                    row["rows_after"], row["rows_changed"] = copy_table(db, name, tables[name])
                    row["status"] = "SUCCESS"
                except Exception as exc:
                    row.update(status="FAILED", error_type=type(exc).__name__)
                    raise
                finally:
                    row["duration_s"] = round(perf_counter() - started, 6)
            receipts(db, records)
    except Exception:
        for row in records:
            if row["status"] == "SUCCESS":
                row.update(status="ROLLED_BACK", rows_after=None, rows_changed=0)
            if row["started_at"] is None:
                row["started_at"] = datetime.now(ZoneInfo(TIMEZONE))
        with db.transaction():
            receipts(db, records)
        raise
    finally:
        pd.DataFrame(records).to_csv(folder / "load_log.csv", index=False)
    return folder


def verify_features(db, folder, reference):
    """Read the joined view in the same transaction as the eight queries."""
    with TemporaryFile() as stream, db.conn.cursor() as cursor:
        cursor.copy_expert("COPY (SELECT * FROM dw.weather_hourly) TO STDOUT "
                           "WITH (FORMAT CSV, HEADER, ENCODING 'UTF8')", stream)
        stream.seek(0)
        actual = pd.read_csv(stream, float_precision="round_trip", dtype={"kode_wilayah": str},
                             true_values=["t"], false_values=["f"])
    actual["time"] = pd.to_datetime(actual.time, utc=True).dt.tz_convert(TIMEZONE)
    check = differences(reference, actual, target="warehouse")
    (folder / "roundtrip.json").write_text(json.dumps(check, indent=2) + "\n", encoding="utf-8")
    if not check["match"]:
        raise ValueError(f"Warehouse differs from ETL. Inspect {folder.name}/roundtrip.json")


def analytics(db, folder, reference):
    """Execute the same eight statements that are provided for manual SQL use."""
    sql = (SQL / "analytics_queries.sql").read_text(encoding="utf-8")
    statements = [part.strip() for part in sql.split(";") if part.strip()]
    with db.transaction():
        verify_features(db, folder, reference)
        for i, (name, statement) in enumerate(zip(QUERY_NAMES, statements, strict=True), 1):
            answer = db.frame(statement)
            answer.head(10).to_csv(folder / f"{i:02}_{name}.csv", index=False)
            if name == "counts" and (len(answer) != len(KEYS) or not answer.matches.all()):
                raise ValueError("Table totals differ from Transform or Load")
            if name == "orphans" and (len(answer) != len(KEYS)-1 or answer.orphans.sum() != 0):
                raise ValueError("Missing dimension keys")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--through", type=date.fromisoformat, default=LAST, help="Last complete WIB day")
    args = parser.parse_args()
    dsn = os.getenv("WEATHER_ANALYSIS_DATABASE_URL", "").strip()
    if not dsn:
        parser.error("Set WEATHER_ANALYSIS_DATABASE_URL to the dedicated analysis database")
    result, folder = run_analysis(through=args.through)
    metadata = json.loads((folder / "run.json").read_text(encoding="utf-8"))
    with connect(dsn=dsn) as db:
        output = load_warehouse(db, result, metadata)
        print(output.relative_to(ROOT))
        analytics(db, output, result.data)
    print(f"ETL warehouse: {len(result.data):,} facts, five dimensions, eight queries")


if __name__ == "__main__":
    main()
