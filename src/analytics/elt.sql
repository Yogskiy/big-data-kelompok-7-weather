-- The SQL lane reads only the operational ELT output and the location reference.
CREATE OR REPLACE VIEW mart.elt_weather_features WITH (security_invoker=true) AS
WITH cleaned AS NOT MATERIALIZED (
    SELECT {clean_columns} FROM public.cuaca_jabar_elt_clean
), sites AS (
    SELECT city, kode_wilayah FROM dw.dim_location
), fences AS (
    {fences_sql}
)
{candidate_sql};
