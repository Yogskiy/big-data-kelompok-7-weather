"""Historical rain-prediction examples and baseline evaluation for the EDA notebook."""

import pandas as pd

from src.common.validation import validate_batch
from src.config import FIRST, HISTORY, LAST
from src.etl.features import add_history
from src.etl.transform import transform

RAIN_THRESHOLD_MM = 0.1
TARGET = "rain_next_hour"
WEATHER_FEATURES = (
    "temperature_2m", "relative_humidity_2m", "dew_point_2m", "surface_pressure",
    "cloud_cover", "visibility", "vapour_pressure_deficit", "wind_speed_10m",
)
NUMERIC_FEATURES = (*WEATHER_FEATURES, "rain_mm_t", "rain_mm_last_3h", "pressure_change_3h")


def historical_weather():
    raw = pd.read_csv(HISTORY, float_precision="round_trip")
    validate_batch(raw, FIRST, LAST)
    return raw, transform(raw)


def next_hour_examples(clean):
    """Align labels by city and exact WIB hour and build features through hour t."""
    fields = ["city", "time", "latitude", "longitude", "elevation_m",
              *WEATHER_FEATURES, "precipitation"]
    data = clean[fields].copy()
    data["time"] = pd.to_datetime(data.time, format="ISO8601")
    data = data.sort_values(["city", "time"]).reset_index(drop=True)
    if data.duplicated(["city", "time"]).any():
        raise ValueError("The input must have a unique observation per city and hour.")
    add_history(data)
    data = data.rename(columns={"time": "prediction_time_wib", "precipitation": "rain_mm_t"})
    prediction_time = "prediction_time_wib"

    by_city = data.groupby("city", sort=False)
    hour = pd.Timedelta(1, unit="h")
    data["target_time_wib"] = by_city[prediction_time].shift(-1)
    available = data["target_time_wib"].eq(data[prediction_time] + hour)
    data[TARGET] = by_city["rain_mm_t"].shift(-1).ge(RAIN_THRESHOLD_MM).astype("int8")

    return data.loc[available].drop(columns="dew_point_gap_c").reset_index(drop=True)


def binary_metrics(actual, prediction):
    tp = int(((actual == 1) & (prediction == 1)).sum())
    tn = int(((actual == 0) & (prediction == 0)).sum())
    fp = int(((actual == 0) & (prediction == 1)).sum())
    fn = int(((actual == 1) & (prediction == 0)).sum())

    def ratio(part, total):
        return part / total if total else 0.0

    return {"accuracy": ratio(tp + tn, tp + tn + fp + fn),
            "precision": ratio(tp, tp + fp), "recall": ratio(tp, tp + fn),
            "f1": ratio(2 * tp, 2 * tp + fp + fn), "TN": tn, "FP": fp, "FN": fn, "TP": tp}
