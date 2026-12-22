-- Aggregate the complete hourly data. Keep the earliest location metadata for each city.
WITH totals AS (
    SELECT city, MIN(time) AS first_hour, COUNT(*) AS n,
           SUM(ROUND(CAST(temperature_2m * 100 AS NUMERIC))) AS temperature_sum,
           SUM(ROUND(CAST(precipitation * 100 AS NUMERIC))) AS rain_sum,
           MAX(precipitation) AS peak,
           SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END) AS heavy_hours,
           SUM(ROUND(CAST(vapour_pressure_deficit * 100 AS NUMERIC))) AS vpd_sum
    FROM {hourly}
    GROUP BY city
)
SELECT t.city, s.status_administratif, s.region, s.elevation_m, t.n,
       ROUND(t.temperature_sum / t.n) / 100.0,
       t.rain_sum / 100.0, t.peak, t.heavy_hours,
       ROUND(t.vpd_sum / t.n) / 100.0
FROM totals t
JOIN {hourly} s ON s.city = t.city AND s.time = t.first_hour
WHERE TRUE
