"""Run ELT against PostgreSQL. Load commits before Transform starts."""

from src.common.validation import validate_lane
from src.elt.extract import extract_history
from src.elt.load import load_history
from src.elt.transform import transform
from src.elt.validation import check_imputations, check_references
from src.ingestion.incremental import sync
from src.ingestion.openmeteo import session


def publish(db):
    """On failure, roll back the clean result and retain the raw batch for retry."""
    with db.transaction():
        check_references(db)
        check_imputations(db)
        changed = transform(db)
        total = validate_lane(db, "elt")
    return {"total": total, "changed": changed}


def run(db, *, through=None, start=None, also_load=None):
    load_history(db, extract_history(db))
    if through is not None:
        with session() as client:
            sync(db, client, through, start, also_load=also_load)
    return publish(db)
