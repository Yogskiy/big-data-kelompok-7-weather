import unittest

import pandas as pd

from main import process
from src.common.database import connect
from src.config import HISTORY, MEDIANS
from src.ingestion.historical import store_batch
from tests.helpers import DAY, sample


class MedianTests(unittest.TestCase):
    def test_matches_only_the_original_csv(self):
        raw = pd.read_csv(HISTORY, usecols=["weather_code", "rain", "showers",
                                             "precipitation_probability"])
        self.assertEqual(raw.precipitation_probability.count(), 176400)
        raw["is_raining"] = ((raw.rain + raw.showers).round(2) > 0).astype(int)
        historical = raw.groupby(["weather_code", "is_raining"], as_index=False).agg(
            median_probability=("precipitation_probability", "median")
        )
        self.assertEqual(len(historical), 19)
        pd.testing.assert_frame_equal(MEDIANS, historical, check_exact=True)

    def test_observed_values_and_frozen_imputations(self):
        frame = sample()
        frame.loc[:3, "weather_code"] = [53, 55, 0, 53]
        frame.loc[:2, "precipitation_probability"] = None
        frame.loc[3, "precipitation_probability"] = 0
        with connect(":memory:") as db:
            store_batch(db, frame, DAY, DAY)
            process(db)
            for lane in ("etl", "elt"):
                probabilities = db.execute(f"""
                    SELECT precipitation_probability FROM {lane}_weather_hourly
                    WHERE city=? ORDER BY time LIMIT 4
                """, (frame.city.iloc[0],)).fetchall()
                self.assertEqual(probabilities, [(85,), (88,), (20.5,), (0,)])
