"""Read-only output comparison or a local, isolated ETL/ELT benchmark."""

import argparse
import json
import os
from datetime import date
from pathlib import Path

from src.common.database import connect
from src.comparison import compare
from src.config import ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--read-only", action="store_true", help="Compare WEATHER_DATABASE_URL without writes")
    modes.add_argument("--benchmark", action="store_true", help="Use an empty local WEATHER_TEST_DATABASE_URL")
    parser.add_argument("--through", type=date.fromisoformat, help="Last shared date, inclusive (WIB)")
    parser.add_argument("--snapshot", type=Path, help="Read a January 2026 CSV or fetch and save it if absent")
    parser.add_argument("--elt-first", action="store_true", help="Run ELT first in each benchmark scenario")
    args = parser.parse_args()
    if args.read_only:
        if args.snapshot or args.elt_first:
            parser.error("--snapshot and --elt-first require --benchmark")
        dsn = os.getenv("WEATHER_DATABASE_URL", "").strip()
        if not dsn:
            parser.error("Set WEATHER_DATABASE_URL for read-only comparison")
        with connect(dsn=dsn) as db:
            result = compare(db, args.through)
        print(json.dumps(result, indent=2, default=str))
        return 0 if result["match"] else 1
    if args.through:
        parser.error("--through requires --read-only")
    from src.benchmark import benchmark

    data = benchmark(args.snapshot, elt_first=args.elt_first)
    directory = ROOT / "data/output"
    directory.mkdir(parents=True, exist_ok=True)
    data.to_csv(directory / "benchmark.csv", index=False)
    print(data.to_string(index=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
