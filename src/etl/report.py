"""Show the effect of the Python transformations before connecting for Load."""

import pandas as pd


def quality(raw, clean):
    def counts(frame):
        return [
            len(frame), frame.duplicated(["city", "time"]).sum(),
            frame.precipitation_probability.isna().sum(),
            frame.precipitation.isna().sum(),
            ((frame.precipitation - (frame.rain + frame.showers)).abs() > 0.05).sum(),
            (frame.dew_point_2m > frame.temperature_2m).sum(),
            (frame.precipitation >= 0.1).sum(), (frame.precipitation > 10).sum(),
        ]

    return pd.DataFrame({
        "Pemeriksaan": [
            "Jumlah observasi", "Pasangan kota dan jam ganda", "Probabilitas kosong",
            "Presipitasi kosong", "Selisih presipitasi > 0,05 mm", "Titik embun > suhu",
            "Jam hujan ≥ 0,1 mm", "Jam hujan > 10 mm",
        ],
        "Mentah": counts(raw), "Bersih": counts(clean),
    })


def examples(raw, clean):
    """Match on keys so a reordered batch still shows the right source values."""
    fields = ["city", "time", "precipitation_probability", "precipitation", "dew_point_2m"]
    data = raw[fields].merge(
        clean[fields + ["weather_code", "rain", "showers", "temperature_2m"]],
        on=["city", "time"], suffixes=("_asli", ""), validate="one_to_one",
    )
    missing = data.precipitation_probability_asli.isna()
    cases = {
        "Imputasi saat hujan": missing & (data.precipitation > 0),
        "Imputasi saat kering": missing & (data.precipitation == 0),
        "Koreksi hujan lebat": (data.precipitation_asli <= 10) & (data.precipitation > 10),
        "Koreksi titik embun": data.dew_point_2m_asli > data.temperature_2m,
        "Nilai tetap": (~missing & (data.precipitation_asli == data.precipitation)
                        & (data.dew_point_2m_asli == data.dew_point_2m)),
    }
    rows = [data.loc[mask].head(1).assign(kasus=label) for label, mask in cases.items() if mask.any()]
    result = pd.concat(rows, ignore_index=True) if rows else data.head(1).assign(kasus="Contoh")
    result = result.rename(columns={
        "weather_code": "wmo", "precipitation_probability_asli": "peluang_asli",
        "precipitation_probability": "peluang", "precipitation_asli": "mm_asli",
        "precipitation": "mm", "temperature_2m": "suhu", "dew_point_2m_asli": "embun_asli",
        "dew_point_2m": "embun",
    })
    return result[["kasus", "city", "time", "wmo", "peluang_asli", "peluang",
                   "mm_asli", "rain", "showers", "mm", "suhu", "embun_asli", "embun"]]
