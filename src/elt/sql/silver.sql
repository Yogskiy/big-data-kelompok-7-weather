-- Derive group medians from every available Bronze hour, including prior batches.
WITH base AS (
    SELECT r.*, ROUND(CAST(r.rain + r.showers AS NUMERIC), 2) AS total_rain
    FROM {bronze} r
), ranked AS (
    SELECT weather_code, total_rain > 0 AS wet, precipitation_probability,
           ROW_NUMBER() OVER (
               PARTITION BY weather_code, total_rain > 0 ORDER BY precipitation_probability
           ) AS position_in_group,
           COUNT(*) OVER (PARTITION BY weather_code, total_rain > 0) AS n
    FROM base
    WHERE precipitation_probability IS NOT NULL
), medians AS (
    SELECT weather_code, wet, AVG(precipitation_probability) AS median_probability
    FROM ranked
    WHERE position_in_group IN ((n + 1) / 2, (n + 2) / 2)
    GROUP BY weather_code, wet
)
SELECT b.city, c.status_administratif, c.region, b.latitude, b.longitude, b.elevation_m,
       b.time, b.temperature_2m, b.relative_humidity_2m,
       CASE WHEN b.dew_point_2m > b.temperature_2m THEN b.temperature_2m
            ELSE b.dew_point_2m END AS dew_point_2m,
       b.total_rain, b.rain, b.showers,
       COALESCE(b.precipitation_probability, m.median_probability),
       b.surface_pressure, b.cloud_cover, b.visibility, b.vapour_pressure_deficit,
       b.wind_speed_10m, b.weather_code, w.weather_label,
       b.soil_temperature_18cm, b.soil_temperature_6cm, b.soil_temperature_0cm,
       CASE WHEN b.total_rain = 0 THEN 'Tidak Hujan (0 mm)'
            WHEN b.total_rain <= 5 THEN 'Hujan Ringan (0.1-5 mm)'
            WHEN b.total_rain <= 10 THEN 'Hujan Sedang (5.1-10 mm)'
            WHEN b.total_rain <= 20 THEN 'Hujan Lebat (10.1-20 mm)'
            ELSE 'Hujan Sangat Lebat (>20 mm)' END,
       CASE WHEN b.vapour_pressure_deficit < 0.4 THEN 'Rendah / Risiko Jamur (<0.4 kPa)'
            WHEN b.vapour_pressure_deficit <= 1.2 THEN 'Optimal Transpirasi (0.4-1.2 kPa)'
            WHEN b.vapour_pressure_deficit <= 2 THEN 'Stres Air Sedang (1.2-2.0 kPa)'
            ELSE 'Stres Air Tinggi (>2.0 kPa)' END
FROM base b
LEFT JOIN {cities} c ON c.city = b.city
LEFT JOIN {codes} w ON w.weather_code = b.weather_code
LEFT JOIN medians m ON m.weather_code = b.weather_code AND m.wet = (b.total_rain > 0)
LEFT JOIN {pending} p ON p.lane = 'elt' AND p.day = substr(b.time, 1, 10)
WHERE p.day IS NOT NULL OR b.precipitation_probability IS NULL
