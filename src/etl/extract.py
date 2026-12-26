"""Read CSV and API values locally. PostgreSQL supplies only ETL coverage."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from src.common.validation import validate_batch
from src.config import FIRST, LAST, RAW, TIMEZONE
from src.ingestion.geography import location_reference
from src.ingestion.incremental import batches, missing_days
from src.ingestion.openmeteo import session
from src.ingestion.raw import Extraction


def extract_etl_source1(run=None):
    """Return the original weather CSV, including all dates and missing values."""
    return (run or Extraction("ETL")).history()


def extract_etl_source2(run=None):
    """Return the full West Java JSON snapshot, including locations outside the study."""
    return (run or Extraction("ETL")).geography()


def read_sources(run):
    history = extract_etl_source1(run)
    geography = extract_etl_source2(run)
    return pd.read_csv(history, float_precision="round_trip"), location_reference(geography)


def extract(db):
    """SQLite keeps a separate queue for each lane."""
    return db.frame(f"""
        SELECT {', '.join('r.' + col for col in RAW)}
        FROM source_weather_raw r JOIN source_pending p ON p.day = substr(r.time, 1, 10)
        WHERE p.lane = 'etl' ORDER BY r.city, r.time
    """)


def extract_history(db):
    days = missing_days(db, FIRST, LAST, table="etl.weather_hourly")
    if not days:
        return None
    raw, locations = read_sources(Extraction("ETL"))
    if set(raw.city) != set(locations.city):
        raise ValueError("Historical CSV and geographic coverage differ")
    validate_batch(raw, FIRST, LAST)
    return raw.loc[raw.time.str[:10].isin({d.isoformat() for d in days})]


def extract_update(db, through):
    """Return one complete batch for the notebook to inspect before Transform."""
    if through >= datetime.now(ZoneInfo(TIMEZONE)).date():
        raise ValueError("Only completed WIB days can be loaded")
    with session() as client:
        raw, start, end = next(batches(db, client, through, table="etl.weather_hourly"))
    validate_batch(raw, start, end)
    return raw


def audit_sources(run):
    """Check the offline location join without connecting to the warehouse."""
    weather, locations = read_sources(run)
    joined = weather[["city"]].merge(locations[["city", "kode_wilayah"]], on="city",
                                    how="left", validate="many_to_one")
    unmatched = int(joined.kode_wilayah.isna().sum())
    print(f"Weather {len(weather)} | left join {len(joined)} | unmatched {unmatched}")
    if unmatched or set(weather.city) != set(locations.city):
        raise ValueError("Unmatched weather records or unused project locations")
    output = run.root / "data/output/locations.csv"
    output.parent.mkdir(parents=True, exist_ok=True)
    locations.assign(city_hours=locations.city.map(joined.city.value_counts())).to_csv(output, index=False)
    print(output.relative_to(run.root), run.log.relative_to(run.root))
    return output


if __name__ == "__main__":
    audit_sources(Extraction("ETL"))
