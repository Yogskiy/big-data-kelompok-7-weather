from src.config import RAW


def extract(db):
    # Complete history is needed for medians and city summaries.
    return db.frame(f"SELECT {', '.join(RAW)} FROM {db.name('source.weather_raw')} ORDER BY city, time")
