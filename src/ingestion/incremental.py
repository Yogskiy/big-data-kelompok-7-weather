"""Re-fetch the last three eligible days and fill any earlier gaps."""

from datetime import timedelta

from src.config import CITIES, LAST
from src.ingestion.historical import store_batch
from src.ingestion.openmeteo import fetch_batch

FIRST_UPDATE = LAST + timedelta(days=1)
BATCH_DAYS = 31
REPLAY_DAYS = 3


def next_start(db, through):
    with db.transaction():
        covered = dict(db.execute(f"""
            SELECT substr(time, 1, 10), COUNT(*) FROM {db.name(db.raw_table)}
            WHERE time >= ? AND time <= ? GROUP BY 1
        """, (f"{FIRST_UPDATE}T00:00", f"{through}T23:00")).fetchall())
    day = FIRST_UPDATE
    replay = through - timedelta(days=REPLAY_DAYS - 1)
    while day < replay and covered.get(day.isoformat()) == len(CITIES) * 24:
        day += timedelta(days=1)
    return day


def sync(db, client, through, start=None, *, also_load=None):
    targets = [db] if also_load is None else [db, also_load]
    start = start or min(next_start(target, through) for target in targets)
    if not FIRST_UPDATE <= start <= through:
        raise ValueError(f"API range must start on or after {FIRST_UPDATE} and end on or after start")
    while start <= through:
        end = min(through, start + timedelta(days=BATCH_DAYS - 1))
        frame = fetch_batch(client, start, end)
        for target in targets:
            store_batch(target, frame, start, end)
        print(f"Source {start} through {end} | {len(frame):,} city-hours")
        start = end + timedelta(days=1)
