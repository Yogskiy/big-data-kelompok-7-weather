from src.config import RAW


def extract(db):
    # City summaries cover the complete local history.
    return db.frame(f"SELECT {', '.join(RAW)} FROM {db.name('source.weather_raw')} ORDER BY city, time")
