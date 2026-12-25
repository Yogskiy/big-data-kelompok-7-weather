"""Read-only ETL/ELT comparison over the same complete WIB dates."""

from datetime import timedelta

from src.config import CITIES, CLEAN, FIRST, SUMMARY
from src.elt.transform import summary_sql


def _differences(db, left, right, columns, keys, params):
    """The unique keys are compared separately from exact, null-safe values."""
    fields = [col for col in columns if col not in keys]
    checks = [f"a.{col} IS DISTINCT FROM b.{col}" for col in fields]
    both = "a.city IS NOT NULL AND b.city IS NOT NULL"
    counts = ", ".join(f"COUNT(*) FILTER (WHERE {both} AND {check})" for check in checks)
    row = db.execute(f"""
        SELECT COUNT(a.city), COUNT(b.city),
               COUNT(*) FILTER (WHERE b.city IS NULL), COUNT(*) FILTER (WHERE a.city IS NULL),
               COUNT(*) FILTER (WHERE {both} AND ({" OR ".join(checks)})), {counts}
        FROM ({left}) a FULL JOIN ({right}) b USING ({", ".join(keys)})
    """, params).fetchone()
    return {
        "etl": row[0], "elt": row[1], "only_etl": row[2], "only_elt": row[3],
        "different": row[4],
        "by_column": {c: n for c, n in zip(fields, row[5:], strict=True) if n},
    }


def _window(db, lane):
    # ETL stores local ISO text. ELT already stores a timestamp without time zone.
    cols = ", ".join("time::timestamp AS time" if c == "time" else c for c in CLEAN)
    return (f"SELECT {cols} FROM {db.name(lane + '.weather_hourly')} "
            "WHERE time::timestamp >= ? AND time::timestamp < ?")


def _summary(db, lane, full):
    if full:
        return f"SELECT * FROM {db.name(lane + '.city_summary')}"
    return (f"WITH scoped_hours AS ({_window(db, lane)}) "
            f"SELECT * FROM ({summary_sql(db, lane, scoped=True)}) summary")


def compare(db, through=None, *, sync_status=False):
    """Use a fresh PostgreSQL connection and one consistent, read-only snapshot."""
    if not db.postgres:
        raise ValueError("Use PostgreSQL. SQLite already compares outputs in main.py.")
    with db.conn:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        coverage = {}
        for lane in ("etl", "elt"):
            total, first, last = db.execute(f"""
                SELECT COUNT(*), MIN(time::date), MAX(time::date)
                FROM {db.name(lane + '.weather_hourly')}
            """).fetchone()
            if not total or first != FIRST:
                raise ValueError(f"{lane.upper()} must have data starting on {FIRST}")
            coverage[lane] = {"total": total, "last": last}
        latest = min(item["last"] for item in coverage.values())
        end = through or latest
        if not FIRST <= end <= latest:
            raise ValueError(f"Choose a common end date from {FIRST} through {latest}")
        bounds = (FIRST, end + timedelta(days=1))
        expected = (bounds[1] - FIRST).days * 24 * len(CITIES)
        # Under unique (city,time) keys, valid slots plus the expected count
        # detect even a gap shared by both lanes or an off-hour replacement.
        for lane in coverage:
            canonical = ("time = to_char(date_trunc('hour',time::timestamp), 'YYYY-MM-DD\"T\"HH24:MI')"
                         if lane == "etl" else "time = date_trunc('hour', time)")
            coverage[lane]["invalid_keys"] = db.scalar(f"""
                SELECT COUNT(*) FROM {db.name(lane + '.weather_hourly')}
                WHERE time::timestamp >= ? AND time::timestamp < ?
                  AND (city NOT IN ? OR NOT ({canonical}))
            """, (*bounds, tuple(CITIES.city)))
        hours = _differences(db, _window(db, "etl"), _window(db, "elt"),
                             CLEAN, ["city", "time"], bounds * 2)
        full = all(item["last"] == end for item in coverage.values())
        cities = _differences(db, _summary(db, "etl", full), _summary(db, "elt", full),
                              SUMMARY, ["city"], () if full else bounds * 2)
        if sync_status:
            raw_count, raw_end = db.execute(f"""
                SELECT COUNT(*), MAX(time::date) FROM {db.name('elt.weather_raw')}
            """).fetchone()

    def match(result, size):
        return (result["etl"] == result["elt"] == size
                and not (result["only_etl"] or result["only_elt"] or result["different"]))

    ok = (match(hours, expected) and match(cities, len(CITIES))
          and not any(item["invalid_keys"] for item in coverage.values()))
    report = {"through": end, "expected": expected, "coverage": coverage, "hourly": hours,
              "cities": cities, "summary_source": "views" if full else "window", "match": ok}
    if sync_status:
        report["raw"] = {"total": raw_count, "last": raw_end}
        report["synchronized"] = (ok and full and raw_end == end and raw_count == expected
                                  and all(item["total"] == expected for item in coverage.values()))
    return report
