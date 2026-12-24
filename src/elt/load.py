"""Load validated observations before the separate SQL transformation."""

from src.config import FIRST, LAST
from src.ingestion.historical import store_batch


def load_history(db, frame):
    if frame is not None:
        store_batch(db, frame, FIRST, LAST)


def load_update(db, batch):
    if batch is not None:
        frame, start, end = batch
        store_batch(db, frame, start, end)
