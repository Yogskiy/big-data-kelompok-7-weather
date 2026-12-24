import unittest
from datetime import timedelta
from unittest.mock import patch

from main import PIPELINES, process
from src.common.database import connect
from src.common.validation import compare_outputs
from src.ingestion.historical import seed, store_batch
from tests.helpers import DAY, sample


class IntegrationTests(unittest.TestCase):
    def test_historical_regression(self):
        with connect(":memory:") as db:
            seed(db)
            process(db)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_weather_raw"), 210528)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_raw "
                                       "WHERE precipitation_probability IS NULL"), 34128)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_raw "
                                       "WHERE ABS(precipitation-rain-showers)>0.05"), 41223)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_raw "
                                       "WHERE dew_point_2m>temperature_2m"), 11)
            self.assertAlmostEqual(db.scalar("SELECT SUM(precipitation) FROM etl_weather_hourly"),
                                   108129.4, places=2)
            self.assertEqual(db.scalar("SELECT SUM(jam_hujan_lebat) FROM elt_city_summary"), 1157)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 0)

    def test_append_correction_and_replay(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db)
            day = DAY + timedelta(days=1)
            frame = sample(day)
            frame["precipitation_probability"] = 80
            frame["elevation_m"] = 100
            store_batch(db, frame, day, day)
            process(db, "etl")
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_hourly"), 288)
            process(db)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM etl_weather_hourly "
                                       "WHERE time='2026-01-01T00:00' AND precipitation_probability=89"), 12)
            frame.loc[0, "rain"] = 10
            for _ in range(2):
                store_batch(db, frame, day, day)
                process(db)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_city_summary WHERE elevation_m=0"), 12)
            self.assertEqual(db.scalar("SELECT SUM(precipitation) FROM etl_weather_hourly"), 586)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_hourly"), 576)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 0)

    def test_failure_rolls_back_only_one_lane_and_can_retry(self):
        def broken(db, days):
            db.execute("DELETE FROM etl_weather_hourly")
            raise RuntimeError("Failed load")

        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db)
            day = DAY + timedelta(days=1)
            store_batch(db, sample(day), day, day)
            with patch.dict(PIPELINES, etl=broken), self.assertRaises(ExceptionGroup):
                process(db)
            self.assertEqual(db.scalar("SELECT lane FROM source_pending"), "etl")
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM etl_weather_hourly"), 288)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_hourly"), 576)
            process(db)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 0)

    def test_unavailable_median_preserves_raw_and_fails_both_lanes(self):
        with connect(":memory:") as db:
            data = sample()
            data["weather_code"] = 99
            data["precipitation_probability"] = float("nan")
            store_batch(db, data, DAY, DAY)
            with self.assertRaises(ExceptionGroup) as failure:
                process(db)
            self.assertEqual(len(failure.exception.exceptions), 2)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_weather_raw"), 288)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 2)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_raw"), 0)

    def test_compare_detects_different_output_value(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db)
            with db.transaction():
                db.execute("UPDATE elt_weather_hourly SET weather_label='incorrect' WHERE city='Bogor'")
                with self.assertRaisesRegex(ValueError, "Outputs differ"):
                    compare_outputs(db)
