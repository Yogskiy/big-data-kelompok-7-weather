CREATE TEMP TABLE fences ON COMMIT DROP AS
{fences_sql};

CREATE TEMP TABLE candidate ON COMMIT DROP AS
{candidate_sql};

-- The replacement is invisible to other sessions until all checks have passed.
CREATE TABLE IF NOT EXISTS mart.elt_weather_features (LIKE candidate, PRIMARY KEY (city, time));
DELETE FROM mart.elt_weather_features;
INSERT INTO mart.elt_weather_features SELECT * FROM candidate;
