SELECT c.*, s.kode_wilayah,
       (c.precipitation >= 0.1 AND c.precipitation NOT BETWEEN f.lower AND f.upper) AS is_rain_outlier,
       c.relative_humidity_2m / 100.0::float8 AS relative_humidity_2m_norm,
       c.cloud_cover / 100.0::float8 AS cloud_cover_norm,
       CASE WHEN c.precipitation = 0 THEN 0 WHEN c.precipitation <= 5 THEN 1
            WHEN c.precipitation <= 10 THEN 2 WHEN c.precipitation <= 20 THEN 3 ELSE 4 END AS rain_intensity_code,
       extract(hour FROM c.time AT TIME ZONE 'Asia/Jakarta')::integer AS hour_wib,
       extract(month FROM c.time AT TIME ZONE 'Asia/Jakarta')::integer AS month_wib,
       CASE WHEN lag(c.time, 2) OVER w = c.time - interval '2 hours'
            THEN round(sum(c.precipitation::numeric) OVER (w ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2)::float8
       END AS rain_mm_last_3h,
       CASE WHEN lag(c.time, 3) OVER w = c.time - interval '3 hours'
            THEN round(c.surface_pressure::numeric - lag(c.surface_pressure::numeric, 3) OVER w, 2)::float8
       END AS pressure_change_3h,
       round(c.temperature_2m::numeric - c.dew_point_2m::numeric, 2)::float8 AS dew_point_gap_c
FROM cleaned c JOIN sites s USING (city) CROSS JOIN fences f
WINDOW w AS (PARTITION BY c.city ORDER BY c.time)
