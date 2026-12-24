"""Validate raw coverage, each lane and parity between final outputs."""

from datetime import date

import numpy as np
import pandas as pd

from src.config import CITIES, CLEAN, CODES, FIRST, LANES, OPTIONAL, RAW


def validate_keys(frame, days):
    hours = [f"{day}T{hour:02d}:00" for day in days for hour in range(24)]
    expected = pd.MultiIndex.from_product(
        [CITIES.city, hours], names=["city", "time"]
    )
    keys = pd.MultiIndex.from_frame(frame[["city", "time"]])
    if len(keys) != len(expected) or not keys.is_unique or not keys.isin(expected).all():
        raise ValueError("Missing, duplicate or unexpected city-hour")


def validate_batch(frame, start, end):
    if start > end or list(frame.columns) != RAW:
        raise ValueError("Invalid date range or raw schema")
    validate_keys(frame, pd.date_range(start, end).strftime("%Y-%m-%d"))
    if frame.drop(columns=list(OPTIONAL)).isna().any().any():
        raise ValueError("Missing required source values")
    numeric = frame.drop(columns=["city", "time"])
    if np.isinf(numeric.to_numpy(dtype=float)).any():
        raise ValueError("Infinite source values")
    if not frame.weather_code.isin(CODES.weather_code).all():
        raise ValueError("Unknown WMO weather code")
    if (frame[["rain", "showers"]] < 0).any().any():
        raise ValueError("Negative rainfall")
    for col in ["relative_humidity_2m", "cloud_cover", "precipitation_probability"]:
        values = frame[col].dropna()
        if not values.between(0, 100).all() or (values % 1 != 0).any():
            raise ValueError(f"Invalid percentage in {col}")


def hourly_key_sql(db, column):
    """Text keys must be canonical, whole WIB hours. Normalize invalid dates too."""
    if db.postgres:
        return f"""to_char(date_trunc('hour', {column}::timestamp), 'YYYY-MM-DD"T"HH24:MI')"""
    return f"strftime('%Y-%m-%dT%H:00', julianday({column}))"


def validate_calendar(db, source, *, first=None, last=None):
    """Check a continuous calendar, even if the same hour is missing from both tables.

    The primary key (city, time) is unique. With canonical timestamps, the
    expected endpoints and count per city therefore prove full hourly coverage.
    """
    bounds, params = [], []
    if first is not None:
        bounds.append("time >= ?")
        params.append(f"{first}T00:00")
    if last is not None:
        bounds.append("time <= ?")
        params.append(f"{last}T23:00")
    where = "WHERE " + " AND ".join(bounds) if bounds else ""
    rows = db.execute(f"""
        SELECT city, MIN(time), MAX(time), COUNT(*),
               SUM(CASE WHEN time = {hourly_key_sql(db, 'time')} THEN 0 ELSE 1 END)
        FROM {source} {where} GROUP BY city
    """, tuple(params)).fetchall()
    if {r[0] for r in rows} != set(CITIES.city):
        raise ValueError(f"Missing or unexpected cities in {source}")
    if any(r[4] for r in rows):
        raise ValueError(f"Invalid timestamp in {source}. Expected YYYY-MM-DDTHH:00 WIB")
    start = first or date.fromisoformat(min(r[1] for r in rows)[:10])
    end = last or date.fromisoformat(max(r[2] for r in rows)[:10])
    expected = ((end - start).days + 1) * 24
    for city, lo, hi, n, _ in rows:
        if (lo, hi, n) != (f"{start}T00:00", f"{end}T23:00", expected):
            raise ValueError(f"Incomplete hourly calendar for {city} in {source} ({start} to {end})")
    return expected * len(rows)


def validate_lane(db, lane):
    hourly = db.name(LANES[lane][0])
    if db.postgres and lane == "etl":
        total = validate_calendar(db, hourly, first=FIRST)
        return validate_clean(db, lane, total)
    source = db.name(db.raw_table)
    total = validate_calendar(db, source)
    targets = [hourly]
    if lane == "elt" and not db.postgres:
        targets.append(db.name("elt.weather_raw"))
    hour = "time::timestamp" if db.postgres else "time"
    for target in targets:
        if db.scalar(f"SELECT COUNT(*) FROM {target}") != total or db.scalar(f"""
            SELECT EXISTS(SELECT city, {hour} FROM {source} EXCEPT SELECT city, time FROM {target})
        """):
            raise ValueError(f"Incomplete coverage in {target}")
    return validate_clean(db, lane, total)


def validate_clean(db, lane, total):
    hourly, summary = map(db.name, LANES[lane])
    nulls = " OR ".join(f"{col} IS NULL" for col in CLEAN)
    if db.scalar(f"""SELECT COUNT(*) FROM {hourly}
                     WHERE ABS(precipitation - (rain + showers)) > 0.0051
                     OR dew_point_2m > temperature_2m
                     OR precipitation_probability NOT BETWEEN 0 AND 100 OR {nulls}"""):
        raise ValueError(f"Invalid cleaned data in {hourly}")
    if db.execute(f"SELECT COUNT(*), SUM(total_observasi) FROM {summary}").fetchone() != (
        len(CITIES), total
    ):
        raise ValueError(f"Invalid city totals in {summary}")
    return total


def compare_outputs(db):
    for left, right in zip(LANES["etl"], LANES["elt"], strict=True):
        # The primary keys are unique and each lane has already verified row counts.
        if db.scalar(f"""SELECT EXISTS(
                SELECT * FROM {db.name(left)} EXCEPT SELECT * FROM {db.name(right)}
        )"""):
            raise ValueError(f"Outputs differ: {left} and {right}")
