from src.config import RAW


def load(db, raw_select):
    columns = ", ".join(RAW)
    updates = ", ".join(f"{col}=excluded.{col}" for col in RAW if col not in ("city", "time"))
    db.execute(f"""
        INSERT INTO {db.name('elt.weather_raw')} ({columns})
        {raw_select}
        ON CONFLICT (city, time) DO UPDATE SET {updates}
    """)
