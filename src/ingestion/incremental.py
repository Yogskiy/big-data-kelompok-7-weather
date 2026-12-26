"""Find incomplete days and replay the last three eligible days for corrections."""

from datetime import timedelta

from src.common.validation import hourly_key_sql
from src.config import CITIES, LAST
from src.ingestion.historical import store_batch
from src.ingestion.openmeteo import fetch_batch

FIRST_UPDATE = LAST + timedelta(days=1)
BATCH_DAYS = 31
REPLAY_DAYS = 3


def missing_days(db, first, last, *, table=None):
    """Use the destination's unique city-hour keys, even on a fresh runtime."""
    cities = tuple(CITIES.city)
    placeholders = ", ".join("?" for _ in cities)
    with db.transaction():
        covered = dict(db.execute(f"""
            SELECT substr(time, 1, 10), COUNT(*) FROM {db.name(table or db.raw_table)}
            WHERE time >= ? AND time <= ? AND city IN ({placeholders})
              AND time = {hourly_key_sql(db, 'time')}
            GROUP BY 1
        """, (f"{first}T00:00", f"{last}T23:00", *cities)).fetchall())
    days = (first + timedelta(days=i) for i in range((last - first).days + 1))
    return {day for day in days if covered.get(day.isoformat()) != len(cities) * 24}


def update_days(db, through, start=None, *, table=None):
    if not FIRST_UPDATE <= (start or FIRST_UPDATE) <= through:
        raise ValueError(f"API range must start on or after {FIRST_UPDATE} and end on or after start")
    if start is not None:
        return {start + timedelta(days=i) for i in range((through - start).days + 1)}
    days = missing_days(db, FIRST_UPDATE, through, table=table)
    replay = {through - timedelta(days=i) for i in range(REPLAY_DAYS)}
    return days | {day for day in replay if day >= FIRST_UPDATE}


def next_start(db, through):
    return min(update_days(db, through))


def date_ranges(days):
    """Group requested days without fetching the complete dates between gaps."""
    start = end = None
    for day in sorted(days):
        if start is None:
            start = day
        elif (day - end).days != 1 or (day - start).days >= BATCH_DAYS:
            yield start, end
            start = day
        end = day
    if start is not None:
        yield start, end


def batches(db, client, through, start=None, *, also_load=None, table=None):
    days = update_days(db, through, start, table=table)
    if also_load is not None:
        days |= update_days(also_load, through, start)
    pipeline = "ELT" if db.postgres else "SHARED"
    if table == "etl.weather_hourly":
        pipeline = "ETL"
    for first, last in date_ranges(days):
        yield fetch_batch(client, first, last, pipeline=pipeline), first, last


def sync(db, client, through, start=None, *, also_load=None):
    targets = [db] if also_load is None else [db, also_load]
    for frame, start, end in batches(db, client, through, start, also_load=also_load):
        for target in targets:
            store_batch(target, frame, start, end)
        print(f"Source {start} through {end} | {len(frame):,} city-hours")
