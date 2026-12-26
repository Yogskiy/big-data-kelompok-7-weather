-- 01. Cocokkan hasil Transform dan Load terakhir yang berhasil dengan setiap tabel.
WITH latest AS (
    SELECT load_id FROM meta.etl_load_log
    WHERE status = 'SUCCESS' AND table_name = 'fact_weather_hourly'
    ORDER BY started_at DESC LIMIT 1
), actual(table_name, actual_rows) AS (
    SELECT 'dim_date', count(*) FROM dw.dim_date
    UNION ALL SELECT 'dim_hour', count(*) FROM dw.dim_hour
    UNION ALL SELECT 'dim_location', count(*) FROM dw.dim_location
    UNION ALL SELECT 'dim_weather', count(*) FROM dw.dim_weather
    UNION ALL SELECT 'dim_rain', count(*) FROM dw.dim_rain
    UNION ALL SELECT 'fact_weather_hourly', count(*) FROM dw.fact_weather_hourly
)
SELECT a.table_name, l.transform_rows, l.rows_after, a.actual_rows,
       coalesce(l.transform_rows = a.actual_rows AND l.rows_after = a.actual_rows, false) AS matches
FROM actual a LEFT JOIN meta.etl_load_log l
ON a.table_name = l.table_name AND l.load_id = (SELECT load_id FROM latest) AND l.status = 'SUCCESS'
ORDER BY a.table_name;

-- 02. Cari kunci fakta yang tidak memiliki pasangan pada setiap dimensi.
SELECT 'dim_date' AS dimension, count(*) AS orphans
FROM dw.fact_weather_hourly f LEFT JOIN dw.dim_date d ON d.date_wib = f.date_wib
WHERE d.date_wib IS NULL
UNION ALL SELECT 'dim_hour', count(*)
FROM dw.fact_weather_hourly f LEFT JOIN dw.dim_hour h ON h.hour_wib = f.hour_wib
WHERE h.hour_wib IS NULL
UNION ALL SELECT 'dim_location', count(*)
FROM dw.fact_weather_hourly f LEFT JOIN dw.dim_location l ON l.kode_wilayah = f.kode_wilayah
WHERE l.kode_wilayah IS NULL
UNION ALL SELECT 'dim_weather', count(*)
FROM dw.fact_weather_hourly f LEFT JOIN dw.dim_weather w ON w.weather_code = f.weather_code
WHERE w.weather_code IS NULL
UNION ALL SELECT 'dim_rain', count(*)
FROM dw.fact_weather_hourly f LEFT JOIN dw.dim_rain r ON r.rain_intensity_code = f.rain_intensity_code
WHERE r.rain_intensity_code IS NULL
ORDER BY dimension;

-- 03. Hitung empat KPI bulanan. Pasangkan jam sebelum mengelompokkan bulan awal.
WITH series AS (
    SELECT date_wib, precipitation, date_wib + make_time(hour_wib, 0, 0) AS local_hour,
           lead(date_wib + make_time(hour_wib, 0, 0)) OVER w AS next_hour,
           lead(precipitation) OVER w AS next_mm
    FROM dw.fact_weather_hourly
    WINDOW w AS (PARTITION BY kode_wilayah ORDER BY date_wib, hour_wib)
), monthly AS (
    SELECT date_trunc('month', date_wib::timestamp)::date AS month_start,
           count(*) AS city_hours, count(*) FILTER (WHERE precipitation >= 0.1) AS wet_hours,
           count(*) FILTER (WHERE precipitation > 10) AS heavy_hours, max(precipitation) AS peak_mm,
           count(*) FILTER (WHERE precipitation >= 0.1 AND next_hour = local_hour + interval '1 hour') AS wet_pairs,
           count(*) FILTER (WHERE precipitation >= 0.1 AND next_hour = local_hour + interval '1 hour'
                            AND next_mm >= 0.1) AS continuing_pairs
    FROM series GROUP BY 1
)
SELECT *, round(100.0 * wet_hours / city_hours, 2) AS wet_pct,
       round(100.0 * heavy_hours / city_hours, 2) AS heavy_pct,
       round(100.0 * continuing_pairs / nullif(wet_pairs, 0), 2) AS persistence_pct
FROM monthly ORDER BY month_start;

-- 04. Tiga kejadian tertinggi per wilayah, dengan tanggal dan jam WIB.
WITH peaks AS (
    SELECT l.region, l.city, f.date_wib, f.hour_wib, f.precipitation AS peak_mm,
           row_number() OVER (PARTITION BY l.region ORDER BY f.precipitation DESC,
                               f.date_wib, f.hour_wib, f.kode_wilayah) AS position
    FROM dw.fact_weather_hourly f JOIN dw.dim_location l USING (kode_wilayah)
)
SELECT * FROM peaks WHERE position <= 3 ORDER BY region, position;

-- 05. Perubahan frekuensi hujan lebat dalam poin persentase untuk bulan lengkap.
WITH monthly AS (
    SELECT date_trunc('month', date_wib::timestamp)::date AS month_start,
           100 * avg((precipitation > 10)::integer) AS heavy_pct
    FROM dw.fact_weather_hourly
    GROUP BY 1
    HAVING max(date_wib) = (date_trunc('month', max(date_wib)::timestamp) + interval '1 month - 1 day')::date
), comparison AS (
    SELECT *, lag(heavy_pct) OVER (ORDER BY month_start) AS previous_pct FROM monthly
)
SELECT month_start, round(heavy_pct, 3) AS heavy_pct, round(previous_pct, 3) AS previous_pct,
       round(heavy_pct - previous_pct, 3) AS change_pp
FROM comparison ORDER BY month_start;

-- 06. Peringkat jam dengan frekuensi hujan terendah di setiap lokasi. Pertahankan seri.
WITH hourly AS (
    SELECT kode_wilayah, hour_wib, count(*) AS observations, 100 * avg((precipitation >= 0.1)::int) AS wet_pct
    FROM dw.fact_weather_hourly GROUP BY kode_wilayah, hour_wib
), ranked AS (
    SELECT *, rank() OVER (PARTITION BY kode_wilayah ORDER BY wet_pct) AS position FROM hourly
)
SELECT l.city, r.hour_wib, r.observations, round(r.wet_pct, 2) AS wet_pct, r.position
FROM ranked r JOIN dw.dim_location l USING (kode_wilayah)
WHERE r.position <= 3 ORDER BY l.city, r.position, r.hour_wib;

-- 07. Rata-rata bergerak frekuensi hujan selama tujuh tanggal WIB berturut-turut.
WITH daily AS (
    SELECT date_wib, 100 * avg((precipitation >= 0.1)::int) AS wet_pct
    FROM dw.fact_weather_hourly GROUP BY date_wib
)
SELECT date_wib, round(wet_pct, 2) AS wet_pct,
       CASE WHEN count(*) OVER w = 7 THEN round(avg(wet_pct) OVER w, 2) END AS wet_pct_7d
FROM daily WINDOW w AS (ORDER BY date_wib RANGE BETWEEN interval '6 days' PRECEDING AND CURRENT ROW)
ORDER BY date_wib;

-- 08. Bandingkan frekuensi hujan menurut wilayah, blok waktu WIB dan akhir pekan.
SELECT l.region, h.hour_block, d.is_weekend, count(*) AS city_hours,
       round(100 * avg((f.precipitation >= 0.1)::int), 2) AS wet_pct,
       round(100 * avg((f.precipitation > 10)::int), 2) AS heavy_pct, max(f.precipitation) AS peak_mm
FROM dw.fact_weather_hourly f
JOIN dw.dim_location l USING (kode_wilayah)
JOIN dw.dim_hour h USING (hour_wib)
JOIN dw.dim_date d USING (date_wib)
GROUP BY l.region, h.hour_block, d.is_weekend
ORDER BY l.region, h.hour_block, d.is_weekend;
