"""ETL transformations are computed in memory before writing either target."""

import numpy as np

from src.config import CITIES, CLEAN, CODES, MEDIANS, META, SUMMARY


RAIN_LABELS = (
    "Tidak Hujan (0 mm)", "Hujan Ringan (0.1-5 mm)", "Hujan Sedang (5.1-10 mm)",
    "Hujan Lebat (10.1-20 mm)", "Hujan Sangat Lebat (>20 mm)",
)


def transform(raw, *, record=None):
    """Keep the 26-column contract. The full-history ETL report can trace these steps."""
    df = raw.drop(columns=["snow_depth", "snowfall"])
    if record:
        record("snow", df, "Kolom salju tetap tersedia di sumber dan tidak masuk keluaran hujan.")
    df["precipitation"] = (df.rain + df.showers).round(2)
    if record:
        changed = (df.precipitation != raw.precipitation).sum()
        record("precipitation", df, "Gunakan rain + showers agar definisi antarperiode sama.", changed)
    capped = (df.dew_point_2m > df.temperature_2m).sum()
    df["dew_point_2m"] = np.minimum(df.dew_point_2m, df.temperature_2m)
    if record:
        record("dew_point", df, "Batasi titik embun pada suhu udara.", capped)
    df["is_raining"] = (df.precipitation > 0).astype(int)
    df = df.merge(MEDIANS, on=["weather_code", "is_raining"], how="left", validate="many_to_one")
    if record:
        record("join_medians", df, "Left join kode WMO dan status hujan untuk mencari median tetap.",
               df.median_probability.isna().sum())
        missing = df.precipitation_probability.isna().sum()
    df["precipitation_probability"] = df.precipitation_probability.astype(float).fillna(df.median_probability)
    if record:
        record("impute", df, "Isi hanya probabilitas kosong. Nilai nol tetap dipertahankan.", missing)
    df = df.merge(CITIES[META], on="city", how="left", validate="many_to_one")
    if record:
        record("join_cities", df, "Left join city untuk status dan wilayah.", df.region.isna().sum())
    df = df.merge(CODES, on="weather_code", how="left", validate="many_to_one")
    if record:
        record("join_wmo", df, "Left join weather_code untuk label WMO.", df.weather_label.isna().sum())
    rain = df.precipitation
    df["rain_intensity_category"] = np.select(
        [rain == 0, rain <= 5, rain <= 10, rain <= 20],
        RAIN_LABELS[:-1], default=RAIN_LABELS[-1],
    )
    vpd = df.vapour_pressure_deficit
    df["vpd_stress_category"] = np.select(
        [vpd < 0.4, vpd <= 1.2, vpd <= 2],
        ["Rendah / Risiko Jamur (<0.4 kPa)", "Optimal Transpirasi (0.4-1.2 kPa)",
         "Stres Air Sedang (1.2-2.0 kPa)"],
        default="Stres Air Tinggi (>2.0 kPa)",
    )
    if record:
        record("categories", df, "Kelompokkan intensitas hujan dan tekanan uap untuk analisis.")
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
