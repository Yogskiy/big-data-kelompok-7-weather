"""The CSV contract uses local WIB hours formatted as YYYY-MM-DDTHH:MM."""

from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT / "data/raw/weather_jabar_historical.csv"
FIRST = date(2024, 1, 1)
LAST = date(2025, 12, 31)
TIMEZONE = "Asia/Jakarta"
ENDPOINT = "https://historical-forecast-api.open-meteo.com/v1/forecast"
CITIES = pd.read_csv(ROOT / "config/cities.csv")
CODES = pd.read_csv(ROOT / "config/weather_codes.csv")
MEDIANS = pd.read_csv(ROOT / "config/precipitation_medians.csv")
HOURLY = [
    "temperature_2m", "relative_humidity_2m", "dew_point_2m",
    "precipitation", "rain", "showers", "snowfall", "snow_depth",
    "precipitation_probability", "surface_pressure", "cloud_cover",
    "visibility", "vapour_pressure_deficit", "wind_speed_10m",
    "weather_code", "soil_temperature_18cm", "soil_temperature_6cm",
    "soil_temperature_0cm",
]
LOCATION = ["latitude", "longitude", "elevation_m"]
RAW = ["city", "time", *HOURLY, *LOCATION]
OPTIONAL = {"precipitation", "snowfall", "snow_depth", "precipitation_probability"}
META = ["city", "status_administratif", "region"]
CLEAN = [
    *META, *LOCATION, "time", "temperature_2m", "relative_humidity_2m",
    "dew_point_2m", "precipitation", "rain", "showers",
    "precipitation_probability", "surface_pressure", "cloud_cover",
    "visibility", "vapour_pressure_deficit", "wind_speed_10m", "weather_code",
    "weather_label", "soil_temperature_18cm", "soil_temperature_6cm",
    "soil_temperature_0cm", "rain_intensity_category", "vpd_stress_category",
]
SUMMARY = [
    *META, "elevation_m", "total_observasi", "suhu_rata2_c",
    "total_curah_hujan_mm", "hujan_maks_per_jam_mm", "jam_hujan_lebat",
    "vpd_rata2_kpa",
]
LANES = {"etl": ("etl.weather_hourly", "etl.city_summary"),
         "elt": ("elt.weather_hourly", "elt.city_summary")}
