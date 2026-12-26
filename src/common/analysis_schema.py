"""Shared analytical column contract. Each pipeline computes its own values."""

KEY = ["city", "time"]
WINDOWS = {"rain_mm_last_3h": 2, "pressure_change_3h": 3}
EXTRA = ["kode_wilayah", "is_rain_outlier", "relative_humidity_2m_norm", "cloud_cover_norm",
         "rain_intensity_code", "hour_wib", "month_wib", *WINDOWS, "dew_point_gap_c"]
TEXT = {"city", "region", "status_administratif", "weather_label", "rain_intensity_category",
        "vpd_stress_category", "kode_wilayah"}
INTEGERS = {"weather_code", "cloud_cover", "relative_humidity_2m", "hour_wib", "month_wib",
            "rain_intensity_code"}
