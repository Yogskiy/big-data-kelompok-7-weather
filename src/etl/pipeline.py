from src.etl.extract import extract
from src.etl.load import load
from src.etl.transform import summarize, transform


def run(db, days):
    raw = extract(db)
    clean = transform(raw)
    summary = summarize(clean)
    changed = raw.time.str[:10].isin(days)
    load(db, clean.loc[changed], summary)
