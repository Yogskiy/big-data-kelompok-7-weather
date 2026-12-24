"""Re-fetch the last three eligible days and fill any earlier gaps."""

from datetime import timedelta

from src.common.validation import hourly_key_sql
from src.config import CITIES, LAST
from src.ingestion.historical import store_batch
from src.ingestion.openmeteo import fetch_batch

FIRST_UPDATE = LAST + timedelta(days=1)
BATCH_DAYS = 31
REPLAY_DAYS = 3


def next_start(db, through):
    with db.transaction():
        covered = dict(db.execute(f"""
            SELECT substr(r.time, 1, 10), COUNT(*) FROM {db.name(db.raw_table)} r
            JOIN {db.name('reference.cities')} c ON c.city=r.city
            WHERE r.time >= ? AND r.time <= ?
              AND r.time = {hourly_key_sql(db, 'r.time')}
            GROUP BY 1
        """, (f"{FIRST_UPDATE}T00:00", f"{through}T23:00")).fetchall())
    day = FIRST_UPDATE
    replay = through - timedelta(days=REPLAY_DAYS - 1)
    while day < replay and covered.get(day.isoformat()) == len(CITIES) * 24:
        day += timedelta(days=1)
    return day


def batches(db, client, through, start=None, *, also_load=None):
    if start is None:
        start = next_start(db, through)
        if also_load is not None:
            start = min(start, next_start(also_load, through))
    if not FIRST_UPDATE <= start <= through:
        raise ValueError(f"API range must start on or after {FIRST_UPDATE} and end on or after start")
    while start <= through:
        end = min(through, start + timedelta(days=BATCH_DAYS - 1))
        yield fetch_batch(client, start, end), start, end
        start = end + timedelta(days=1)


def sync(db, client, through, start=None, *, also_load=None):
    targets = [db] if also_load is None else [db, also_load]
    for frame, start, end in batches(db, client, through, start, also_load=also_load):
        for target in targets:
            store_batch(target, frame, start, end)
        print(f"Source {start} through {end} | {len(frame):,} city-hours")
