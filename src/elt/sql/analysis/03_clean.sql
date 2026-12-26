-- Use the same SQL expressions as the operational ELT, over this run's raw inputs only.
CREATE TEMP TABLE cleaned ON COMMIT DROP AS
{hourly_sql};
