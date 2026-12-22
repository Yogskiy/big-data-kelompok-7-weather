from src.elt.extract import extract_sql
from src.elt.load import load_bronze
from src.elt.transform import transform


def run(db, days):
    # SQL joins the same pending dates in the database instead of copying rows to Python.
    load_bronze(db, extract_sql(db))
    transform(db)
