from pathlib import Path

from src.config import CLEAN, SUMMARY

SQL = Path(__file__).parent / "sql"


def transform(db):
    tables = {
        "bronze": db.name("elt.bronze_raw"),
        "silver": db.name("elt.silver_clean"),
        "cities": db.name("reference.cities"),
        "codes": db.name("reference.weather_codes"),
        "pending": db.name("source.pending"),
    }
    for filename, target, columns, keys in (
        ("silver.sql", "elt.silver_clean", CLEAN, ["city", "time"]),
        ("gold.sql", "elt.gold_city_summary", SUMMARY, ["city"]),
    ):
        query = (SQL / filename).read_text(encoding="utf-8").format(**tables)
        updates = ", ".join(f"{col}=excluded.{col}" for col in columns if col not in keys)
        db.execute(f"""
            INSERT INTO {db.name(target)} ({', '.join(columns)})
            {query}
            ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {updates}
        """)
