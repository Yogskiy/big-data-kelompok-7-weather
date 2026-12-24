-- Read-only example for PostgreSQL. WIB. One row per city and prediction time t.
-- All predictors use hours <= t. The only field from t+1 is the training label.
-- This is a retrospective example. Check actual publication times before live use.
WITH observations AS (
    SELECT city, time AS t, latitude, longitude, elevation_m,
           temperature_2m, relative_humidity_2m, dew_point_2m, surface_pressure,
           cloud_cover, visibility, vapour_pressure_deficit, wind_speed_10m,
           precipitation AS rain_mm
    FROM public.cuaca_jabar_elt_clean
), history AS (
    SELECT *,
           LAG(t, 3) OVER w AS t_minus_3,
           LAG(surface_pressure, 3) OVER w AS pressure_minus_3,
           SUM(rain_mm) OVER (w ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS last_3h,
           LAG(t, 2) OVER w AS t_minus_2
    FROM observations
    WINDOW w AS (PARTITION BY city ORDER BY t)
)
SELECT h.city, h.t AS prediction_time_wib, h.t + INTERVAL '1 hour' AS target_time_wib,
       h.latitude, h.longitude, h.elevation_m,
       EXTRACT(HOUR FROM h.t) AS hour_wib, EXTRACT(MONTH FROM h.t) AS month_wib,
       h.temperature_2m, h.relative_humidity_2m, h.dew_point_2m, h.surface_pressure,
       h.cloud_cover, h.visibility, h.vapour_pressure_deficit, h.wind_speed_10m,
       h.rain_mm AS rain_mm_t,
       CASE WHEN h.t_minus_2 = h.t - INTERVAL '2 hours'
            THEN ROUND(h.last_3h::numeric, 2) END AS rain_mm_last_3h,
       CASE WHEN h.t_minus_3 = h.t - INTERVAL '3 hours'
            THEN ROUND((h.surface_pressure - h.pressure_minus_3)::numeric, 2) END AS pressure_change_3h,
       (future.rain_mm >= 0.1)::integer AS rain_next_hour
FROM history h
JOIN observations future ON future.city = h.city AND future.t = h.t + INTERVAL '1 hour'
ORDER BY h.city, h.t;
