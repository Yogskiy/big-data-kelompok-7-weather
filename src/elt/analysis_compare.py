"""Run Python ETL independently after ELT publication and compare all 36 values by key."""

import json

import pandas as pd

from src.common.feature_comparison import differences
from src.config import TIMEZONE
from src.etl.analysis import analyze
from src.etl.extract import read_sources
from src.ingestion.openmeteo import read_response
from src.ingestion.raw import Extraction


def compare_features(output, folder, files, through):
    raw, locations = read_sources(Extraction("ETL"))
    if files:
        names = locations.set_index("kode_wilayah").city
        additions = [read_response(path, names[code]) for code, path in files]
        raw = pd.concat([raw, *additions], ignore_index=True)
    reference = analyze(raw, locations, through=through)
    if not reference.checks.after_status.eq("PASS").all():
        raise ValueError("ETL reference failed its quality checks")
    actual = pd.read_csv(output, float_precision="round_trip", dtype={"kode_wilayah": str},
                         true_values=["t"], false_values=["f"])
    actual["time"] = pd.to_datetime(actual.time, format="%Y-%m-%d %H:%M:%S").dt.tz_localize(TIMEZONE)
    result = differences(reference.data, actual)
    (folder / "comparison.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    if not result["match"]:
        raise ValueError(f"Feature mismatch. Inspect {folder.name}/comparison.json")
    return result
