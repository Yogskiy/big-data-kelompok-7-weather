"""Validate raw coverage, each lane and parity between final outputs."""

import numpy as np
import pandas as pd

from src.config import CITIES, CLEAN, CODES, LANES, OPTIONAL, RAW


def validate_batch(frame, start, end):
    if start > end or list(frame.columns) != RAW:
        raise ValueError("Invalid date range or raw schema")
    hours = pd.date_range(start, periods=((end - start).days + 1) * 24, freq="h")
    expected = pd.MultiIndex.from_product(
        [CITIES.city, hours.strftime("%Y-%m-%dT%H:%M")], names=["city", "time"]
    )
    keys = pd.MultiIndex.from_frame(frame[["city", "time"]])
    if len(keys) != len(expected) or not keys.is_unique or not keys.isin(expected).all():
        raise ValueError(f"Missing, duplicate or unexpected city-hour in {start} through {end}")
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


def validate_lane(db, lane):
    source = db.name(db.raw_table)
    hourly, summary = map(db.name, LANES[lane])
    total = db.scalar(f"SELECT COUNT(*) FROM {source}")
    if not total:
        raise ValueError("Empty weather source")
    targets = [hourly]
    if lane == "elt" and not db.postgres:
        targets.append(db.name("elt.weather_raw"))
    hour = "time::timestamp" if db.postgres else "time"
    for target in targets:
        if db.scalar(f"SELECT COUNT(*) FROM {target}") != total or db.scalar(f"""
            SELECT EXISTS(SELECT city, {hour} FROM {source} EXCEPT SELECT city, time FROM {target})
        """):
            raise ValueError(f"Incomplete coverage in {target}")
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
