-- Run once on the audited seven-table Supabase project, never on a fresh database.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '45s';
SELECT pg_advisory_xact_lock(20260101, 11);
SELECT pg_advisory_xact_lock(20240101, 12);

CREATE SCHEMA weather_archive;
ALTER TABLE public.cuaca_jabar_city_summary SET SCHEMA weather_archive;
ALTER TABLE public.cuaca_jabar_hourly RENAME TO cuaca_jabar_etl_clean;
ALTER TABLE public.cuaca_jabar_etl_clean ADD PRIMARY KEY (city, time);
ALTER TABLE public.ref_metadata_kota_jabar ADD PRIMARY KEY (city);
ALTER TABLE public.ref_wmo_weather_codes ADD PRIMARY KEY (weather_code);

CREATE TABLE public.ref_precipitation_medians (
    weather_code bigint NOT NULL,
    is_raining integer NOT NULL CHECK (is_raining IN (0, 1)),
    median_probability double precision NOT NULL CHECK (median_probability BETWEEN 0 AND 100),
    PRIMARY KEY (weather_code, is_raining)
);
ALTER TABLE public.ref_precipitation_medians ENABLE ROW LEVEL SECURITY;
INSERT INTO public.ref_precipitation_medians VALUES
    (0,0,0.0),(0,1,20.5),(1,0,4.0),(1,1,33.0),(2,0,5.0),(2,1,41.0),(3,0,14.0),
    (3,1,50.0),(45,0,12.0),(51,1,70.0),(53,1,85.0),(55,1,88.0),(61,1,89.0),
    (63,1,90.0),(65,1,89.0),(80,1,93.0),(81,1,95.0),(82,1,94.0),(95,1,89.0);

ALTER TABLE public.cuaca_jabar_gold_city_summary SET SCHEMA weather_archive;
ALTER TABLE public.cuaca_jabar_bronze_raw RENAME TO cuaca_jabar_elt_raw;
ALTER TABLE public.cuaca_jabar_silver_clean RENAME TO cuaca_jabar_elt_clean;
ALTER TABLE public.cuaca_jabar_elt_raw ADD CONSTRAINT cuaca_jabar_elt_raw_pkey
    PRIMARY KEY USING INDEX ux_cuaca_jabar_bronze_raw_incremental;
ALTER TABLE public.cuaca_jabar_elt_clean ADD CONSTRAINT cuaca_jabar_elt_clean_pkey
    PRIMARY KEY USING INDEX ux_cuaca_jabar_silver_clean_incremental;
ALTER INDEX IF EXISTS public.idx_bronze_city_time RENAME TO idx_elt_raw_city_time;
ALTER INDEX IF EXISTS public.idx_silver_city_time RENAME TO idx_elt_clean_city_time;
ALTER INDEX IF EXISTS public.idx_silver_region_time RENAME TO idx_elt_clean_region_time;

CREATE VIEW public.cuaca_jabar_elt_city_summary WITH (security_invoker=true) AS
-- Aggregate the complete hourly data. Keep the earliest location metadata for each city.
WITH totals AS (
    SELECT city, MIN(time) AS first_hour, COUNT(*) AS n,
           SUM(ROUND(CAST(temperature_2m * 100 AS NUMERIC))) AS temperature_sum,
           SUM(ROUND(CAST(precipitation * 100 AS NUMERIC))) AS rain_sum,
           MAX(precipitation) AS peak,
           SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END) AS heavy_hours,
           SUM(ROUND(CAST(vapour_pressure_deficit * 100 AS NUMERIC))) AS vpd_sum
    FROM public.cuaca_jabar_elt_clean
    GROUP BY city
)
SELECT t.city, s.status_administratif, s.region, s.elevation_m, t.n AS total_observasi,
       ROUND(t.temperature_sum / t.n) / 100.0 AS suhu_rata2_c,
       t.rain_sum / 100.0 AS total_curah_hujan_mm, t.peak AS hujan_maks_per_jam_mm,
       t.heavy_hours AS jam_hujan_lebat,
       ROUND(t.vpd_sum / t.n) / 100.0 AS vpd_rata2_kpa
FROM totals t
JOIN public.cuaca_jabar_elt_clean s ON s.city = t.city AND s.time = t.first_hour
WHERE TRUE;

CREATE VIEW public.cuaca_jabar_etl_city_summary WITH (security_invoker=true) AS
-- Aggregate the complete hourly data. Keep the earliest location metadata for each city.
WITH totals AS (
    SELECT city, MIN(time) AS first_hour, COUNT(*) AS n,
           SUM(ROUND(CAST(temperature_2m * 100 AS NUMERIC))) AS temperature_sum,
           SUM(ROUND(CAST(precipitation * 100 AS NUMERIC))) AS rain_sum,
           MAX(precipitation) AS peak,
           SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END) AS heavy_hours,
           SUM(ROUND(CAST(vapour_pressure_deficit * 100 AS NUMERIC))) AS vpd_sum
    FROM public.cuaca_jabar_etl_clean
    GROUP BY city
)
SELECT t.city, s.status_administratif, s.region, s.elevation_m, t.n AS total_observasi,
       ROUND(t.temperature_sum / t.n) / 100.0 AS suhu_rata2_c,
       t.rain_sum / 100.0 AS total_curah_hujan_mm, t.peak AS hujan_maks_per_jam_mm,
       t.heavy_hours AS jam_hujan_lebat,
       ROUND(t.vpd_sum / t.n) / 100.0 AS vpd_rata2_kpa
FROM totals t
JOIN public.cuaca_jabar_etl_clean s ON s.city = t.city AND s.time = t.first_hour
WHERE TRUE;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.cuaca_jabar_elt_raw WHERE time < '2026') <> 210528
       OR (SELECT count(*) FROM public.cuaca_jabar_etl_clean) <> 210528
       OR (SELECT count(*) FROM public.cuaca_jabar_elt_clean) <>
          (SELECT count(*) FROM public.cuaca_jabar_elt_raw)
       OR (SELECT count(*) FROM public.ref_metadata_kota_jabar) <> 12
       OR (SELECT count(*) FROM public.ref_wmo_weather_codes) <> 28
       OR (SELECT count(*) FROM public.ref_precipitation_medians) <> 19 THEN
        RAISE EXCEPTION 'Unexpected weather data. Recheck the project before migration.';
    END IF;
END $$;
COMMIT;
