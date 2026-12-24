"""Opt-in integration checks in an empty, disposable local PostgreSQL database."""

import os
import unittest

from src.common.database import connect
from src.config import ROOT
from src.elt.extract import extract_history
from src.elt.load import load_update
from src.elt.pipeline import publish, run
from src.elt.report import counts, coverage, examples, quality, results
from tests.helpers import DAY, sample


@unittest.skipUnless(os.getenv("WEATHER_TEST_DATABASE_URL"), "Requires an empty local test database")
class PostgresELTTests(unittest.TestCase):
    def test_history_update_replay_and_rollback(self):
        from psycopg2.extensions import parse_dsn

        dsn = os.environ["WEATHER_TEST_DATABASE_URL"]
        params = parse_dsn(dsn)
        self.assertIn(params.get("host"), {"127.0.0.1", "::1", "localhost"})
        self.assertNotIn("hostaddr", params)
        with connect(dsn=dsn) as db:
            self.assertTrue(db.is_empty(), "Use a fresh disposable database")
            db.initialize()
            self.assertEqual(run(db), {"total": 210528, "changed": 210528})
            self.assertIsNone(extract_history(db))
            self.assertEqual(len(coverage(db)), 2)
            self.assertEqual(len(results(db)), 12)
            self.assertEqual(len(examples(db)), 5)
            report = quality(db).set_index("Pemeriksaan")
            self.assertEqual(report.loc["Probabilitas kosong"].tolist(), [34128, 0])
            self.assertEqual(report.loc["Jam hilang dalam rentang"].tolist(), [0, 0])
            self.assertEqual(report.loc["Selisih presipitasi > 0,05 mm"].tolist(), [41223, 0])
            self.assertEqual(report.loc["Titik embun > suhu"].tolist(), [11, 0])
            self.assertEqual(report.loc["Jam hujan ≥ 0,1 mm", "Bersih"], 84322)
            query = (ROOT / "sql/examples/rain_next_hour.sql").read_text(encoding="utf-8")
            with db.transaction():
                stats = db.execute(f"""
                    SELECT COUNT(*), SUM(rain_next_hour), COUNT(rain_mm_last_3h),
                           COUNT(pressure_change_3h)
                    FROM ({query.strip().removesuffix(';')}) training
                """).fetchone()
                self.assertEqual(stats, (210516, 84320, 210492, 210480))
            batch = sample()
            for expected in (288, 0):
                load_update(db, (batch, DAY, DAY))
                self.assertEqual(publish(db), {"total": 210816, "changed": expected})
            batch.loc[1, "showers"] = 2
            load_update(db, (batch, DAY, DAY))
            self.assertEqual(publish(db)["changed"], 1)
            self.assertEqual(counts(db), {"mentah": 210816, "bersih": 210816})
            with db.transaction():
                self.assertEqual(db.scalar("SELECT COUNT(*) FROM public.cuaca_jabar_etl_clean"), 0)
                db.execute("""UPDATE public.cuaca_jabar_elt_raw SET time='2026-01-01T00:30'
                              WHERE city='Bogor' AND time='2026-01-01T00:00'""")
            with self.assertRaisesRegex(ValueError, "Invalid timestamp"):
                publish(db)
            with db.transaction():
                self.assertEqual(db.scalar("""SELECT COUNT(*) FROM public.cuaca_jabar_elt_clean
                                              WHERE time='2026-01-01 00:30'"""), 0)
                self.assertEqual(db.scalar("SELECT COUNT(*) FROM public.cuaca_jabar_elt_clean"), 210816)
