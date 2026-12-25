"""Render the same SQL transformation for PostgreSQL and local SQLite."""

from pathlib import Path

from src.config import CLEAN, SUMMARY

SQL = Path(__file__).parent / "sql"


def hourly_sql(db):
    scope = "" if db.postgres else """
        JOIN source_pending p ON p.day = substr(r.time, 1, 10) AND p.lane = 'elt'
    """
    return (SQL / "weather_hourly.sql").read_text(encoding="utf-8").format(
        raw=db.name("elt.weather_raw"), scope=scope,
        hour="b.time::timestamp" if db.postgres else "b.time",
        cities=db.name("reference.cities"), codes=db.name("reference.weather_codes"),
        medians=db.name("reference.precipitation_medians"),
    )


def summary_sql(db, lane, *, scoped=False):
    """A comparison may supply a date-filtered CTE named scoped_hours."""
    return (SQL / "city_summary.sql").read_text(encoding="utf-8").format(
        hourly="scoped_hours" if scoped else db.name(f"{lane}.weather_hourly")
    )


def transform(db):
    target = db.name("elt.weather_hourly")
    columns = ", ".join(CLEAN)
    query = hourly_sql(db)
    if db.postgres:
        # Reconcile all raw hours, including corrections after a failed run.
        # EXCEPT avoids updating rows that already have the expected values.
        query += f"\nEXCEPT SELECT {columns} FROM {target}"
    updates = ", ".join(f"{c}=excluded.{c}" for c in CLEAN if c not in ("city", "time"))
    changed = db.execute(f"""
        INSERT INTO {target} ({columns})
        {query}
        ON CONFLICT (city, time) DO UPDATE SET {updates}
    """).rowcount
    if not db.postgres:
        updates = ", ".join(f"{c}=excluded.{c}" for c in SUMMARY if c != "city")
        db.execute(f"""
            INSERT INTO {db.name('elt.city_summary')} ({', '.join(SUMMARY)})
            {summary_sql(db, 'elt')}
            ON CONFLICT (city) DO UPDATE SET {updates}
        """)
    return changed
