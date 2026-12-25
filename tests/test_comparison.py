"""Small deterministic checks for benchmark input selection and safeguards."""

import os
import unittest
from contextlib import redirect_stdout
from datetime import timedelta
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import pandas as pd

from compare import main
from src.benchmark import END, _replay, _snapshot, local_dsn
from src.common.database import connect
from src.comparison import compare
from src.etl.transform import transform
from tests.helpers import sample


class ComparisonTests(unittest.TestCase):
    def test_sync_requires_both_equal_coverage_and_fresh_data(self):
        for aligned, day, expected in ((True, END, 0), (True, END - timedelta(days=1), 1),
                                       (False, END, 1)):
            report = {"match": True, "through": day, "synchronized": aligned}
            with (patch.dict(os.environ, WEATHER_DATABASE_URL="unused"),
                  patch("sys.argv", ["compare.py", "--read-only", "--require-through", str(END)]),
                  patch("compare.connect"), patch("compare.compare", return_value=report) as check,
                  redirect_stdout(StringIO())):
                self.assertEqual(main(), expected)
                self.assertTrue(check.call_args.kwargs["sync_status"])

    def test_snapshot_is_validated_and_reused_without_network(self):
        raw = pd.concat([sample(END - timedelta(days=i)) for i in range(31)], ignore_index=True)
        with TemporaryDirectory() as tmp, patch("src.benchmark.fetch_batch", return_value=raw) as fetch:
            path = Path(tmp) / "january.csv"
            first = _snapshot(path)
            second = _snapshot(path)
            pd.testing.assert_frame_equal(first, second, check_dtype=False)
            fetch.assert_called_once()
            fetch.return_value = raw.iloc[:-1]
            bad_path = Path(tmp) / "bad.csv"
            with self.assertRaises(ValueError):
                _snapshot(bad_path)
            self.assertFalse(bad_path.exists())

    def test_benchmark_requires_a_dedicated_local_url(self):
        with patch.dict(os.environ, {"WEATHER_DATABASE_URL": "postgresql://localhost/other"}, clear=True):
            with self.assertRaises(ValueError):
                local_dsn()
            for dsn in ("postgresql://example.com/weather", "postgresql://localhost/postgres",
                        "host=localhost dbname=test hostaddr=192.0.2.1", "service=test host=localhost"):
                os.environ["WEATHER_TEST_DATABASE_URL"] = dsn
                with self.assertRaises(ValueError):
                    local_dsn()
            os.environ["WEATHER_TEST_DATABASE_URL"] = "postgresql://127.0.0.1/weather_test"
            self.assertEqual(local_dsn(), os.environ["WEATHER_TEST_DATABASE_URL"])
            os.environ["PGHOSTADDR"] = "192.0.2.1"
            with self.assertRaises(ValueError):
                local_dsn()

    def test_three_day_correction_does_not_mutate_the_shared_input(self):
        raw = pd.concat([sample(END - timedelta(days=i)) for i in range(4)])
        original = raw.copy()
        replay, start, end = _replay(raw)
        corrected, _, _ = _replay(raw, correction=True)
        self.assertEqual((start, end, len(replay)), (END - timedelta(days=2), END, 864))
        before, after = transform(replay), transform(corrected)
        self.assertEqual((before != after).any(axis=1).sum(), 1)
        self.assertEqual((after.precipitation - before.precipitation).sum(), 1)
        pd.testing.assert_frame_equal(raw, original)

    def test_sqlite_uses_the_existing_comparison(self):
        with connect(":memory:") as db, self.assertRaisesRegex(ValueError, "PostgreSQL"):
            compare(db)
