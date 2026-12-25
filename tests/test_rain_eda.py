import unittest

import pandas as pd

from src.config import CLEAN
from src.rain_eda import TARGET, binary_metrics, historical_weather, next_hour_examples


class RainEdaTests(unittest.TestCase):
    def test_actual_csv_matches_documented_counts(self):
        raw, clean = historical_weather()
        examples = next_hour_examples(clean)
        self.assertEqual(raw.shape, (210528, 23))
        self.assertEqual((len(examples), examples[TARGET].sum()), (210516, 84320))
        self.assertEqual(examples["rain_mm_last_3h"].notna().sum(), 210492)
        self.assertEqual(examples["pressure_change_3h"].notna().sum(), 210480)
        self.assertEqual(examples.groupby(examples.target_time_wib.dt.year).size().to_dict(),
                         {2024: 105396, 2025: 105120})
        self.assertNotIn("precipitation_probability", examples)
        self.assertNotIn("weather_code", examples)
        row = examples.loc[(examples.city == "Bogor")
                           & (examples.prediction_time_wib == "2024-10-14 17:00")].iloc[0]
        self.assertEqual(row[TARGET], 1)

    def test_pairs_and_rolling_features_respect_gaps_and_cities(self):
        cities = ["Bogor"] * 6 + ["Garut"] * 2
        times = [f"2024-01-01T{hour:02d}:00" for hour in [0, 1, 3, 4, 5, 6, 1, 2]]
        rainfall = [0.0, 0.099, 0.1, 0.0, 0.2, 0.1, 18.0, 0.0]
        observations = pd.DataFrame({"city": cities, "time": times, "precipitation": rainfall})
        observations = observations.reindex(columns=CLEAN, fill_value=0.0)
        result = next_hour_examples(observations.iloc[::-1])
        self.assertEqual(result[TARGET].tolist(), [0, 0, 1, 1, 0])
        self.assertAlmostEqual(result.iloc[3].rain_mm_last_3h, 0.3)
        self.assertEqual(result.rain_mm_last_3h.notna().sum(), 1)
        self.assertTrue(result.pressure_change_3h.isna().all())
        self.assertEqual(result.iloc[-1].rain_mm_t, 18.0)

    def test_baseline_metrics(self):
        actual = pd.Series([1, 1, 0, 0])
        result = binary_metrics(actual, pd.Series([1, 0, 0, 1]))
        self.assertEqual(result, {"accuracy": 0.5, "precision": 0.5, "recall": 0.5,
                                  "f1": 0.5, "TN": 1, "FP": 1, "FN": 1, "TP": 1})
        self.assertEqual(binary_metrics(actual, 0)["f1"], 0)
