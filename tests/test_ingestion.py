import unittest
from datetime import timedelta
from unittest.mock import Mock

from src.common.database import connect
from src.common.validation import validate_batch
from src.config import CITIES, HOURLY
from src.ingestion.historical import store_batch
from src.ingestion.incremental import next_start, sync
from tests.helpers import DAY, sample


class IngestionTests(unittest.TestCase):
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
        client.get.return_value.json.return_value = payload
        with connect(":memory:") as db, connect(":memory:") as second:
            sync(db, client, DAY, also_load=second)
            self.assertEqual(client.get.call_count, len(CITIES))
            self.assertEqual(second.scalar("SELECT COUNT(*) FROM source_weather_raw"), 288)
            sync(db, client, DAY)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_weather_raw"), 288)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 2)
            payload["utc_offset_seconds"] = 0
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
