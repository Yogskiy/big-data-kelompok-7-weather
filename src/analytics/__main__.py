"""Explicit opt-in publishing or read-only verification of Supabase analytics."""

import argparse
import json
import os

from src.analytics.publish import publish
from src.common.database import connect


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--publish", action="store_true")
    mode.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    with connect(dsn=os.environ["WEATHER_DATABASE_URL"]) as db:
        result = publish(db, write=args.publish)
    print("Analytical results", json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
