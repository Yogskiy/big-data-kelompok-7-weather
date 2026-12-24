"""The local comparison runner stages queued SQLite days inside its transaction."""

from src.config import RAW
from src.elt.transform import transform


def run(db, days):
    columns = ", ".join(RAW)
    updates = ", ".join(f"{col}=excluded.{col}" for col in RAW if col not in ("city", "time"))
    db.execute(f"""
        INSERT INTO {db.name('elt.weather_raw')} ({columns})
        SELECT {', '.join('r.' + col for col in RAW)}
        FROM {db.name('source.weather_raw')} r
        JOIN {db.name('source.pending')} p ON p.day = substr(r.time, 1, 10)
        WHERE p.lane = 'elt'
        ON CONFLICT (city, time) DO UPDATE SET {updates}
    """)
    transform(db)
