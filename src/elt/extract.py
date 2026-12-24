"""Extract original hourly observations. Weather values stay unmodified."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from src.common.validation import validate_calendar
from src.config import FIRST, HISTORY, LAST, TIMEZONE
from src.elt.validation import check_references
from src.ingestion.incremental import batches
from src.ingestion.openmeteo import session


def extract_history(db):
    """Return the original CSV only when the destination is empty."""
    raw = db.name("elt.weather_raw")
    with db.transaction():
        check_references(db)
        if db.scalar(f"SELECT EXISTS(SELECT 1 FROM {raw})"):
            validate_calendar(db, raw, first=FIRST, last=LAST)
            return None
    return pd.read_csv(HISTORY, float_precision="round_trip")


def extract_update(db, through):
    """Fetch one complete API batch for inspection before Load in Colab."""
    if through >= datetime.now(ZoneInfo(TIMEZONE)).date():
        raise ValueError("Only completed WIB days can be loaded")
    with session() as client:
        return next(batches(db, client, through))
