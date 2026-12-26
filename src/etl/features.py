"""Time features are computed within a location and only use observations through t."""

import pandas as pd

from src.etl.transform import RAIN_LABELS


def add_history(data):
    """Input has unique, sorted, whole hours. Keep all rows, including incomplete windows."""
    city = data.groupby("city", sort=False)
    hour = pd.Timedelta(1, unit="h")
    rain = data.precipitation + city.precipitation.shift(1) + city.precipitation.shift(2)
    pressure = data.surface_pressure - city.surface_pressure.shift(3)
    data["hour_wib"] = data.time.dt.hour
    data["month_wib"] = data.time.dt.month
    data["rain_mm_last_3h"] = rain.round(2).where(city.time.shift(2).eq(data.time - 2 * hour))
    data["pressure_change_3h"] = pressure.round(2).where(city.time.shift(3).eq(data.time - 3 * hour))
    data["dew_point_gap_c"] = (data.temperature_2m - data.dew_point_2m).round(2)


def rain_fences(data):
    """Freeze the reference at wet hours in 2024, even if another year is appended."""
    wet = data.loc[data.time.dt.year.eq(2024) & data.precipitation.ge(0.1), "precipitation"]
    if wet.empty:
        raise ValueError("No wet hours in the 2024 IQR reference")
    q1, q3 = wet.quantile([0.25, 0.75])
    margin = 1.5 * (q3 - q1)
    # Avoid classifying a measurement exactly on the fence due to floating point noise.
    return {"wet_hours": len(wet), "q1": q1, "q3": q3,
            "lower": round(q1 - margin, 8), "upper": round(q3 + margin, 8)}


def enrich(clean, locations, record):
    data = clean.merge(locations[["city", "kode_wilayah"]], on="city", how="left", validate="many_to_one")
    record("join_geography", data, "Left join city untuk ID kabupaten/kota Wilayah.id.",
           data.kode_wilayah.isna().sum())
    fences = rain_fences(data)
    wet = data.precipitation.ge(0.1)
    data["is_rain_outlier"] = wet & ~data.precipitation.between(fences["lower"], fences["upper"])
    record("iqr", data, "Tandai nilai di luar pagar IQR jam hujan 2024 tanpa menghapusnya.",
           data.is_rain_outlier.sum())
    for column in ("relative_humidity_2m", "cloud_cover"):
        data[column + "_norm"] = data[column] / 100.0
    record("min_max", data, "Gunakan batas fisik 0–100 persen untuk kelembapan dan tutupan awan.")
    codes = pd.Categorical(data.rain_intensity_category, categories=RAIN_LABELS, ordered=True)
    data["rain_intensity_code"] = codes.codes
    record("ordinal", data, "Urutkan intensitas dari kering (0) sampai sangat lebat (4).")
    add_history(data)
    record("features", data, "Hitung waktu, hujan 3 jam, perubahan tekanan dan selisih titik embun per lokasi.")
    return data, fences
