"""Seed the shared store once. Importing history never replaces later dates."""

import pandas as pd

from src.common.validation import validate_batch
from src.config import CITIES, FIRST, LANES, LAST
from src.ingestion.geography import location_reference
from src.ingestion.raw import Extraction


def enqueue(db, dates):
    pending = pd.DataFrame([(lane, day) for lane in LANES for day in dates],
                           columns=["lane", "day"])
    db.upsert("source.pending", pending, ["lane", "day"])


def store_batch(db, frame, start, end):
    validate_batch(frame, start, end)
    with db.transaction():
        db.upsert(db.raw_table, frame)
        if not db.postgres:
            enqueue(db, pd.date_range(start, end).strftime("%Y-%m-%d"))


def seed(db, *, rebuild=False):
    raw = db.name(db.raw_table)
    expected = ((LAST - FIRST).days + 1) * 24 * len(CITIES)
    with db.transaction():
        count = db.scalar(f"SELECT COUNT(*) FROM {raw} WHERE time BETWEEN ? AND ?",
                          (f"{FIRST}T00:00", f"{LAST}T23:00"))
    if rebuild or count != expected:
        run = Extraction("SHARED")
        location_reference(run.geography())
        frame = pd.read_csv(run.history(), float_precision="round_trip")
        store_batch(db, frame, FIRST, LAST)
    if rebuild and not db.postgres:
        with db.transaction():
            days = db.execute(f"SELECT DISTINCT substr(time, 1, 10) FROM {raw}").fetchall()
            enqueue(db, [day for (day,) in days])
