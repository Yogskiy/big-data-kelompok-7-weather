"""Load the 2024–2025 seed and process new hourly records in two independent lanes."""

import argparse
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from src.common.database import connect
from src.common.validation import compare_outputs, validate_batch, validate_lane
from src.config import LANES, ROOT, TIMEZONE
from src.elt import pipeline as elt
from src.elt import sqlite as local_elt
from src.elt.extract import extract_history
from src.elt.load import load_history
from src.etl import pipeline as etl
from src.etl.load import load_batch
from src.etl.transform import transform
from src.ingestion.historical import seed, store_batch
from src.ingestion.incremental import FIRST_UPDATE, date_ranges, sync, update_days
from src.ingestion.openmeteo import fetch_batch, session

PIPELINES = {"etl": etl.run, "elt": local_elt.run}


def process(db, pipeline="both"):
    pending = db.name("source.pending")
    errors = []
    for lane in LANES if pipeline == "both" else [pipeline]:
        try:
            with db.transaction():
                days = [r[0] for r in db.execute(
                    f"SELECT day FROM {pending} WHERE lane = ? ORDER BY day", (lane,)
                )]
                if days:
                    PIPELINES[lane](db, days)
                total = validate_lane(db, lane)
                db.execute(f"DELETE FROM {pending} WHERE lane = ?", (lane,))
            print(f"{lane.upper()} | {len(days)} dates processed | {total:,} hourly records")
        except Exception as exc:
            exc.add_note(f"{lane.upper()} rolled back. Pending dates retained for retry.")
            errors.append(exc)
    if errors:
        raise ExceptionGroup("Weather pipeline failures", errors)
    if pipeline == "both":
        with db.transaction():
            compare_outputs(db)
        print("ETL and ELT agree on hourly records and city summaries.")


def export(db, pipeline, directory):
    with db.transaction():
        for lane in LANES if pipeline == "both" else [pipeline]:
            folder = directory / lane
            folder.mkdir(parents=True, exist_ok=True)
            for table in LANES[lane]:
                order = "city, time" if table == LANES[lane][0] else "city"
                df = db.frame(f"SELECT * FROM {db.name(table)} ORDER BY {order}")
                df.to_csv(folder / (table.split(".")[1] + ".csv"), index=False)


def sync_postgres(db, client, pipeline, through, start=None):
    """Fetch each requested day once, even when the two lanes are at different dates."""
    etl_days = (update_days(db, through, start, table="etl.weather_hourly")
                if pipeline in ("etl", "both") else set())
    elt_days = update_days(db, through, start) if pipeline in ("elt", "both") else set()
    for first, last in date_ranges(etl_days | elt_days):
        label = "SHARED" if pipeline == "both" else pipeline.upper()
        raw = fetch_batch(client, first, last, pipeline=label)
        validate_batch(raw, first, last)
        for lo, hi in date_ranges(day for day in elt_days if first <= day <= last):
            batch = raw.loc[raw.time.str[:10].between(str(lo), str(hi))]
            store_batch(db, batch, lo, hi)
            print(f"ELT raw {lo} through {hi} | {len(batch):,} city-hours")
        selected = {str(day) for day in etl_days if first <= day <= last}
        if selected:
            batch = raw.loc[raw.time.str[:10].isin(selected)]
            print("ETL", batch.time.min(), batch.time.max(), load_batch(db, transform(batch)))


def run_postgres(db, args, through):
    # The local test service starts with an empty database on loopback.
    # Never provision remote schemas just by connecting.
    local_server = db.conn.info.host in {"localhost", "127.0.0.1", "::1"}
    if args.init or (local_server and db.is_empty()):
        db.initialize()
    run_elt = args.pipeline in ("elt", "both")
    run_etl = args.pipeline in ("etl", "both")
    if run_etl:
        print("ETL history", etl.load_history(db) or "already complete")
    if run_elt:
        load_history(db, extract_history(db))
    if args.sync:
        with session() as client:
            sync_postgres(db, client, args.pipeline, through, args.from_date)
    if run_etl:
        print(f"ETL | {etl.audit(db):,} hourly records")
    if run_elt:
        print("ELT", elt.publish(db))
    if args.export:
        export(db, args.pipeline, ROOT / "data/output")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    storage = parser.add_mutually_exclusive_group()
    storage.add_argument("--sqlite", type=Path, default=ROOT / "data/local/weather.db")
    storage.add_argument("--postgres", action="store_true", help="Use WEATHER_DATABASE_URL")
    parser.add_argument("--init", action="store_true", help="Create tables in a fresh PostgreSQL database")
    parser.add_argument("--pipeline", choices=("both", "etl", "elt"))
    parser.add_argument("--rebuild", action="store_true", help="Re-import history and requeue every date")
    parser.add_argument("--sync", action="store_true", help="Collect new data from Open-Meteo")
    parser.add_argument("--from-date", type=date.fromisoformat)
    parser.add_argument("--through", type=date.fromisoformat)
    parser.add_argument("--export", action="store_true", help="Export clean and summary CSVs per lane")
    args = parser.parse_args()
    args.pipeline = args.pipeline or ("elt" if args.postgres else "both")
    if args.init and not args.postgres:
        parser.error("--init requires --postgres")
    if args.postgres and args.rebuild:
        parser.error("--rebuild is only available for local SQLite")
    dsn = os.getenv("WEATHER_DATABASE_URL", "").strip() if args.postgres else None
    if args.postgres and not dsn:
        parser.error("--postgres requires WEATHER_DATABASE_URL")
    if (args.from_date or args.through) and not args.sync:
        parser.error("Date arguments require --sync")
    today = datetime.now(ZoneInfo(TIMEZONE)).date()
    through = args.through or today - timedelta(days=2)
    if args.sync and not FIRST_UPDATE <= (args.from_date or FIRST_UPDATE) <= through < today:
        parser.error(f"Use a range from {FIRST_UPDATE} through yesterday (WIB)")
    with connect(args.sqlite, dsn=dsn) as db:
        if args.postgres:
            run_postgres(db, args, through)
            return
        seed(db, rebuild=args.rebuild)
        if args.sync:
            with session() as client:
                sync(db, client, through, args.from_date)
        process(db, args.pipeline)
        if args.export:
            export(db, args.pipeline, ROOT / "data/output")


if __name__ == "__main__":
    main()
