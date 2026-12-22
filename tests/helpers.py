from datetime import date

import pandas as pd

from src.config import CITIES, RAW

DAY = date(2026, 1, 1)


def sample(day=DAY):
    """Complete day for all locations, with one imputation per location."""
    hours = pd.date_range(day, periods=24, freq="h").strftime("%Y-%m-%dT%H:%M")
    frame = pd.MultiIndex.from_product([CITIES.city, hours], names=["city", "time"]).to_frame(index=False)
    frame = frame.reindex(columns=RAW, fill_value=0.0)
    frame["weather_code"] = 61
    frame["temperature_2m"] = 25.0
    frame["dew_point_2m"] = 26.0
    frame["showers"] = 1.0
    frame["precipitation_probability"] = 60.0
    frame.loc[::24, "precipitation_probability"] = None
    return frame
