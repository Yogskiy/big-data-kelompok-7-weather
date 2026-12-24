"""Stored calendar integrity must not depend on two tables agreeing by accident."""

from datetime import timedelta
import unittest

from main import process
from src.common.database import connect
from src.common.validation import validate_calendar, validate_lane
from src.ingestion.historical import store_batch
from src.ingestion.incremental import next_start
from tests.helpers import DAY, sample


class CalendarTests(unittest.TestCase):
    def test_same_bad_hour_in_raw_and_clean(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db)
            with db.transaction():
                for table in ("source_weather_raw", "elt_weather_raw", "elt_weather_hourly",
                              "etl_weather_hourly"):
                    db.execute(f"""UPDATE {table} SET time='2026-01-01T00:30'
                                   WHERE city='Bogor' AND time='2026-01-01T00:00'""")
                for lane in ("elt", "etl"):
                    with self.assertRaisesRegex(ValueError, "Invalid timestamp"):
                        validate_lane(db, lane)
            self.assertEqual(next_start(db, DAY + timedelta(days=6)), DAY)

    def test_missing_entire_day_and_boundary(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            with self.assertRaisesRegex(ValueError, "Incomplete hourly calendar"):
                validate_calendar(db, "source_weather_raw", first=DAY, last=DAY + timedelta(days=1))
            later = DAY + timedelta(days=2)
            store_batch(db, sample(later), later, later)
            with self.assertRaisesRegex(ValueError, "Incomplete hourly calendar"):
                validate_calendar(db, "source_weather_raw")
            with self.assertRaises(ExceptionGroup):
                process(db)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_hourly"), 0)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 4)
            middle = DAY + timedelta(days=1)
            store_batch(db, sample(middle), middle, middle)
            process(db)
            self.assertEqual(validate_calendar(db, "source_weather_raw"), 864)

    def test_one_missing_hour_and_unknown_city(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            with db.transaction():
                db.execute("DELETE FROM source_weather_raw WHERE city='Bogor' AND time='2026-01-01T10:00'")
                with self.assertRaisesRegex(ValueError, "Incomplete hourly calendar"):
                    validate_calendar(db, "source_weather_raw")
                db.execute("UPDATE source_weather_raw SET city='Other' WHERE city='Bogor'")
                with self.assertRaisesRegex(ValueError, "unexpected cities"):
                    validate_calendar(db, "source_weather_raw")
