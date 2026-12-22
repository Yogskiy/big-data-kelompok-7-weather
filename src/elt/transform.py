from pathlib import Path

from src.config import CLEAN, SUMMARY

SQL = Path(__file__).parent / "sql"


def transform(db):
    tables = {
        "raw": db.name("elt.weather_raw"),
        "hourly": db.name("elt.weather_hourly"),
        "cities": db.name("reference.cities"),
        "codes": db.name("reference.weather_codes"),
        "pending": db.name("source.pending"),
    }
    for filename, target, columns, keys in (
        ("weather_hourly.sql", "elt.weather_hourly", CLEAN, ["city", "time"]),
        ("city_summary.sql", "elt.city_summary", SUMMARY, ["city"]),
    ):
        query = (SQL / filename).read_text(encoding="utf-8").format(**tables)
        updates = ", ".join(f"{col}=excluded.{col}" for col in columns if col not in keys)
        db.execute(f"""
            INSERT INTO {db.name(target)} ({', '.join(columns)})
            {query}
            ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {updates}
        """)
