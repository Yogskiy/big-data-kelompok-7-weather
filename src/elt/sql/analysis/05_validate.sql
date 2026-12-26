-- Test both the parsed source and the candidate mart using the same six rules.
CREATE TEMP TABLE city_distribution ON COMMIT DROP AS
WITH expected AS (
    SELECT city, avg(temperature_2m) AS temp, avg(mm) AS mean_mm,
           100.0 * avg((mm >= 0.1)::int) AS wet_pct, 100.0 * avg((mm > 10)::int) AS heavy_pct
    FROM (SELECT city, temperature_2m, round((rain + showers)::numeric, 2) AS mm FROM selected_hours) h
    GROUP BY city
), actual AS (
    SELECT stage, city, avg(temperature_2m) AS temp, avg(precipitation) AS mean_mm,
           100.0 * avg((precipitation >= 0.1)::int) AS wet_pct,
           100.0 * avg((precipitation > 10)::int) AS heavy_pct
    FROM (
        SELECT 'before' AS stage, city, temperature_2m, precipitation FROM observations
        UNION ALL SELECT 'after', city, temperature_2m, precipitation FROM mart.elt_weather_features
    ) h GROUP BY stage, city
)
SELECT a.*, e.temp AS expected_temp, e.mean_mm AS expected_mean_mm,
       e.wet_pct AS expected_wet_pct, e.heavy_pct AS expected_heavy_pct,
       CASE WHEN abs(a.temp-e.temp) <= 0.01 AND abs(a.mean_mm-e.mean_mm) <= 0.0050000001
                 AND abs(a.wet_pct-e.wet_pct) <= 1e-9 AND abs(a.heavy_pct-e.heavy_pct) <= 1e-9
            THEN 'PASS' ELSE 'FAIL' END AS status
FROM actual a LEFT JOIN expected e USING (city);

CREATE TEMP TABLE checks ON COMMIT DROP AS
WITH types AS (
    SELECT stage, count(*) FILTER (WHERE a.atttypid IS DISTINCT FROM t.kind::regtype) AS violations
    FROM (VALUES {expected_types}) t(stage, column_name, kind)
    LEFT JOIN pg_attribute a ON a.attname = t.column_name
        AND a.attrelid = CASE WHEN stage = 'before' THEN 'observations'::regclass
                              ELSE 'mart.elt_weather_features'::regclass END AND NOT a.attisdropped
    GROUP BY stage
), before_stats AS (
    SELECT count(*) - count(DISTINCT (b.city, b.time::timestamptz)) AS duplicates,
           sum(num_nulls({raw_required})) AS missing,
           count(*) FILTER (WHERE {before_range}) AS outside,
           count(*) FILTER (WHERE s.city IS NULL OR w.weather_code IS NULL) AS orphans
    FROM observations b LEFT JOIN sites s USING (city) LEFT JOIN codes w USING (weather_code)
), after_stats AS (
    SELECT count(*) - count(DISTINCT (b.city, b.time)) AS duplicates,
           sum(num_nulls({final_required})
               + ((b.rain_mm_last_3h IS NOT NULL) <> coalesce(lag2 = b.time - interval '2 hours', false))::int
               + ((b.pressure_change_3h IS NOT NULL) <> coalesce(lag3 = b.time - interval '3 hours', false))::int
           ) AS missing,
           count(*) FILTER (WHERE {after_range}
               OR b.relative_humidity_2m_norm NOT BETWEEN 0 AND 1 OR b.cloud_cover_norm NOT BETWEEN 0 AND 1
               OR b.rain_intensity_code NOT BETWEEN 0 AND 4 OR b.hour_wib NOT BETWEEN 0 AND 23
               OR b.month_wib NOT BETWEEN 1 AND 12 OR b.dew_point_gap_c < 0 OR b.rain_mm_last_3h < 0) AS outside,
           count(*) FILTER (WHERE s.city IS NULL OR b.kode_wilayah IS DISTINCT FROM s.kode_wilayah
                               OR w.weather_code IS NULL OR b.weather_label IS DISTINCT FROM w.weather_label) AS orphans
    FROM (SELECT *, lag(time, 2) OVER w AS lag2, lag(time, 3) OVER w AS lag3
          FROM mart.elt_weather_features WINDOW w AS (PARTITION BY city ORDER BY time)) b
    LEFT JOIN sites s USING (city) LEFT JOIN codes w USING (weather_code)
)
SELECT v.rule, v.before_violations::bigint, v.after_violations::bigint
FROM before_stats p CROSS JOIN after_stats q
CROSS JOIN LATERAL (VALUES
    ('uniqueness', p.duplicates, q.duplicates),
    ('null', p.missing, q.missing),
    ('range', p.outside, q.outside),
    ('datatype', (SELECT violations FROM types WHERE stage='before'),
                 (SELECT violations FROM types WHERE stage='after')),
    ('referential_integrity', p.orphans, q.orphans),
    ('distribution', (SELECT count(*) FROM city_distribution WHERE stage='before' AND status='FAIL'),
                     (SELECT count(*) FROM city_distribution WHERE stage='after' AND status='FAIL'))
) v(rule, before_violations, after_violations);
