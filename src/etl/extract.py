"""Read CSV and API values locally. PostgreSQL supplies only ETL coverage."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from src.common.validation import validate_batch
from src.config import FIRST, HISTORY, LAST, RAW, TIMEZONE
from src.ingestion.incremental import batches, missing_days
from src.ingestion.openmeteo import session


def extract(db):
    """SQLite keeps a separate queue for each lane."""
    return db.frame(f"""
        SELECT {', '.join('r.' + col for col in RAW)}
        FROM source_weather_raw r JOIN source_pending p ON p.day = substr(r.time, 1, 10)
        WHERE p.lane = 'etl' ORDER BY r.city, r.time
    """)


def extract_history(db):
    days = missing_days(db, FIRST, LAST, table="etl.weather_hourly")
    if not days:
        return None
    raw = pd.read_csv(HISTORY, float_precision="round_trip")
    validate_batch(raw, FIRST, LAST)
    return raw.loc[raw.time.str[:10].isin({d.isoformat() for d in days})]


def extract_update(db, through):
    """Return one complete batch for the notebook to inspect before Transform."""
    if through >= datetime.now(ZoneInfo(TIMEZONE)).date():
        raise ValueError("Only completed WIB days can be loaded")
    with session() as client:
        raw, start, end = next(batches(db, client, through, table="etl.weather_hourly"))
    validate_batch(raw, start, end)
    return raw
