from src.config import RAW


def load_bronze(db, raw_select):
    columns = ", ".join(RAW)
    updates = ", ".join(f"{col}=excluded.{col}" for col in RAW if col not in ("city", "time"))
    db.execute(f"""
        INSERT INTO {db.name('elt.bronze_raw')} ({columns})
        {raw_select}
        ON CONFLICT (city, time) DO UPDATE SET {updates}
    """)
