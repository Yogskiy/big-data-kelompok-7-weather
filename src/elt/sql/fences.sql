WITH q AS (
    SELECT count(*) AS wet_hours,
           percentile_cont(0.25) WITHIN GROUP (ORDER BY precipitation) AS q1,
           percentile_cont(0.75) WITHIN GROUP (ORDER BY precipitation) AS q3
    FROM cleaned WHERE time >= '2024-01-01 00:00+07' AND time < '2025-01-01 00:00+07' AND precipitation >= 0.1
)
SELECT *, round((q1 - 1.5*(q3-q1))::numeric, 8)::float8 AS lower,
          round((q3 + 1.5*(q3-q1))::numeric, 8)::float8 AS upper FROM q
