import json
import unittest
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

import pandas as pd

from main import sync_postgres
from src.common.database import connect
from src.common.validation import validate_batch
from src.config import CITIES, HOURLY, ROOT
from src.etl.transform import transform
from src.ingestion.historical import store_batch
from src.ingestion.incremental import date_ranges, next_start, sync, update_days
from tests.helpers import DAY, sample


class IngestionTests(unittest.TestCase):
    def test_combined_fetch_shared_once_with_different_coverage(self):
        days = [DAY + timedelta(days=i) for i in range(5)]
        frames = [sample(day) for day in days]
        with connect(":memory:") as db:
            # ELT needs day 1, ETL needs day 2. Both replay days 3 to 5.
            store_batch(db, frames[1], days[1], days[1])
            with db.transaction():
                db.upsert("etl.weather_hourly", transform(frames[0]))
            with (patch("main.fetch_batch", return_value=pd.concat(frames)) as fetch,
                  patch("main.load_batch") as load, patch("main.store_batch") as store):
                sync_postgres(db, None, "both", days[-1])
                fetch.assert_called_once_with(None, DAY, days[-1], pipeline="SHARED")
                self.assertEqual([call.args[2:] for call in store.call_args_list],
                                 [(DAY, DAY), (days[2], days[4])])
                self.assertEqual(len(load.call_args.args[1]), 4 * 288)
                self.assertEqual(load.call_args.args[1].time.min(), "2026-01-02T00:00")

    def test_gap_and_replay_skip_dates_in_between(self):
        with connect(":memory:") as db:
            days = [DAY + timedelta(days=i) for i in range(9)]
            for day in days:
                store_batch(db, sample(day), day, day)
            with db.transaction():
                db.execute("DELETE FROM source_weather_raw WHERE time='2026-01-02T00:00'")
            requested = update_days(db, days[-1])
            self.assertEqual(list(date_ranges(requested)), [(days[1], days[1]), (days[6], days[8])])
            self.assertEqual(update_days(db, days[4], days[3]), {days[3], days[4]})
            self.assertEqual(update_days(db, DAY), {DAY})
            self.assertEqual(len(update_days(db, days[-1], table="etl.weather_hourly")), 9)

    def test_batch_limit(self):
        days = [DAY + timedelta(days=i) for i in range(63)]
        self.assertEqual(list(date_ranges(days)), [(DAY, days[30]), (days[31], days[61]),
                                                   (days[62], days[62])])

    def test_bad_hours_or_values_rejected(self):
        for field, value in [("time", "2026-01-01T02:00"), ("rain", -1),
                             ("temperature_2m", None), ("weather_code", 123)]:
            with self.subTest(field=field):
                data = sample()
                data.loc[0, field] = value
                with self.assertRaises(ValueError):
                    validate_batch(data, DAY, DAY)

    def test_one_request_per_city_and_replay(self):
        client = Mock()
        hourly = sample().iloc[:24][["time", *HOURLY]].to_dict("list")
        payload = dict(hourly=hourly, utc_offset_seconds=25200, latitude=-6,
                       longitude=107, elevation=200)
        response = client.get.return_value
        response.status_code = 200
        response.content = json.dumps(payload).encode()
        with (TemporaryDirectory() as tmp, patch("src.ingestion.raw.ROOT", Path(tmp)),
              connect(":memory:") as db, connect(":memory:") as second):
            raw = Path(tmp) / "data/raw"
            raw.mkdir(parents=True)
            (raw / "wilayah_jabar.json").write_bytes((ROOT / "data/raw/wilayah_jabar.json").read_bytes())
            sync(db, client, DAY, also_load=second)
            self.assertEqual(client.get.call_count, len(CITIES))
            self.assertEqual(second.scalar("SELECT COUNT(*) FROM source_weather_raw"), 288)
            sync(db, client, DAY)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_weather_raw"), 288)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 2)
            payload["utc_offset_seconds"] = 0
            response.content = json.dumps(payload).encode()
            with self.assertRaises(ValueError):
                sync(db, client, DAY)

    def test_detect_gap_and_refresh_last_three_days(self):
        with connect(":memory:") as db:
            last = DAY + timedelta(days=6)
            for i in range(7):
                day = DAY + timedelta(days=i)
                store_batch(db, sample(day), day, day)
            self.assertEqual(next_start(db, last), last - timedelta(days=2))
            with db.transaction():
                db.execute("DELETE FROM source_weather_raw WHERE city='Bogor' AND time='2026-01-02T00:00'")
            self.assertEqual(next_start(db, last), DAY + timedelta(days=1))
