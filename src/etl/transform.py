"""ETL transformations are computed in memory before writing either target."""

import numpy as np

from src.config import CITIES, CLEAN, CODES, MEDIANS, META, SUMMARY


def transform(raw):
    df = raw.drop(columns=["snow_depth", "snowfall"])
    df["precipitation"] = (df.rain + df.showers).round(2)
    df["dew_point_2m"] = np.minimum(df.dew_point_2m, df.temperature_2m)
    df["is_raining"] = (df.precipitation > 0).astype(int)
    df = df.merge(MEDIANS, on=["weather_code", "is_raining"], how="left", validate="many_to_one")
    df["precipitation_probability"] = df.precipitation_probability.astype(float).fillna(df.median_probability)
    df = df.merge(CITIES[META], on="city", how="left", validate="many_to_one")
    df = df.merge(CODES, on="weather_code", how="left", validate="many_to_one")
    rain = df.precipitation
    df["rain_intensity_category"] = np.select(
        [rain == 0, rain <= 5, rain <= 10, rain <= 20],
        ["Tidak Hujan (0 mm)", "Hujan Ringan (0.1-5 mm)", "Hujan Sedang (5.1-10 mm)",
         "Hujan Lebat (10.1-20 mm)"],
        default="Hujan Sangat Lebat (>20 mm)",
    )
    vpd = df.vapour_pressure_deficit
    df["vpd_stress_category"] = np.select(
        [vpd < 0.4, vpd <= 1.2, vpd <= 2],
        ["Rendah / Risiko Jamur (<0.4 kPa)", "Optimal Transpirasi (0.4-1.2 kPa)",
         "Stres Air Sedang (1.2-2.0 kPa)"],
        default="Stres Air Tinggi (>2.0 kPa)",
    )
    if df[CLEAN].isna().any().any():
        raise ValueError("Unresolved ETL values. Check WMO codes and probability medians")
    return df[CLEAN]


def summarize(clean):
    # Use the earliest site metadata even if a later API grid elevation changes.
    df = clean.sort_values(["city", "time"]).copy()
    df["heavy"] = df.precipitation > 10
    for col in ("temperature_2m", "vapour_pressure_deficit"):
        df[col] = (df[col] * 100).round().astype("int64")
    summary = df.groupby("city", as_index=False).agg(
        status_administratif=("status_administratif", "first"),
        region=("region", "first"),
        elevation_m=("elevation_m", "first"),
        total_observasi=("time", "size"),
        suhu_rata2_c=("temperature_2m", "sum"),
        total_curah_hujan_mm=("precipitation", "sum"),
        hujan_maks_per_jam_mm=("precipitation", "max"),
        jam_hujan_lebat=("heavy", "sum"),
        vpd_rata2_kpa=("vapour_pressure_deficit", "sum"),
    )
    # Average integer hundredths, rounding ties away from zero like SQL.
    for col in ("suhu_rata2_c", "vpd_rata2_kpa"):
        total = summary[col]
        n = summary.total_observasi
        summary[col] = np.sign(total) * ((2 * total.abs() + n) // (2 * n)) / 100
    summary["total_curah_hujan_mm"] = summary.total_curah_hujan_mm.round(2)
    return summary[SUMMARY]
