import unittest

from main import process
from src.common.database import connect
from src.ingestion.historical import store_batch
from tests.helpers import DAY, sample


class ELTTests(unittest.TestCase):
    def test_raw_preserved_and_separate_targets(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db, "elt")
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM etl_weather_hourly"), 0)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_bronze_raw "
                                       "WHERE precipitation_probability IS NULL"), 12)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_silver_clean "
                                       "WHERE precipitation=1 AND dew_point_2m=25"), 288)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_gold_city_summary "
                                       "WHERE total_observasi=24"), 12)
