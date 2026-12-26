"""Six checks for the ETL analysis, evaluated on both the input and the result."""

import numpy as np
import pandas as pd
from pandas.api import types

from src.config import CLEAN, CODES, FIRST, RAW, TIMEZONE

KEY = ["city", "time"]
WINDOWS = {"rain_mm_last_3h": 2, "pressure_change_3h": 3}
EXTRA = ["kode_wilayah", "is_rain_outlier", "relative_humidity_2m_norm", "cloud_cover_norm",
         "rain_intensity_code", "hour_wib", "month_wib", *WINDOWS, "dew_point_gap_c"]
TEXT = {"city", "region", "status_administratif", "weather_label", "rain_intensity_category",
        "vpd_stress_category", "kode_wilayah"}
INTEGERS = {"weather_code", "cloud_cover", "relative_humidity_2m", "hour_wib", "month_wib",
            "rain_intensity_code"}


def missing_profile(before, after):
    def profile(frame, stage):
        return pd.DataFrame({stage + "_dtype": frame.dtypes.astype(str),
                             stage + "_missing": frame.isna().sum(),
                             stage + "_pct": (frame.isna().mean() * 100).round(5)})

    return pd.concat([profile(before, "before"), profile(after, "after")], axis=1).rename_axis("column")


def type_errors(frame, columns):
    def matches(name):
        col = frame[name]
        if name == "time":
            return isinstance(col.dtype, pd.DatetimeTZDtype) and str(col.dt.tz) == TIMEZONE
        if name in TEXT:
            return types.is_string_dtype(col.dropna())
        if name in INTEGERS:
            return types.is_integer_dtype(col)
        if name == "is_rain_outlier":
            return types.is_bool_dtype(col)
        return types.is_numeric_dtype(col) and not types.is_bool_dtype(col)

    return [name for name in columns if name not in frame or not matches(name)]


def distribution(frame, reference):
    """Only rounding may alter the mean. Wet and heavy shares use the same rounded units."""
    def metrics(values, data):
        city = data.city
        return pd.DataFrame({"temperature_c": data.temperature_2m.groupby(city).mean(),
                             "mean_mm": values.groupby(city).mean(),
                             "wet_pct": values.ge(0.1).groupby(city).mean() * 100,
                             "heavy_pct": values.gt(10).groupby(city).mean() * 100})

    expected = metrics((reference.rain + reference.showers).round(2), reference)
    observed = metrics(frame.precipitation, frame)
    delta = (observed - expected).abs()
    ok = (delta.temperature_c.le(0.01) & delta.mean_mm.le(0.005 + 1e-10)
          & delta.wet_pct.le(1e-9) & delta.heavy_pct.le(1e-9))
    report = observed.join(expected.add_prefix("expected_"), how="outer")
    report["status"] = np.where(ok.reindex(report.index), "PASS", "FAIL")
    return report


def validate(frame, reference, locations, *, final):
    """Reference holds unique source hours. Count violations in the units shown."""
    columns = CLEAN + EXTRA if final else RAW
    required = [c for c in columns if c not in (WINDOWS if final else {"snowfall", "snow_depth"})]
    missing = frame[required].isna().sum().sum()
    if final:
        for col, lag in WINDOWS.items():
            previous = frame.groupby("city").time.shift(lag)
            expected = previous.eq(frame.time - pd.Timedelta(lag, unit="h"))
            missing += (frame[col].notna() != expected).sum()

    timestamp = pd.to_datetime(frame.time, format="ISO8601", errors="coerce")
    first = pd.Timestamp(FIRST, tz=timestamp.dt.tz)
    invalid = (timestamp.isna() | timestamp.lt(first) | timestamp.ne(timestamp.dt.floor("h"))
               | frame.dew_point_2m.gt(frame.temperature_2m)
               | frame[["rain", "showers", "precipitation"]].lt(0).any(axis=1))
    numbers = frame.select_dtypes(include="number")
    invalid |= np.isinf(numbers).any(axis=1)
    for col in ("relative_humidity_2m", "cloud_cover", "precipitation_probability"):
        invalid |= frame[col].notna() & ~frame[col].between(0, 100)
    orphans = ~frame.city.isin(locations.city) | ~frame.weather_code.isin(CODES.weather_code)
    if final:
        invalid |= (~frame.relative_humidity_2m_norm.between(0, 1)
                    | ~frame.cloud_cover_norm.between(0, 1)
                    | ~frame.rain_intensity_code.between(0, 4)
                    | ~frame.hour_wib.between(0, 23) | ~frame.month_wib.between(1, 12)
                    | frame.dew_point_gap_c.lt(0) | frame.rain_mm_last_3h.lt(0))
        expected_ids = frame.city.map(locations.set_index("city").kode_wilayah)
        orphans |= frame.kode_wilayah.ne(expected_ids) | frame.kode_wilayah.isna()
        orphans |= frame.weather_label.ne(frame.weather_code.map(CODES.set_index("weather_code").weather_label))
    errors = type_errors(frame, columns)
    dist = distribution(frame, reference)
    checks = [
        ("uniqueness", frame[["city"]].assign(time=timestamp).duplicated(KEY).sum(), "baris kunci berulang"),
        ("null", missing, "sel wajib atau jendela tidak sesuai"),
        ("range", invalid.sum(), "baris di luar batas"),
        ("datatype", len(errors), "kolom" + (f" ({', '.join(errors)})" if errors else "")),
        ("referential_integrity", orphans.sum(), "baris tanpa referensi yang sesuai"),
        ("distribution", dist.status.eq("FAIL").sum(), "lokasi di luar toleransi"),
    ]
    results = pd.DataFrame(checks, columns=["rule", "violations", "unit"]).set_index("rule")
    results["status"] = np.where(results.violations.eq(0), "PASS", "FAIL")
    return results, dist
