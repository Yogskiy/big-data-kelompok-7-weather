"""Full-history ETL before Load. Produce a separate analytical file without database access."""

import argparse
import json
from dataclasses import dataclass
from datetime import date, datetime
from time import perf_counter
from zoneinfo import ZoneInfo

import pandas as pd

from src.common.validation import validate_batch
from src.config import FIRST, LAST, RAW, TIMEZONE
from src.etl.extract import read_sources
from src.etl.features import enrich
from src.etl.quality import KEY, missing_profile, validate
from src.etl.transform import transform
from src.ingestion.incremental import FIRST_UPDATE, date_ranges
from src.ingestion.openmeteo import fetch_batch, session
from src.ingestion.raw import Extraction

DEMO_SEED = 13


@dataclass
class Analysis:
    data: pd.DataFrame
    checks: pd.DataFrame
    missing: pd.DataFrame
    distribution: pd.DataFrame
    fences: dict
    steps: pd.DataFrame


def duplicate_demo(raw):
    """Prepend exact, tagged copies only to a separate in-memory demonstration."""
    copies = raw.sample(frac=0.01, random_state=DEMO_SEED).assign(is_synthetic=True)
    return pd.concat([copies, raw.assign(is_synthetic=False)], ignore_index=True)


def prepare_keys(raw, record):
    data = raw.copy()
    data["time"] = pd.to_datetime(data.time, format="ISO8601", errors="coerce").dt.tz_localize(TIMEZONE)
    record("datetime", data, "Tafsirkan waktu lokal sumber sebagai Asia/Jakarta.")
    invalid = data.city.isna() | data.city.str.strip().eq("") | data.time.isna()
    data = data.loc[~invalid]
    record("required_keys", data, "Sisihkan kunci kosong atau waktu tidak valid. Cakupan tetap wajib lengkap.",
           invalid.sum())
    data = data.drop_duplicates(KEY, keep="last").sort_values(KEY).reset_index(drop=True)
    record("deduplicate", data, "Pertahankan baris terakhir per city dan time menurut urutan sumber.",
           len(raw) - invalid.sum() - len(data))
    if "is_synthetic" in data and data.is_synthetic.any():
        raise ValueError("Synthetic records must never survive deduplication")
    return data[RAW]


def analyze(raw, locations, *, demo=False, through=None):
    """Transform a complete sequence. Supplying through also requires a full calendar from FIRST."""
    steps = []
    last_count = len(raw)
    started = perf_counter()

    def record(step, frame, reason, affected=0, *, inspected=None):
        nonlocal last_count, started
        now = perf_counter()
        steps.append({"step": step, "rows_before": last_count if inspected is None else inspected,
                      "rows_after": len(frame) if inspected is None else inspected,
                      "affected": int(affected), "duration_s": round(now - started, 6), "reason": reason})
        last_count, started = len(frame), now

    if list(raw.columns) != RAW:
        raise ValueError("Unexpected weather schema")
    source = duplicate_demo(raw) if demo else raw
    if demo:
        record("demo", source, "Tambahkan salinan bertanda di memori untuk uji deduplikasi.",
               len(source) - len(raw))
    unique = prepare_keys(source, record)
    before, original = validate(source, unique, locations, final=False)
    record("validate_before", unique, "Ukur enam aturan pada masukan sebelum perbaikan.", inspected=len(source))
    if through is not None:
        # Validate the entire calendar after deduplication, with no rounding of off-hour keys.
        check = unique.assign(time=unique.time.dt.strftime("%Y-%m-%dT%H:%M"))
        if not unique.time.eq(unique.time.dt.floor("h")).all():
            raise ValueError("Expected exact whole hours")
        validate_batch(check, FIRST, through)
        record("coverage", unique, "Periksa 24 jam per lokasi per hari dan nilai sumber wajib.")
    integers = ["relative_humidity_2m", "cloud_cover", "weather_code"]
    if unique[integers].isna().any().any() or (unique[integers] % 1 != 0).any().any():
        raise ValueError("Expected complete integer humidity, cloud cover and WMO codes")
    unique[integers] = unique[integers].astype("int64")
    record("integers", unique, "Samakan tipe persentase bulat dan kode WMO tanpa pembulatan.")
    clean = transform(unique, record=record)
    data, fences = enrich(clean, locations, record)
    after, corrected = validate(data, unique, locations, final=True)
    record("validate_after", data, "Hentikan ekspor bila salah satu aturan gagal.")
    checks = before.add_prefix("before_").join(after.add_prefix("after_"))
    distribution = original.add_prefix("before_").join(corrected.add_prefix("after_"), how="outer")
    return Analysis(data, checks, missing_profile(source[RAW], data), distribution,
                    fences, pd.DataFrame(steps))


def run_analysis(*, through=LAST, demo=False):
    """Read the frozen sources and optionally append all API days up to an inclusive WIB date."""
    if not LAST <= through < datetime.now(ZoneInfo(TIMEZONE)).date():
        raise ValueError(f"Choose a date from {LAST} through yesterday WIB")
    run = Extraction("ETL")
    raw, locations = read_sources(run)
    if through >= FIRST_UPDATE:
        batches = [raw]
        days = pd.date_range(FIRST_UPDATE, through).date
        with session() as client:
            for start, end in date_ranges(days):
                batches.append(fetch_batch(client, start, end, pipeline="ETL"))
        raw = pd.concat(batches, ignore_index=True)
    folder = run.root / "logs/transform" / run.run_id
    folder.mkdir(parents=True)
    metadata = {"run_id": run.run_id, "pipeline": "ETL", "stage": "transform",
                "through_wib": through.isoformat(), "input_rows": len(raw),
                "demo_seed": DEMO_SEED if demo else None, "status": "FAILED"}
    try:
        result = analyze(raw, locations, through=through, demo=demo)
        export_analysis(result, raw, folder, run.root, demo)
        metadata.update(status="SUCCESS", output_rows=len(result.data), output_columns=len(result.data.columns))
    except Exception as error:
        metadata["error"] = type(error).__name__
        raise
    finally:
        (folder / "run.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    return result, folder


def export_analysis(result, raw, folder, root, demo):
    """Save validation evidence before deciding if the analytical CSV may be published."""
    result.steps.to_csv(folder / "steps.csv", index=False)
    result.checks.to_csv(folder / "validation.csv")
    result.missing.to_csv(folder / "missing.csv")
    result.distribution.to_csv(folder / "distribution.csv", float_format="%.8f")
    pd.DataFrame([result.fences]).to_csv(folder / "iqr.csv", index=False)
    print(folder.relative_to(root))
    if not result.checks.after_status.eq("PASS").all():
        raise ValueError(f"ETL validation failed. Inspect {folder.name}/validation.csv")

    from src.etl.plots import boxplots

    boxplots(raw.precipitation, result.data.precipitation, result.fences, folder / "boxplots.png")
    output = root / "data/output/etl" / ("features_demo.csv" if demo else "features.csv")
    output.parent.mkdir(parents=True, exist_ok=True)
    result.data.to_csv(output, index=False, date_format="%Y-%m-%d %H:%M:%S")
    print(f"{output.relative_to(root)} | {len(result.data):,} rows | {len(result.data.columns)} columns")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo-duplicates", action="store_true", help="Use a separate seeded 1% duplicate demo")
    parser.add_argument("--through", type=date.fromisoformat, default=LAST, help="Include API days through YYYY-MM-DD")
    args = parser.parse_args()
    report, _ = run_analysis(through=args.through, demo=args.demo_duplicates)
    print(report.checks[["before_violations", "before_status", "after_violations", "after_status"]].to_string())
