"""PostgreSQL checks shared by the CLI and the ELT notebook."""

from src.config import CITIES, CODES, MEDIANS, META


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


def check_imputations(db):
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
