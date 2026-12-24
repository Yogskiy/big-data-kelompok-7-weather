"""Publish only transformed ETL rows, preserving the existing city-hour key."""

from datetime import date

from src.common.validation import validate_calendar, validate_clean, validate_keys
from src.config import CLEAN, FIRST


def load_batch(db, clean):
    """Commit one complete batch or roll it back, including any corrections."""
    if list(clean.columns) != CLEAN or clean.empty or clean.isna().any().any():
        raise ValueError("Expected complete ETL rows with the clean schema")
    days = sorted(clean.time.str[:10].unique())
    validate_keys(clean, days)
    target = db.name("etl.weather_hourly")
    with db.transaction():
        before = db.scalar(f"SELECT COUNT(*) FROM {target}")
        changed = db.upsert("etl.weather_hourly", clean)
        # Later gaps may still be waiting for their own API batch.
        validate_calendar(db, target, first=FIRST, last=date.fromisoformat(days[-1]))
        total = db.scalar(f"SELECT COUNT(*) FROM {target}")
        validate_clean(db, "etl", total)
    inserted = total - before
    return {"inserted": inserted, "updated": changed - inserted,
            "unchanged": len(clean) - changed, "total": total}
