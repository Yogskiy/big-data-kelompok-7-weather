-- Dedicated analysis objects. No changes to the operational tables in public.
CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS meta;
CREATE SCHEMA IF NOT EXISTS mart;

CREATE TABLE IF NOT EXISTS meta.load_log (
    run_id text NOT NULL, table_name text NOT NULL, source_file text NOT NULL,
    source text NOT NULL, format text NOT NULL, sha256 text NOT NULL, site_code text,
    source_rows bigint, source_cols integer, stored_rows bigint, size_bytes bigint NOT NULL,
    size_mb numeric GENERATED ALWAYS AS (size_bytes / 1000000.0) STORED,
    column_types jsonb NOT NULL, loaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    duration_s double precision NOT NULL, status text NOT NULL, message text,
    PRIMARY KEY (run_id, source_file)
);

CREATE TABLE IF NOT EXISTS meta.transform_log (
    run_id text NOT NULL, script text NOT NULL, executed_at timestamptz NOT NULL,
    duration_s double precision NOT NULL, rows_out bigint,
    status text NOT NULL, message text, PRIMARY KEY (run_id, script)
);

CREATE TABLE IF NOT EXISTS meta.weather_quality (
    run_id text NOT NULL, rule text NOT NULL, before_violations bigint NOT NULL,
    after_violations bigint NOT NULL, PRIMARY KEY (run_id, rule)
);

-- Files with the same content are stored once. Every run has its own load receipts.
CREATE TABLE IF NOT EXISTS raw.weather_history (
    _row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    _snapshot text NOT NULL DEFAULT current_setting('weather.snapshot'),
    _source_file text NOT NULL DEFAULT current_setting('weather.source_file'),
    _loaded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    city text, time text, temperature_2m text, relative_humidity_2m text,
    dew_point_2m text, precipitation text, rain text, showers text, snowfall text,
    snow_depth text, precipitation_probability text, surface_pressure text, cloud_cover text,
    visibility text, vapour_pressure_deficit text, wind_speed_10m text, weather_code text,
    soil_temperature_18cm text, soil_temperature_6cm text, soil_temperature_0cm text,
    latitude text, longitude text, elevation_m text
);
CREATE INDEX IF NOT EXISTS weather_history_snapshot ON raw.weather_history (_snapshot);

CREATE TABLE IF NOT EXISTS raw.weather_json (
    _snapshot text PRIMARY KEY DEFAULT current_setting('weather.snapshot'),
    _source_file text NOT NULL DEFAULT current_setting('weather.source_file'),
    _loaded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    payload json NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.weather_sites (
    _snapshot text NOT NULL DEFAULT current_setting('weather.snapshot'),
    _source_file text NOT NULL DEFAULT current_setting('weather.source_file'),
    _loaded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    city text, latitude text, longitude text, status_administratif text, region text
);
CREATE TABLE IF NOT EXISTS raw.weather_codes (
    _snapshot text NOT NULL DEFAULT current_setting('weather.snapshot'),
    _source_file text NOT NULL DEFAULT current_setting('weather.source_file'),
    _loaded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    weather_code text, weather_label text
);
CREATE TABLE IF NOT EXISTS raw.weather_medians (
    _snapshot text NOT NULL DEFAULT current_setting('weather.snapshot'),
    _source_file text NOT NULL DEFAULT current_setting('weather.source_file'),
    _loaded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    weather_code text, is_raining text, median_probability text
);
