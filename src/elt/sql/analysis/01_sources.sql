CREATE TEMP TABLE receipts ON COMMIT DROP AS
SELECT * FROM meta.load_log
WHERE run_id = current_setting('weather.run_id') AND status IN ('SUCCESS', 'REUSED');

CREATE TEMP TABLE sites ON COMMIT DROP AS
WITH districts AS (
    SELECT d.* FROM receipts l JOIN raw.weather_json r ON r._snapshot = l.sha256
    CROSS JOIN LATERAL json_to_recordset(r.payload->'data') AS d(code text, name text)
    WHERE l.source = 'wilayah'
)
SELECT s.city, s.status_administratif, s.region, d.code AS kode_wilayah
FROM raw.weather_sites s JOIN receipts l ON s._snapshot = l.sha256 AND l.source = 'cities'
LEFT JOIN districts d ON d.name = s.status_administratif || ' ' || s.city;
ALTER TABLE sites ADD PRIMARY KEY (city), ADD UNIQUE (kode_wilayah);

CREATE TEMP TABLE codes ON COMMIT DROP AS
SELECT weather_code::integer, weather_label FROM raw.weather_codes c JOIN receipts l
ON c._snapshot = l.sha256 AND l.source = 'codes';
ALTER TABLE codes ADD PRIMARY KEY (weather_code);

CREATE TEMP TABLE medians ON COMMIT DROP AS
SELECT weather_code::integer, is_raining::integer, median_probability::float8
FROM raw.weather_medians m JOIN receipts l ON m._snapshot = l.sha256 AND l.source = 'medians';
ALTER TABLE medians ADD PRIMARY KEY (weather_code, is_raining);

-- Expand each hourly array only after storing the complete HTTP response.
CREATE TEMP TABLE api_files ON COMMIT DROP AS
SELECT l.site_code, l.source_file, l.loaded_at AS _loaded_at, l.source_rows, r.payload::jsonb AS body
FROM receipts l JOIN raw.weather_json r ON r._snapshot = l.sha256
WHERE l.source = 'openmeteo';
DO $$
BEGIN
    IF EXISTS (SELECT FROM api_files WHERE (body->>'utc_offset_seconds')::integer IS DISTINCT FROM 25200)
       THEN RAISE EXCEPTION 'Unexpected API timezone'; END IF;
    IF EXISTS (SELECT FROM api_files a LEFT JOIN sites s ON a.site_code = s.kode_wilayah WHERE s.city IS NULL)
       THEN RAISE EXCEPTION 'Unknown API location'; END IF;
    IF EXISTS (SELECT FROM api_files WHERE {array_lengths})
       THEN RAISE EXCEPTION 'Incomplete API hourly arrays'; END IF;
END $$;

CREATE TEMP TABLE observations ON COMMIT DROP AS
WITH combined AS (
    SELECT {csv_fields}, r._loaded_at, r._row_id, r._source_file
    FROM raw.weather_history r JOIN receipts l ON l.sha256 = r._snapshot AND l.source = 'history'
    UNION ALL
    SELECT s.city, {api_fields}, a.body->>'latitude', a.body->>'longitude', a.body->>'elevation',
           a._loaded_at, h.source_order, a.source_file
    FROM api_files a
    JOIN sites s ON s.kode_wilayah = a.site_code
    CROSS JOIN LATERAL ROWS FROM ({hourly_arrays}) WITH ORDINALITY AS h({api_columns}, source_order)
)
SELECT {typed_fields}, _loaded_at, _row_id, _source_file, false AS is_synthetic
FROM combined;

-- Optional duplicate experiment. Preserve all raw snapshots and tag only temporary copies.
INSERT INTO observations
SELECT {raw_fields}, _loaded_at, _row_id, _source_file, true
FROM (SELECT *, row_number() OVER (ORDER BY city, time, _row_id) AS n
      FROM observations WHERE current_setting('weather.demo') = 'on') numbered
WHERE mod(n, 100) = 0;
