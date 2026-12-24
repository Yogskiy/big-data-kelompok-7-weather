import unittest
from datetime import timedelta
from unittest.mock import patch

from main import process
from src.common.database import connect
from src.etl.load import load_batch
from src.etl.report import examples, quality
from src.etl.transform import summarize, transform
from src.ingestion.historical import store_batch
from tests.helpers import DAY, sample


class ETLTests(unittest.TestCase):
    def test_report_pairs_each_hour_before_and_after_cleaning(self):
        raw = sample()
        clean = transform(raw).iloc[::-1]
        report = quality(raw, clean).set_index("Pemeriksaan")
        self.assertEqual(report.loc["Probabilitas kosong"].tolist(), [12, 0])
        self.assertEqual(report.loc["Titik embun > suhu"].tolist(), [288, 0])
        example = examples(raw, clean).set_index("kasus").loc["Imputasi saat hujan"]
        self.assertEqual((example.time, example.peluang), ("2026-01-01T00:00", 89))

    def test_only_pending_dates_are_transformed(self):
        with connect(":memory:") as db:
            store_batch(db, sample(), DAY, DAY)
            process(db, "etl")
            tomorrow = DAY + timedelta(days=1)
            store_batch(db, sample(tomorrow), tomorrow, tomorrow)
            with patch("src.etl.pipeline.transform", wraps=transform) as called:
                process(db, "etl")
                process(db, "etl")
                called.assert_called_once()
                self.assertEqual(len(called.call_args.args[0]), 288)
            self.assertEqual(db.scalar("SELECT SUM(total_observasi) FROM etl_city_summary"), 576)

    def test_only_complete_clean_batches_can_be_published(self):
        raw = sample()
        clean = transform(raw)
        with connect(":memory:") as db:
            for bad in (raw, clean.iloc[1:], clean.assign(city="Bogor"), clean.assign(rain=None)):
                with self.assertRaises(ValueError):
                    load_batch(db, bad)
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM etl_weather_hourly"), 0)

    def test_domain_boundaries_and_imputation(self):
        raw = sample()
        raw.loc[:4, "showers"] = [0, 5, 10, 20, 20.1]
        raw.loc[0, "precipitation_probability"] = 10
        raw.loc[:3, "vapour_pressure_deficit"] = [0.39, 0.4, 1.2, 2.0]
        clean = transform(raw)
        self.assertEqual(clean.shape, (288, 26))
        self.assertEqual(clean.iloc[24].precipitation_probability, 89)
        self.assertEqual(clean.iloc[0].dew_point_2m, 25)
        self.assertEqual(raw.iloc[0].dew_point_2m, 26)
        self.assertEqual(clean.iloc[:5].rain_intensity_category.nunique(), 5)
        self.assertEqual(clean.iloc[1].vpd_stress_category, clean.iloc[2].vpd_stress_category)
        self.assertEqual(summarize(clean).jam_hujan_lebat.sum(), 2)
