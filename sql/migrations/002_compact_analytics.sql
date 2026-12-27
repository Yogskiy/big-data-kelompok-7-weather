-- Dedicated compact deployment. Executed only by python -m src.analytics --publish.
-- Schema and view permissions stay separate from the operational tables.
CREATE SCHEMA IF NOT EXISTS dw;
CREATE SCHEMA IF NOT EXISTS mart;
CREATE SCHEMA IF NOT EXISTS meta;

CREATE TABLE IF NOT EXISTS dw.dim_date (
    date_wib date PRIMARY KEY, year_wib integer NOT NULL,
    month_wib smallint NOT NULL CHECK (month_wib BETWEEN 1 AND 12),
    iso_weekday smallint NOT NULL CHECK (iso_weekday BETWEEN 1 AND 7), is_weekend boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS dw.dim_hour (
    hour_wib smallint PRIMARY KEY CHECK (hour_wib BETWEEN 0 AND 23), hour_block text NOT NULL
);
CREATE TABLE IF NOT EXISTS dw.dim_location (
    kode_wilayah text PRIMARY KEY, city text UNIQUE NOT NULL,
    status_administratif text NOT NULL, region text NOT NULL
);
CREATE TABLE IF NOT EXISTS dw.dim_weather (weather_code smallint PRIMARY KEY, weather_label text NOT NULL);
CREATE TABLE IF NOT EXISTS dw.dim_rain (
    rain_intensity_code smallint PRIMARY KEY CHECK (rain_intensity_code BETWEEN 0 AND 4),
    rain_intensity_category text UNIQUE NOT NULL
);

-- Five foreign keys and only the additional Python-derived values.
CREATE TABLE IF NOT EXISTS dw.fact_hourly_features (
    kode_wilayah text REFERENCES dw.dim_location NOT NULL,
    date_wib date REFERENCES dw.dim_date NOT NULL,
    hour_wib smallint REFERENCES dw.dim_hour NOT NULL,
    weather_code smallint REFERENCES dw.dim_weather NOT NULL,
    rain_intensity_code smallint REFERENCES dw.dim_rain NOT NULL,
    is_rain_outlier boolean NOT NULL,
    relative_humidity_2m_norm double precision NOT NULL CHECK (relative_humidity_2m_norm BETWEEN 0 AND 1),
    cloud_cover_norm double precision NOT NULL CHECK (cloud_cover_norm BETWEEN 0 AND 1),
    rain_mm_last_3h double precision CHECK (rain_mm_last_3h >= 0),
    pressure_change_3h double precision,
    dew_point_gap_c double precision NOT NULL CHECK (dew_point_gap_c >= 0),
    PRIMARY KEY (kode_wilayah, date_wib, hour_wib)
);

CREATE TABLE IF NOT EXISTS meta.etl_load_log (
    load_id uuid NOT NULL, transform_run_id text NOT NULL, through_wib date NOT NULL,
    table_name text NOT NULL, transform_rows bigint NOT NULL, rows_after bigint,
    rows_changed bigint NOT NULL, started_at timestamptz NOT NULL,
    duration_s double precision NOT NULL, status text NOT NULL, error_type text,
    PRIMARY KEY (load_id, table_name)
);
CREATE TABLE IF NOT EXISTS meta.analytical_publications (
    load_id uuid PRIMARY KEY, completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    through_wib date NOT NULL, city_hours bigint NOT NULL, monthly_rows integer NOT NULL,
    changed_features bigint NOT NULL, revision text NOT NULL, layout_version integer NOT NULL CHECK (layout_version=1)
);

CREATE OR REPLACE VIEW dw.weather_hourly WITH (security_invoker=true) AS
SELECT c.city, c.status_administratif, c.region, c.latitude, c.longitude, c.elevation_m,
       c.time::timestamp AT TIME ZONE 'Asia/Jakarta' AS time, c.temperature_2m,
       c.relative_humidity_2m, c.dew_point_2m, c.precipitation, c.rain, c.showers,
       c.precipitation_probability, c.surface_pressure, c.cloud_cover, c.visibility,
       c.vapour_pressure_deficit, c.wind_speed_10m, c.weather_code, c.weather_label,
       c.soil_temperature_18cm, c.soil_temperature_6cm, c.soil_temperature_0cm,
       c.rain_intensity_category, c.vpd_stress_category,
       f.kode_wilayah, f.is_rain_outlier, f.relative_humidity_2m_norm, f.cloud_cover_norm,
       f.rain_intensity_code, f.hour_wib::integer, d.month_wib::integer,
       f.rain_mm_last_3h, f.pressure_change_3h, f.dew_point_gap_c
FROM public.cuaca_jabar_etl_clean c
JOIN dw.dim_location l ON l.city = c.city
JOIN dw.fact_hourly_features f ON f.kode_wilayah = l.kode_wilayah
     AND f.date_wib = c.time::date AND f.hour_wib = extract(hour FROM c.time::timestamp)::smallint
     AND f.weather_code = c.weather_code
JOIN dw.dim_date d USING (date_wib);

CREATE OR REPLACE VIEW dw.fact_weather_hourly WITH (security_invoker=true) AS
SELECT kode_wilayah, (time AT TIME ZONE 'Asia/Jakarta')::date AS date_wib, hour_wib,
       weather_code, rain_intensity_code, latitude, longitude, elevation_m, temperature_2m,
       relative_humidity_2m, dew_point_2m, precipitation, rain, showers, precipitation_probability,
       surface_pressure, cloud_cover, visibility, vapour_pressure_deficit, wind_speed_10m,
       soil_temperature_18cm, soil_temperature_6cm, soil_temperature_0cm, vpd_stress_category,
       is_rain_outlier, relative_humidity_2m_norm, cloud_cover_norm, rain_mm_last_3h,
       pressure_change_3h, dew_point_gap_c
FROM dw.weather_hourly;
