"""Compare actual pipeline stages on an empty, disposable local PostgreSQL DB."""

import os
import threading
from concurrent.futures import ProcessPoolExecutor
from datetime import timedelta
from multiprocessing import get_context
from time import perf_counter

import pandas as pd

from src.common.database import connect
from src.common.validation import validate_batch
from src.comparison import compare
from src.config import CITIES, FIRST, LAST
from src.elt import pipeline as elt
from src.elt.extract import extract_history
from src.elt.load import load_history, load_update
from src.etl import pipeline as etl
from src.etl.load import load_batch
from src.etl.transform import transform
from src.ingestion.incremental import BATCH_DAYS, FIRST_UPDATE, REPLAY_DAYS, update_days
from src.ingestion.openmeteo import fetch_batch, session

END = FIRST_UPDATE + timedelta(days=BATCH_DAYS - 1)
HISTORY_ROWS = ((LAST - FIRST).days + 1) * len(CITIES) * 24


def local_dsn():
    from psycopg2.extensions import parse_dsn

    dsn = os.environ.get("WEATHER_TEST_DATABASE_URL", "").strip()
    if not dsn:
        raise ValueError("Set WEATHER_TEST_DATABASE_URL to an empty local test database")
    params = parse_dsn(dsn)
    if (params.get("host") not in {"localhost", "127.0.0.1", "::1"}
            or "hostaddr" in params or "service" in params
            or os.getenv("PGHOSTADDR") or os.getenv("PGSERVICE")
            or not params.get("dbname") or params["dbname"] in {"postgres", "template0", "template1"}):
        raise ValueError("Benchmark requires a dedicated local database on loopback")
    return dsn


def _snapshot(path):
    cached = path is not None and path.exists()
    if cached:
        raw = pd.read_csv(path, float_precision="round_trip")
    else:
        with session() as client:
            raw = fetch_batch(client, FIRST_UPDATE, END)
    validate_batch(raw, FIRST_UPDATE, END)
    if path is not None and not cached:
        path.parent.mkdir(parents=True, exist_ok=True)
        raw.to_csv(path, index=False, mode="x")
    return raw


def _replay(raw, correction=False):
    start = END - timedelta(days=REPLAY_DAYS - 1)
    batch = raw.loc[raw.time >= start.isoformat()].copy().reset_index(drop=True)
    if correction:
        batch.loc[0, "showers"] += 1.0
    return batch, start, END


def _process(db, lane, batch):
    """The API response is already in memory for both lanes."""
    if batch is None:
        if lane == "etl":
            result = etl.load_history(db)
            etl.audit(db)
            return result["total"], result["inserted"] + result["updated"]
        load_history(db, extract_history(db))
    else:
        raw, start, end = batch
        table = "etl.weather_hourly" if lane == "etl" else "elt.weather_raw"
        days = update_days(db, end, table=table)
        if {day.isoformat() for day in days} != set(raw.time.str[:10]):
            raise ValueError(f"Unexpected incremental selection in {lane}")
        if lane == "etl":
            validate_batch(raw, start, end)
            result = load_batch(db, transform(raw))
            etl.audit(db)
            return result["total"], result["inserted"] + result["updated"]
        load_update(db, batch)
    result = elt.publish(db)
    return result["total"], result["changed"]


def _measure(lane, batch):
    """Use a fresh interpreter and PostgreSQL connection for every measurement."""
    import psutil

    with connect(dsn=local_dsn()) as db:
        client = psutil.Process()
        try:
            backend = psutil.Process(db.conn.get_backend_pid())
            if backend.name() not in {"postgres.exe", "postgres"}:
                backend = None
        except psutil.Error:
            backend = None
        peaks = {}
        stop = threading.Event()

        def sample():
            for label, process in (("python", client), ("postgres", backend)):
                if process is not None:
                    try:
                        rss = process.memory_info().rss
                    except psutil.Error:
                        continue
                    peaks[label] = max(peaks.get(label, 0), rss)

        def monitor():
            while not stop.wait(0.02):
                sample()

        sample()
        thread = threading.Thread(target=monitor, daemon=True)
        thread.start()
        try:
            start = perf_counter()
            total, changed = _process(db, lane, batch)
            elapsed = perf_counter() - start
        finally:
            stop.set()
            thread.join()
        sample()
    rows = len(batch[0]) if batch else HISTORY_ROWS
    return {
        "lane": lane, "input_rows": rows, "transformed_rows": rows if lane == "etl" else total,
        "changed_rows": changed, "total_rows": total, "seconds": round(elapsed, 3),
        "python_peak_mib": round(peaks["python"] / 2**20, 1),
        "postgres_peak_mib": round(peaks["postgres"] / 2**20, 1) if "postgres" in peaks else None,
    }


def benchmark(snapshot=None, *, elt_first=False):
    """Never reset a database. A repeat requires a fresh empty database."""
    import psutil  # Fail before provisioning if the optional dependency is missing.

    dsn = local_dsn()
    with connect(dsn=dsn) as db:
        if not db.is_empty():
            raise ValueError("Use a new empty local test database for each run")
        raw = _snapshot(snapshot)
        db.initialize()

    scenarios = [
        ("history", None, HISTORY_ROWS),
        ("append", (raw, FIRST_UPDATE, END), len(raw)),
        ("replay", _replay(raw), 0),
        ("correction", _replay(raw, correction=True), 1),
        ("restore", _replay(raw), 1),
    ]
    measurements = []
    order = ("elt", "etl") if elt_first else ("etl", "elt")
    for name, batch, expected_changes in scenarios:
        pair = []
        for lane in order:
            with ProcessPoolExecutor(max_workers=1, mp_context=get_context("spawn")) as worker:
                result = worker.submit(_measure, lane, batch).result()
            if result["changed_rows"] != expected_changes:
                raise ValueError(f"Unexpected number of changes in {name} / {lane}")
            pair.append({"scenario": name, **result})
        with connect(dsn=dsn) as db:
            report = compare(db, LAST if name == "history" else END)
        if not report["match"] or any(row["total_rows"] != report["expected"] for row in pair):
            raise ValueError(f"Output mismatch in {name}: {report}")
        for row in pair:
            row["hourly_differences"] = report["hourly"]["different"]
            row["summary_differences"] = report["cities"]["different"]
        measurements.extend(pair)
        print(f"{name} | {report['expected']:,} matching city-hours | {expected_changes:,} changes per lane",
              flush=True)
    return pd.DataFrame(measurements)
