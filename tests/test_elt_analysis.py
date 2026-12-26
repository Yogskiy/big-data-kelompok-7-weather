import json
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import pandas as pd

from src.config import ROOT
from src.elt.analysis import FEATURES, download_logs, statements
from src.elt.analysis_compare import differences
from src.elt.analysis_load import api_files


class AnalysisComparisonTests(unittest.TestCase):
    def test_compare_by_key_including_nulls_missing_keys_and_drift(self):
        first = pd.DataFrame({"city": ["Bogor"] * 3, "time": [0, 1, 2],
                              "rain": [1.0, 2.0, 3.0], "lag": [None, 1.0, 2.0]})
        other = first.iloc[::-1].copy()
        self.assertTrue(differences(first, other)["match"])
        other.loc[0, "lag"] = 0.0
        other.loc[0, "rain"] = 0.0
        other.loc[2, "time"] = 3
        result = differences(first, other)
        self.assertFalse(result["match"])
        self.assertEqual(result["different_hours"], 1)
        self.assertEqual(result["by_column"], {"rain": 1, "lag": 1})
        self.assertEqual((result["only_etl"], result["only_elt"]), (1, 1))
        with self.assertRaises(ValueError):
            differences(first, pd.concat([other, other]))
        with self.assertRaises(ValueError):
            differences(first, other.drop(columns="rain"))

    def test_replay_rejects_changed_payloads_and_external_paths(self):
        example = ROOT / "logs/examples/openmeteo.jsonl"
        self.assertEqual(len(list(api_files(example))), 12)
        record = json.loads(example.read_text().splitlines()[1])
        with TemporaryDirectory() as tmp:
            log = Path(tmp) / "test.jsonl"
            for change in ({"sha256": "changed"}, {"file": "../not-an-api-response.json"},
                           {"status": "FAILED"}, {"kode_wilayah": "32.00"}):
                log.write_text(json.dumps(record | change))
                with self.assertRaises(ValueError):
                    list(api_files(log))

    def test_sql_is_independent_of_clean_tables(self):
        self.assertEqual(len(FEATURES), 36)
        for _, _, sql in statements():
            self.assertNotIn("cuaca_jabar_", sql)
            self.assertNotIn("etl.weather_hourly", sql)
            self.assertNotIn("{hourly_sql}", sql)

    def test_download_windows_cover_all_sites_and_stop_at_requested_day(self):
        with patch("src.elt.analysis.extract_openmeteo") as download:
            logs = list(download_logs(date(2026, 2, 1)))
            self.assertEqual(len(set(logs)), 2)
            self.assertEqual(download.call_count, 24)
            for i, period in [(0, (date(2026, 1, 1), date(2026, 1, 31))),
                              (12, (date(2026, 2, 1), date(2026, 2, 1)))]:
                batch = download.call_args_list[i:i+12]
                self.assertEqual(len({call.args[2].city for call in batch}), 12)
                self.assertTrue(all(call.args[3:] == period for call in batch))
            for invalid in (date(2025, 12, 31), date.max):
                with self.assertRaises(ValueError):
                    list(download_logs(invalid))
