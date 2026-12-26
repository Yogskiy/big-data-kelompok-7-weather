import unittest
from datetime import date, timedelta

import pandas as pd

from src.config import FIRST, ROOT
from src.etl.analysis import analyze
from src.etl.warehouse import FACT, KEYS, prepare_tables
from src.ingestion.geography import location_reference
from tests.helpers import sample


def example(days=61):
    """Two full months including leap day, followed by an incomplete March."""
    batches = [sample(FIRST + timedelta(days=i)) for i in range(days)]
    raw = pd.concat(batches, ignore_index=True)
    # All hours are wet. One hour per city per day crosses the heavy rain threshold.
    raw.loc[raw.time.str.endswith("T12:00"), "showers"] = 11.0
    through = FIRST + timedelta(days=days-1)
    result = analyze(raw, location_reference(ROOT / "data/raw/wilayah_jabar.json"), through=through)
    metadata = dict(run_id="test-transform", pipeline="ETL", stage="transform", status="SUCCESS",
                    through_wib=through.isoformat(), demo_seed=None, output_rows=len(raw), output_columns=36)
    return result, metadata


class WarehouseTests(unittest.TestCase):
    def test_star_keys_and_dates(self):
        result, metadata = example()
        tables = prepare_tables(result, metadata)
        self.assertEqual(list(tables), list(KEYS))
        self.assertEqual(len(tables[FACT]), 12 * 24 * 61)
        for name, keys in KEYS.items():
            self.assertFalse(tables[name].duplicated(keys).any())
        for name in list(KEYS)[:-1]:
            key = KEYS[name][0]
            self.assertTrue(tables[FACT][key].isin(tables[name][key]).all())
        leap = tables["dim_date"].set_index("date_wib").loc[date(2024, 2, 29)]
        self.assertEqual((leap.year_wib, leap.month_wib, leap.iso_weekday, leap.is_weekend), (2024, 2, 4, False))
        self.assertEqual(tables["dim_hour"].groupby("hour_block").size().tolist(), [6]*4)
        self.assertEqual(tables[FACT].rain_mm_last_3h.isna().sum(), 24)
        self.assertEqual(tables[FACT].pressure_change_3h.isna().sum(), 36)

    def test_reject_unverified_or_inconsistent_inputs(self):
        result, metadata = example(2)
        for change in ({"status": "FAILED"}, {"demo_seed": 13}, {"pipeline": "ELT"},
                       {"output_rows": 0}, {"through_wib": "2024-01-03"}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                prepare_tables(result, metadata | change)
        for key, value in [("hour_wib", 8), ("time", result.data.time.iloc[1]),
                           ("kode_wilayah", "32.00"), ("weather_label", "invalid"),
                           ("rain_intensity_code", 4)]:
            old = result.data.at[0, key]
            result.data.at[0, key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                prepare_tables(result, metadata)
            result.data.at[0, key] = old
        result.checks.loc["null", "after_status"] = "FAIL"
        with self.assertRaises(ValueError):
            prepare_tables(result, metadata)
