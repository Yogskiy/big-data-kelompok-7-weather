CREATE TEMP TABLE selected_hours ON COMMIT DROP AS
WITH ranked AS (
    SELECT *, row_number() OVER (
        PARTITION BY city, time::timestamptz
        ORDER BY is_synthetic, _loaded_at DESC, _row_id DESC, _source_file DESC
    ) AS priority
    FROM observations
    WHERE NULLIF(trim(city), '') IS NOT NULL AND NULLIF(trim(time), '') IS NOT NULL
)
SELECT * FROM ranked WHERE priority = 1;

-- A missing hour or an off-hour timestamp must not pass even if both lanes have the same gap.
DO $$
BEGIN
    IF (SELECT count(*) FROM sites) <> 12 OR EXISTS (
        SELECT FROM selected_hours WHERE is_synthetic OR time::timestamptz <> date_trunc('hour',time::timestamptz)
    ) OR EXISTS (
        SELECT s.city FROM sites s FULL JOIN selected_hours r USING (city)
        GROUP BY s.city
        HAVING s.city IS NULL OR min(r.time::timestamptz) <> '2024-01-01 00:00:00+07'
            OR max(r.time::timestamptz) <> current_setting('weather.through')::date + time '23:00'
            OR count(r.time) <> (current_setting('weather.through')::date - date '2024-01-01' + 1) * 24
    ) THEN RAISE EXCEPTION 'Invalid city or incomplete WIB calendar'; END IF;
END $$;
