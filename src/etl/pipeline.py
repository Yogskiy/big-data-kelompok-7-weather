"""SQLite queue processing and the PostgreSQL ETL entry points."""

from src.common.validation import validate_lane
from src.etl.extract import extract, extract_history
from src.etl.load import load_batch
from src.etl.transform import summarize, transform


def run(db, days):
    """Transform queued SQLite days, then summarize the full clean series."""
    clean = transform(extract(db))
    db.upsert("etl.weather_hourly", clean)
    all_rows = clean
    if len(clean) != db.scalar("SELECT COUNT(*) FROM etl_weather_hourly"):
        all_rows = db.frame("""
            SELECT city, time, status_administratif, region, elevation_m, precipitation,
                   temperature_2m, vapour_pressure_deficit FROM etl_weather_hourly
        """)
    db.upsert("etl.city_summary", summarize(all_rows), ["city"])


def load_history(db):
    raw = extract_history(db)
    if raw is not None:
        return load_batch(db, transform(raw))


def audit(db):
    with db.transaction():
        return validate_lane(db, "etl")
