-- The ETL star and its load receipts live outside the operational schema.
CREATE SCHEMA IF NOT EXISTS dw;
CREATE SCHEMA IF NOT EXISTS meta;

CREATE TABLE IF NOT EXISTS dw.dim_date (
    date_wib date PRIMARY KEY,
    year_wib integer NOT NULL,
    month_wib smallint NOT NULL CHECK (month_wib BETWEEN 1 AND 12),
    iso_weekday smallint NOT NULL CHECK (iso_weekday BETWEEN 1 AND 7),
    is_weekend boolean NOT NULL,
    CHECK (year_wib = extract(year FROM date_wib) AND month_wib = extract(month FROM date_wib)
           AND iso_weekday = extract(isodow FROM date_wib) AND is_weekend = (iso_weekday >= 6))
);

CREATE TABLE IF NOT EXISTS dw.dim_hour (
    hour_wib smallint PRIMARY KEY CHECK (hour_wib BETWEEN 0 AND 23),
    hour_block text NOT NULL
);

CREATE TABLE IF NOT EXISTS dw.dim_location (
    kode_wilayah text PRIMARY KEY,
    city text NOT NULL UNIQUE,
    status_administratif text NOT NULL,
    region text NOT NULL
);

CREATE TABLE IF NOT EXISTS dw.dim_weather (
    weather_code smallint PRIMARY KEY,
    weather_label text NOT NULL
);

CREATE TABLE IF NOT EXISTS dw.dim_rain (
    rain_intensity_code smallint PRIMARY KEY CHECK (rain_intensity_code BETWEEN 0 AND 4),
    rain_intensity_category text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS dw.fact_weather_hourly (
    kode_wilayah text NOT NULL,
    date_wib date NOT NULL,
    hour_wib smallint NOT NULL,
    weather_code smallint NOT NULL,
    rain_intensity_code smallint NOT NULL,
    latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    elevation_m double precision NOT NULL,
    temperature_2m double precision NOT NULL,
    relative_humidity_2m smallint NOT NULL CHECK (relative_humidity_2m BETWEEN 0 AND 100),
    dew_point_2m double precision NOT NULL CHECK (dew_point_2m <= temperature_2m),
    precipitation double precision NOT NULL CHECK (precipitation >= 0),
    rain double precision NOT NULL CHECK (rain >= 0),
    showers double precision NOT NULL CHECK (showers >= 0),
    precipitation_probability double precision NOT NULL CHECK (precipitation_probability BETWEEN 0 AND 100),
    surface_pressure double precision NOT NULL,
    cloud_cover smallint NOT NULL CHECK (cloud_cover BETWEEN 0 AND 100),
    visibility double precision NOT NULL,
    vapour_pressure_deficit double precision NOT NULL,
    wind_speed_10m double precision NOT NULL,
    soil_temperature_18cm double precision NOT NULL,
    soil_temperature_6cm double precision NOT NULL,
    soil_temperature_0cm double precision NOT NULL,
    vpd_stress_category text NOT NULL,
    is_rain_outlier boolean NOT NULL,
    relative_humidity_2m_norm double precision NOT NULL CHECK (relative_humidity_2m_norm BETWEEN 0 AND 1),
    cloud_cover_norm double precision NOT NULL CHECK (cloud_cover_norm BETWEEN 0 AND 1),
    rain_mm_last_3h double precision CHECK (rain_mm_last_3h >= 0),
    pressure_change_3h double precision,
    dew_point_gap_c double precision NOT NULL CHECK (dew_point_gap_c >= 0),
    PRIMARY KEY (kode_wilayah, date_wib, hour_wib),
    FOREIGN KEY (kode_wilayah) REFERENCES dw.dim_location (kode_wilayah),
    FOREIGN KEY (date_wib) REFERENCES dw.dim_date (date_wib),
    FOREIGN KEY (hour_wib) REFERENCES dw.dim_hour (hour_wib),
    FOREIGN KEY (weather_code) REFERENCES dw.dim_weather (weather_code),
    FOREIGN KEY (rain_intensity_code) REFERENCES dw.dim_rain (rain_intensity_code)
);
CREATE INDEX IF NOT EXISTS fact_date ON dw.fact_weather_hourly (date_wib, hour_wib);
CREATE INDEX IF NOT EXISTS fact_hour ON dw.fact_weather_hourly (hour_wib);
CREATE INDEX IF NOT EXISTS fact_weather ON dw.fact_weather_hourly (weather_code);
CREATE INDEX IF NOT EXISTS fact_rain ON dw.fact_weather_hourly (rain_intensity_code);

-- Reconstruct the 36 ETL columns, including a timezone-aware observation timestamp.
CREATE OR REPLACE VIEW dw.weather_hourly AS
SELECT l.city, l.status_administratif, l.region, f.latitude, f.longitude, f.elevation_m,
       (f.date_wib + make_time(f.hour_wib, 0, 0)) AT TIME ZONE 'Asia/Jakarta' AS time,
       f.temperature_2m, f.relative_humidity_2m, f.dew_point_2m, f.precipitation, f.rain, f.showers,
       f.precipitation_probability, f.surface_pressure, f.cloud_cover, f.visibility,
       f.vapour_pressure_deficit, f.wind_speed_10m, f.weather_code, w.weather_label,
       f.soil_temperature_18cm, f.soil_temperature_6cm, f.soil_temperature_0cm,
       r.rain_intensity_category, f.vpd_stress_category, f.kode_wilayah, f.is_rain_outlier,
       f.relative_humidity_2m_norm, f.cloud_cover_norm, f.rain_intensity_code,
       f.hour_wib, d.month_wib, f.rain_mm_last_3h, f.pressure_change_3h, f.dew_point_gap_c
FROM dw.fact_weather_hourly f
JOIN dw.dim_location l USING (kode_wilayah)
JOIN dw.dim_date d USING (date_wib)
JOIN dw.dim_weather w USING (weather_code)
JOIN dw.dim_rain r USING (rain_intensity_code);

CREATE TABLE IF NOT EXISTS meta.etl_load_log (
    load_id uuid NOT NULL,
    transform_run_id text NOT NULL,
    through_wib date NOT NULL,
    table_name text NOT NULL,
    transform_rows bigint NOT NULL,
    rows_after bigint,
    rows_changed bigint NOT NULL,
    started_at timestamptz NOT NULL,
    duration_s double precision NOT NULL,
    status text NOT NULL CHECK (status IN ('SUCCESS','ROLLED_BACK','FAILED','SKIPPED')),
    error_type text,
    PRIMARY KEY (load_id, table_name)
);
