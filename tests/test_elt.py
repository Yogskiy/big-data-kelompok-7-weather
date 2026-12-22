import unittest

from main import process
from src.common.database import connect
from src.ingestion.historical import store_batch
from tests.helpers import DAY, sample


class ELTTests(unittest.TestCase):
    def test_new_elt_tables_can_process_an_existing_source(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db, "etl")
            with db.transaction():
                db.execute("DELETE FROM source_pending WHERE lane='elt'")
            db.initialize()
            self.assertEqual(db.execute("SELECT lane, day FROM source_pending").fetchall(),
                             [("elt", DAY.isoformat())])
            process(db)
            db.initialize()
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM source_pending"), 0)

    def test_raw_preserved_and_separate_targets(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db, "elt")
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM etl_weather_hourly"), 0)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_raw "
                                       "WHERE precipitation_probability IS NULL"), 12)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_weather_hourly "
                                       "WHERE precipitation=1 AND dew_point_2m=25"), 288)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM elt_city_summary "
                                       "WHERE total_observasi=24"), 12)
