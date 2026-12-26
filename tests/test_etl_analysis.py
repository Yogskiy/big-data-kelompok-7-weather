import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

import numpy as np
import pandas as pd

from src.config import CLEAN, FIRST, HISTORY, LAST, ROOT
from src.etl.analysis import analyze, duplicate_demo, export_analysis, prepare_keys
from src.etl.features import rain_fences
from src.etl.quality import EXTRA, validate
from src.etl.transform import transform
from src.ingestion.geography import location_reference
from tests.helpers import sample


class AnalysisTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.locations = location_reference(ROOT / "data/raw/wilayah_jabar.json")

    def test_full_history_matches_clean_outputs_and_documented_quality(self):
        raw = pd.read_csv(HISTORY, float_precision="round_trip")
        result = analyze(raw, self.locations, through=LAST)
        self.assertEqual(list(result.data), CLEAN + EXTRA)
        self.assertEqual(result.data.shape, (210528, 36))
        aligned = result.data[CLEAN].copy()
        aligned["time"] = aligned.time.dt.strftime("%Y-%m-%dT%H:%M")
        pd.testing.assert_frame_equal(aligned, transform(raw))
        self.assertEqual(result.checks.before_violations.to_dict(), {
            "uniqueness": 0, "null": 34128, "range": 11, "datatype": 1,
            "referential_integrity": 0, "distribution": 12,
        })
        self.assertTrue(result.checks.after_status.eq("PASS").all())
        self.assertEqual(result.missing.loc["precipitation_probability", "after_pct"], 0)
        self.assertEqual(result.data.rain_mm_last_3h.isna().sum(), 24)
        self.assertEqual(result.data.pressure_change_3h.isna().sum(), 36)
        self.assertEqual(result.fences["upper"], 3.6)
        self.assertEqual(result.data.is_rain_outlier.sum(), 7598)
        self.assertEqual(result.data.precipitation.max(), 29.3)
        self.assertTrue(result.steps.reason.str.len().gt(0).all())
        self.assertTrue(result.steps.rows_after.eq(210528).all())
        self.assertEqual(result.steps.loc[result.steps.step.str.startswith("join_"), "affected"].sum(), 0)

    def test_duplicate_demo_is_deterministic_and_leaves_no_synthetic_hours(self):
        raw = sample(FIRST)
        original = raw.copy()
        pd.testing.assert_frame_equal(duplicate_demo(raw), duplicate_demo(raw))
        report = analyze(raw, self.locations, demo=True, through=FIRST)
        self.assertEqual(report.checks.loc["uniqueness", "before_violations"], 3)
        self.assertTrue(report.checks.after_status.eq("PASS").all())
        pd.testing.assert_frame_equal(report.data, analyze(raw, self.locations).data)
        pd.testing.assert_frame_equal(raw, original)

    def test_last_source_record_wins_and_invalid_keys_cannot_hide_gaps(self):
        raw = sample(FIRST)
        correction = raw.iloc[[0]].assign(time="2024-01-01 00:00:00", showers=7.0)
        invalid = raw.iloc[[1, 2]].copy()
        invalid.loc[1, "time"] = "invalid"
        invalid.loc[2, "city"] = None
        data = prepare_keys(pd.concat([raw, correction, invalid], ignore_index=True), Mock())
        self.assertEqual(len(data), len(raw))
        self.assertEqual(data.showers.iloc[0], 7)
        raw.loc[0, "time"] = None
        with self.assertRaisesRegex(ValueError, "Missing"):
            analyze(raw, self.locations, through=FIRST)

    def test_history_never_crosses_a_gap_city_or_future_hour(self):
        raw = sample(FIRST).drop(index=2)
        raw["surface_pressure"] = 1000 + raw.index
        data = analyze(raw.iloc[::-1], self.locations).data
        self.assertTrue(data.iloc[[0, 1, 2, 3, 23, 24]].rain_mm_last_3h.isna().all())
        self.assertEqual(data.iloc[4].rain_mm_last_3h, 3.0)
        self.assertTrue(pd.isna(data.iloc[4].pressure_change_3h))
        self.assertEqual(data.iloc[5].pressure_change_3h, 3)
        self.assertEqual(data.iloc[5].hour_wib, 6)
        self.assertEqual(data.iloc[5].month_wib, 1)
        self.assertEqual(data.iloc[5].dew_point_gap_c, 0)
        raw.loc[7, "showers"] = 1000
        changed = analyze(raw, self.locations).data
        pd.testing.assert_frame_equal(data.iloc[:6], changed.iloc[:6])

    def test_frozen_fence_boundary_scaling_and_ordinal_encoding(self):
        raw = sample(FIRST)
        raw["showers"] = np.tile([0.1, 0.1, 1.5, 1.5], 72)
        extra = sample(date(2025, 1, 1))
        extra.loc[0, "precipitation_probability"] = 60.0
        extra.loc[:6, "showers"] = [0, 3.6, 3.7, 5, 10, 20, 20.1]
        extra["relative_humidity_2m"] = 75
        extra["cloud_cover"] = 100
        data = analyze(pd.concat([raw, extra], ignore_index=True), self.locations).data
        self.assertEqual(rain_fences(data)["upper"], 3.6)
        first = data.loc[data.time.dt.year.eq(2025)].head(7)
        self.assertEqual(first.is_rain_outlier.tolist(), [False, False, True, True, True, True, True])
        self.assertEqual(first.rain_intensity_code.tolist(), [0, 1, 1, 1, 2, 3, 4])
        self.assertTrue(first.relative_humidity_2m_norm.eq(0.75).all())
        self.assertTrue(first.cloud_cover_norm.eq(1.0).all())
        self.assertTrue(first.relative_humidity_2m.eq(75).all())
        self.assertEqual(first.precipitation.max(), 20.1)

    def test_each_quality_rule_detects_bad_output(self):
        raw = sample(FIRST)
        data = analyze(raw, self.locations).data
        data.loc[0, "kode_wilayah"] = "32.01"
        data.loc[1, "precipitation_probability"] = np.nan
        data.loc[2, "cloud_cover_norm"] = 1.01
        data.loc[3, "precipitation"] = 30
        data["is_rain_outlier"] = data.is_rain_outlier.astype(int)
        broken = pd.concat([data, data.iloc[[-1]]], ignore_index=True)
        checks, dist = validate(broken, raw, self.locations, final=True)
        self.assertTrue(checks.status.eq("FAIL").all())
        self.assertEqual(dist.status.eq("FAIL").sum(), 1)

    def test_unrecognized_code_or_missing_required_measurement_blocks_publication(self):
        for column, value in (("weather_code", 999), ("rain", np.nan), ("cloud_cover", 55.3)):
            raw = sample(FIRST)
            raw.loc[0, column] = value
            with self.subTest(column=column), self.assertRaises(ValueError):
                analyze(raw, self.locations, through=FIRST)

    def test_failed_validation_retains_reports_and_does_not_replace_output(self):
        raw = sample(FIRST)
        raw.loc[0, "relative_humidity_2m"] = 105
        report = analyze(raw, self.locations)
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / "logs"
            folder.mkdir()
            current = root / "data/output/etl/features.csv"
            current.parent.mkdir(parents=True)
            current.write_text("previous")
            with self.assertRaisesRegex(ValueError, "validation failed"):
                export_analysis(report, raw, folder, root, False)
            self.assertEqual(current.read_text(), "previous")
            self.assertIn("FAIL", (folder / "validation.csv").read_text(encoding="utf-8"))
