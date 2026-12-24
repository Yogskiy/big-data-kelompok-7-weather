"""ELT for Supabase or a local PostgreSQL database. No implicit schema changes."""

import pandas as pd

from src.common.validation import validate_lane
from src.config import CITIES, CODES, FIRST, HISTORY, LAST, MEDIANS, META
from src.elt.transform import transform
from src.ingestion.historical import store_batch


def check_references(db):
    """Reject reference drift before loading new data or publishing a result."""
    for table, expected in (
        ("reference.cities", CITIES[META]),
        ("reference.weather_codes", CODES),
        ("reference.precipitation_medians", MEDIANS),
    ):
        actual = db.frame(f"SELECT {', '.join(expected.columns)} FROM {db.name(table)}")
        if len(actual) != len(expected) or set(actual.itertuples(index=False, name=None)) != set(
            expected.itertuples(index=False, name=None)
        ):
            raise ValueError(f"Reference mismatch in {db.name(table)}. Check config/ before publishing.")


def extract_history(db):
    """Only a fresh table needs the CSV. Never overwrite partial history implicitly."""
    raw = db.name("elt.weather_raw")
    with db.transaction():
        check_references(db)
        total, history = db.execute(f"""
            SELECT COUNT(*), COUNT(*) FILTER (WHERE time BETWEEN ? AND ?) FROM {raw}
        """, (f"{FIRST}T00:00", f"{LAST}T23:00")).fetchone()
    if not total:
        return pd.read_csv(HISTORY, float_precision="round_trip")
    if history != ((LAST - FIRST).days + 1) * 24 * len(CITIES):
        raise ValueError("Incomplete historical data. Check the raw table before importing.")
    return None


def load_history(db, frame):
    if frame is not None:
        store_batch(db, frame, FIRST, LAST)


def coverage(db):
    with db.transaction():
        return db.frame(f"""
            SELECT substr(time,1,4) AS tahun, COUNT(DISTINCT city) AS kota,
                   MIN(time) AS awal, MAX(time) AS akhir, COUNT(*) AS observasi,
                   COUNT(*) - COUNT(precipitation_probability) AS probabilitas_kosong
            FROM {db.name('elt.weather_raw')} GROUP BY 1 ORDER BY 1
        """)


def publish(db):
    """A failed transformation leaves committed raw data available for a retry."""
    with db.transaction():
        check_references(db)
        raw = db.name("elt.weather_raw")
        medians = db.name("reference.precipitation_medians")
        missing = db.execute(f"""
            SELECT DISTINCT r.weather_code
            FROM {raw} r LEFT JOIN {medians} m ON r.weather_code=m.weather_code
              AND m.is_raining=CASE WHEN ROUND((r.rain+r.showers)::numeric,2)>0 THEN 1 ELSE 0 END
            WHERE r.precipitation_probability IS NULL AND m.median_probability IS NULL
        """).fetchall()
        if missing:
            raise ValueError(f"No historical median for weather codes {missing}")
        changed = transform(db)
        total = validate_lane(db, "elt")
    return {"total": total, "changed": changed}


def results(db):
    with db.transaction():
        return db.frame(f"SELECT * FROM {db.name('elt.city_summary')} ORDER BY city")
