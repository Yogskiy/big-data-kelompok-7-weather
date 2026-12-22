from src.etl.extract import extract
from src.etl.load import load
from src.etl.transform import summarize, transform


def run(db, days):
    raw = extract(db)
    clean = transform(raw)
    summary = summarize(clean)
    # New readings can change group medians for previously imputed hours.
    changed = raw.time.str[:10].isin(days) | raw.precipitation_probability.isna()
    load(db, clean.loc[changed], summary)
