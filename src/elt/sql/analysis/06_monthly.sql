-- Pair exact adjacent hours before grouping. Keep the last hour of each month as an origin.
CREATE OR REPLACE VIEW mart.elt_weather_monthly AS
WITH series AS (
    SELECT city, kode_wilayah, time AT TIME ZONE 'Asia/Jakarta' AS local_hour, precipitation,
           CASE WHEN lead(time) OVER w = time + interval '1 hour'
                THEN lead(precipitation) OVER w END AS next_mm
    FROM mart.elt_weather_features WINDOW w AS (PARTITION BY city ORDER BY time)
)
SELECT city, kode_wilayah, date_trunc('month', local_hour)::date AS month_wib,
       count(*) AS city_hours, count(*) FILTER (WHERE precipitation >= 0.1) AS wet_hours,
       count(*) FILTER (WHERE precipitation > 10) AS heavy_hours,
       round(100 * avg((precipitation >= 0.1)::int), 2) AS wet_pct,
       round(100 * avg((precipitation > 10)::int), 2) AS heavy_pct,
       max(precipitation) AS peak_mm,
       round(100 * avg((next_mm >= 0.1)::int) FILTER (WHERE precipitation >= 0.1), 2) AS persistence_pct,
       count(*) FILTER (WHERE precipitation >= 0.1 AND next_mm IS NOT NULL) AS wet_pairs,
       count(*) FILTER (WHERE precipitation >= 0.1 AND next_mm >= 0.1) AS continuing_pairs
FROM series GROUP BY city, kode_wilayah, month_wib;
