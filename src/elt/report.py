"""Small, read-only result sets for the ELT notebook."""

import pandas as pd

from src.config import CITIES


def coverage(db):
    with db.transaction():
        return db.frame(f"""
            SELECT substr(time,1,4) AS tahun, COUNT(DISTINCT city) AS kota,
                   MIN(time) AS awal, MAX(time) AS akhir, COUNT(*) AS observasi,
                   COUNT(*) - COUNT(precipitation_probability) AS probabilitas_kosong
            FROM {db.name('elt.weather_raw')} GROUP BY 1 ORDER BY 1
        """)


def results(db):
    with db.transaction():
        return db.frame(f"SELECT * FROM {db.name('elt.city_summary')} ORDER BY city")


def counts(db):
    with db.transaction():
        return {
            "mentah": db.scalar(f"SELECT COUNT(*) FROM {db.name('elt.weather_raw')}"),
            "bersih": db.scalar(f"SELECT COUNT(*) FROM {db.name('elt.weather_hourly')}"),
        }


def quality(db):
    """Compare the same loaded hours, before and after SQL cleaning."""
    measures = [
        "Jumlah observasi", "Pasangan kota dan jam ganda", "Jam hilang dalam rentang",
        "Probabilitas kosong",
        "Presipitasi kosong", "Selisih presipitasi > 0,05 mm", "Titik embun > suhu",
        "Jam hujan ≥ 0,1 mm", "Jam hujan > 10 mm",
    ]
    report = {"Pemeriksaan": measures}
    with db.transaction():
        for label, name in (("Mentah", "elt.weather_raw"), ("Bersih", "elt.weather_hourly")):
            # publish() has already rejected off-hour timestamps and unknown cities.
            report[label] = db.execute(f"""
                SELECT COUNT(*), COUNT(*) - COUNT(DISTINCT (city, time)),
                       (MAX(time)::date - MIN(time)::date + 1) * 24 * ? - COUNT(DISTINCT (city, time)),
                       COUNT(*) - COUNT(precipitation_probability),
                       COUNT(*) - COUNT(precipitation),
                       COUNT(*) FILTER (WHERE ABS(precipitation - (rain + showers)) > 0.05),
                       COUNT(*) FILTER (WHERE dew_point_2m > temperature_2m),
                       COUNT(*) FILTER (WHERE precipitation >= 0.1),
                       COUNT(*) FILTER (WHERE precipitation > 10)
                FROM {db.name(name)}
            """, (len(CITIES),)).fetchone()
    return pd.DataFrame(report)


def examples(db):
    """Choose a deterministic example of each rule present in the data."""
    conditions = {
        "Imputasi saat hujan": "r.precipitation_probability IS NULL AND c.precipitation > 0",
        "Imputasi saat kering": "r.precipitation_probability IS NULL AND c.precipitation = 0",
        "Koreksi hujan lebat": "r.precipitation <= 10 AND c.precipitation > 10",
        "Koreksi titik embun": "r.dew_point_2m > r.temperature_2m",
        "Nilai tetap": """r.precipitation_probability IS NOT NULL
                         AND r.precipitation = c.precipitation AND r.dew_point_2m = c.dew_point_2m""",
    }
    selects = [f"""
        (SELECT ? AS kasus, r.city, r.time, r.weather_code AS wmo,
                r.precipitation_probability AS peluang_asli, c.precipitation_probability AS peluang,
                r.precipitation AS mm_asli, r.rain, r.showers, c.precipitation AS mm,
                r.temperature_2m AS suhu, r.dew_point_2m AS embun_asli, c.dew_point_2m AS embun
         FROM {db.name('elt.weather_raw')} r JOIN {db.name('elt.weather_hourly')} c
           ON c.city=r.city AND c.time=r.time::timestamp
         WHERE {condition} ORDER BY r.city, r.time LIMIT 1)
    """ for condition in conditions.values()]
    with db.transaction():
        return db.frame(" UNION ALL ".join(selects), tuple(conditions))
