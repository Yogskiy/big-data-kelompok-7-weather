"""Opt-in integration checks in an empty, disposable local PostgreSQL database."""

import os
import unittest
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from main import sync_postgres
from src.analytics.audit import inspect
from src.analytics.publish import refresh
from src.common.database import POSTGRES_TABLES, connect
from src.common.report import coverage as table_coverage
from src.comparison import compare
from src.config import FIRST, ROOT
from src.elt import analysis
from src.elt.analysis_compare import compare_features
from src.elt.analysis_load import load_file
from src.elt.extract import extract_history
from src.elt.load import load_update
from src.elt.pipeline import publish, run
from src.elt.report import counts, coverage, examples, quality, results
from src.elt.transform import summary_sql
from src.etl import pipeline as etl
from src.etl.extract import extract_update
from src.etl.load import load_batch
from src.etl.transform import transform
from src.etl.warehouse import analytics, load_warehouse
from src.ingestion.incremental import update_days
from tests.helpers import DAY, sample
from tests.test_warehouse import example


@unittest.skipUnless(os.getenv("WEATHER_TEST_DATABASE_URL"), "Requires an empty local test database")
class PostgresTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from psycopg2.extensions import parse_dsn

        cls.dsn = os.environ["WEATHER_TEST_DATABASE_URL"]
        params = parse_dsn(cls.dsn)
        if params.get("host") not in {"127.0.0.1", "::1", "localhost"} or "hostaddr" in params:
            raise ValueError("Use a local test database")
        with connect(dsn=cls.dsn) as db:
            if not db.is_empty():
                raise ValueError("Use a fresh disposable database")
            db.initialize()

    def test_analytical_compact_publish_replay_corrections_and_rollback(self):
        # One-day fixture inside a savepoint. Never commit the compact schema over the standalone one.
        with connect(dsn=self.dsn) as db, patch("src.analytics.publish.LAST", FIRST):
            before = inspect(db)
            with db.transaction():
                db.execute("SAVEPOINT compact_test")
                # Isolate pre-existing standalone fixtures if tests run in another order.
                for name in ("dw", "mart", "meta"):
                    if name in before["schemas"]:
                        db.execute(f"ALTER SCHEMA {name} RENAME TO previous_{name}")
                for table in ("etl.weather_hourly", "elt.weather_hourly", db.raw_table):
                    db.execute(f"DELETE FROM {db.name(table)}")
                raw = sample(FIRST)
                clean = transform(raw)
                db.upsert(db.raw_table, raw)
                for lane in ("etl", "elt"):
                    db.upsert(lane + ".weather_hourly", clean)

                with self.assertRaises(ValueError):
                    refresh(db, write=False)
                first = refresh(db, write=True)
                self.assertEqual((first["observations"], first["monthly_rows"], first["changed_features"]),
                                 (288, 12, 288))
                self.assertEqual(refresh(db, write=True)["changed_features"], 0)
                self.assertEqual(refresh(db, write=False)["different_hours"], 0)
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.analytical_publications"), 2)
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.etl_load_log"), 12)
                self.assertEqual(db.scalar("SELECT count(*) FROM dw.fact_weather_hourly"), 288)
                self.assertEqual(db.scalar("SELECT count(*) FROM dw.fact_hourly_features"), 288)
                self.assertEqual(db.scalar("SELECT count(*) FROM dw.weather_hourly WHERE hour_wib = 0"), 12)
                # A correction to one pressure reading also changes the difference three hours later.
                clean.at[0, "surface_pressure"] = 2.0
                db.upsert("etl.weather_hourly", clean)
                db.execute("SAVEPOINT bad_pair")
                with self.assertRaisesRegex(ValueError, "Analytical mismatch"):
                    refresh(db, write=True)
                db.execute("ROLLBACK TO SAVEPOINT bad_pair")
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.analytical_publications"), 2)
                db.upsert("elt.weather_hourly", clean)
                self.assertEqual(refresh(db, write=True)["changed_features"], 1)
                self.assertEqual(db.scalar("SELECT count(*) FROM dw.weather_hourly WHERE pressure_change_3h=-2"), 1)
                db.execute("ROLLBACK TO SAVEPOINT compact_test")
            after = inspect(db)
            self.assertEqual(before["schemas"], after["schemas"])
            for key, source in before["operational"].items():
                self.assertEqual(source["rows"], after["operational"][key]["rows"])

    def test_warehouse_replay_cross_month_pairs_and_rollback(self):
        import pandas as pd
        from psycopg2.errors import CheckViolation, ForeignKeyViolation

        result, metadata = example()
        with TemporaryDirectory() as tmp, connect(dsn=self.dsn) as db:
            root = Path(tmp)
            prior = counts(db)
            first = load_warehouse(db, result, metadata, output_dir=root)
            analytics(db, first, result.data)
            self.assertEqual(len(list(first.glob("[0-9][0-9]_*.csv"))), 8)
            self.assertTrue(pd.read_csv(first / "01_counts.csv").matches.all())
            self.assertEqual(pd.read_csv(first / "02_orphans.csv").orphans.sum(), 0)
            monthly = pd.read_csv(first / "03_monthly.csv")
            self.assertEqual(monthly.wet_pairs.tolist(), [31*288, 29*288, 288-12])
            self.assertEqual(monthly.heavy_hours.tolist(), [31*12, 29*12, 12])
            self.assertEqual(monthly.persistence_pct.tolist(), [100.0]*3)
            self.assertEqual(len(pd.read_csv(first / "05_change.csv")), 2)
            self.assertEqual(pd.read_csv(first / "07_moving.csv").wet_pct_7d.isna().sum(), 6)
            self.assertTrue((first / "roundtrip.json").exists())
            with self.assertRaises(ForeignKeyViolation), db.transaction():
                db.execute("DELETE FROM dw.dim_date WHERE date_wib='2024-02-29'")

            second = load_warehouse(db, result, metadata, output_dir=root)
            self.assertEqual(pd.read_csv(second / "load_log.csv").rows_changed.sum(), 0)
            result.data.at[0, "visibility"] = 8000.0
            corrected = load_warehouse(db, result, metadata, output_dir=root)
            self.assertEqual(pd.read_csv(corrected / "load_log.csv").rows_changed.sum(), 1)
            # Late constraint failure must undo even the dimension changes.
            result.data.loc[result.data.city == "Bandung", "region"] = "invalid region"
            result.data.at[0, "relative_humidity_2m"] = -1
            with self.assertRaises(CheckViolation):
                load_warehouse(db, result, metadata, output_dir=root)
            with db.transaction():
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.etl_load_log WHERE status='FAILED'"), 1)
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.etl_load_log WHERE status='ROLLED_BACK'"), 5)
                self.assertEqual(db.scalar("SELECT count(*) FROM dw.fact_weather_hourly"), len(result.data))
                self.assertEqual(db.scalar("SELECT region FROM dw.dim_location WHERE city='Bandung'"), "Bandung Raya")
            self.assertEqual(counts(db), prior)

    def test_analytical_sql_replay_api_parity_and_rollback(self):
        with TemporaryDirectory() as tmp, connect(dsn=self.dsn) as db:
            root = Path(tmp)
            prior = counts(db)
            output, folder, files, through = analysis.run_analysis(
                db, output_dir=root, demo=True, logs=[ROOT / "logs/examples/openmeteo.jsonl"])
            self.assertEqual(through, DAY)
            result = compare_features(output, folder, files, through)
            self.assertTrue(result["match"])
            self.assertEqual((result["elt_rows"], result["columns"]), (210816, 36))
            with db.transaction():
                self.assertEqual(db.scalar("SELECT count(*) FROM raw.weather_history"), 210528)
                self.assertEqual(db.scalar("SELECT count(*) FROM raw.weather_json"), 13)
                self.assertEqual(db.scalar("SELECT count(*) FROM raw.weather_history WHERE _source_file IS NULL "
                                           "OR _loaded_at IS NULL"), 0)
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.load_log WHERE run_id=? "
                                           "AND status='SUCCESS' AND size_mb>0 AND source_rows>0", (folder.name,)), 17)
                self.assertEqual(db.scalar("SELECT count(*) FROM meta.weather_quality WHERE run_id=? "
                                           "AND after_violations=0", (folder.name,)), 6)
                self.assertEqual(db.scalar("SELECT before_violations FROM meta.weather_quality "
                                           "WHERE run_id=? AND rule='uniqueness'", (folder.name,)), 2108)
                self.assertEqual(db.scalar("SELECT sum(city_hours) FROM mart.elt_weather_monthly"), 210816)
                wet, heavy, pairs, continuing = db.execute("""
                    SELECT sum(wet_hours), sum(heavy_hours), sum(wet_pairs), sum(continuing_pairs)
                    FROM mart.elt_weather_monthly WHERE month_wib < '2026-01-01'
                """).fetchone()
                self.assertEqual((wet, heavy, pairs), (84322, 1157, 84322))
                # Pair the last December hour with January before filtering the origin month.
                self.assertEqual(continuing, 69715 + db.scalar("""
                    SELECT count(*) FROM mart.elt_weather_features a
                    JOIN mart.elt_weather_features b ON b.city=a.city AND b.time=a.time+interval '1 hour'
                    WHERE a.time='2025-12-31 23:00+07' AND a.precipitation>=0.1 AND b.precipitation>=0.1
                """))
                self.assertEqual(db.scalar("SELECT count(*) FROM mart.elt_weather_features "
                                           "WHERE time::date='2026-01-01' AND "
                                           "(pressure_change_3h IS NULL OR rain_mm_last_3h IS NULL)"), 0)
                self.assertEqual(db.scalar("SELECT count(*) FROM mart.elt_weather_features "
                                           "WHERE is_rain_outlier AND precipitation=3.6"), 0)
            self.assertEqual(counts(db), prior)

            # The same bytes must not create another 210,528 raw rows.
            load_file(db, "replay", "history", ROOT / "data/raw/weather_jabar_historical.csv")
            with db.transaction():
                self.assertEqual(db.scalar("SELECT status FROM meta.load_log WHERE run_id='replay'"), "REUSED")
                self.assertEqual(db.scalar("SELECT count(*) FROM raw.weather_history"), 210528)
            # Force a failure after replacing the mart to exercise transactional rollback.
            failed = [("broken", "mart.elt_weather_features",
                       "DELETE FROM mart.elt_weather_features WHERE time::date='2026-01-01'; SELECT 1/0")]
            from psycopg2.errors import DivisionByZero
            with patch.object(analysis, "statements", return_value=failed), self.assertRaises(DivisionByZero):
                analysis.publish(db, "rollback", DAY, False, root)
            with db.transaction():
                self.assertEqual(db.scalar("SELECT count(*) FROM mart.elt_weather_features"), 210816)
                self.assertEqual(db.scalar("SELECT status FROM meta.transform_log WHERE run_id='rollback'"), "FAILED")
            invalid = root / "invalid.json"
            invalid.write_text("{}")
            with self.assertRaises(ValueError):
                load_file(db, "bad-json", "wilayah", invalid, root=root)
            with db.transaction():
                self.assertEqual(db.scalar("SELECT status FROM meta.load_log WHERE run_id='bad-json'"), "FAILED")
                self.assertEqual(db.scalar("SELECT count(*) FROM raw.weather_json"), 13)

    def test_comparison_checks_shared_dates_keys_values_and_summaries(self):
        # Keep the tiny comparison fixtures independent of the historical tests.
        tables = {f"{lane}.{kind}": f"temp_{lane}_{kind}"
                  for lane in ("etl", "elt") for kind in ("weather_hourly", "city_summary")}
        tables["elt.weather_raw"] = "temp_elt_weather_raw"
        second = FIRST + timedelta(days=1)
        with connect(dsn=self.dsn) as db, patch.dict(POSTGRES_TABLES, tables):
            with db.transaction():
                db.execute("""CREATE TEMP TABLE temp_elt_weather_raw
                              (LIKE public.cuaca_jabar_elt_raw INCLUDING INDEXES)""")
                db.upsert("elt.weather_raw", sample(FIRST))
                for lane in ("etl", "elt"):
                    db.execute(f"""CREATE TEMP TABLE temp_{lane}_weather_hourly
                                   (LIKE public.cuaca_jabar_{lane}_clean INCLUDING INDEXES)""")
                    db.upsert(f"{lane}.weather_hourly", transform(sample(FIRST)))
                    db.execute(f"CREATE TEMP TABLE temp_{lane}_city_summary AS {summary_sql(db, lane)}")
            self.assertTrue(compare(db)["match"])
            self.assertTrue(compare(db, sync_status=True)["synchronized"])
            with db.transaction():
                db.upsert("elt.weather_raw", sample(second))
            self.assertFalse(compare(db, sync_status=True)["synchronized"])
            with db.transaction():
                db.execute("UPDATE temp_etl_city_summary SET jam_hujan_lebat=42 WHERE city='Bogor'")
            report = compare(db)
            self.assertFalse(report["match"])
            self.assertEqual(report["cities"]["by_column"], {"jam_hujan_lebat": 1})
            with db.transaction():
                db.upsert("elt.weather_hourly", transform(sample(second)))
            report = compare(db, sync_status=True)
            self.assertTrue(report["match"])
            self.assertFalse(report["synchronized"])
            self.assertEqual((report["through"], report["expected"]), (FIRST, 288))
            self.assertEqual(report["coverage"]["elt"]["total"], 576)
            self.assertEqual(report["summary_source"], "window")
            with self.assertRaisesRegex(ValueError, "common end"):
                compare(db, second)
            with db.transaction():
                db.execute("UPDATE temp_etl_weather_hourly SET weather_label='test' WHERE city='Bogor'")
            self.assertEqual(compare(db)["hourly"]["by_column"], {"weather_label": 24})
            with db.transaction():
                db.execute("DELETE FROM temp_etl_weather_hourly WHERE city='Bogor'")
            self.assertEqual(compare(db)["hourly"]["only_elt"], 24)
            with db.transaction():
                db.execute("DELETE FROM temp_elt_weather_hourly WHERE city='Bogor' AND time::date=?", (FIRST,))
            report = compare(db)
            self.assertEqual(report["hourly"]["only_elt"], 0)
            self.assertFalse(report["match"])

    def test_elt_history_update_replay_and_rollback(self):
        with connect(dsn=self.dsn) as db:
            with db.transaction():
                etl_before = db.scalar("SELECT COUNT(*) FROM public.cuaca_jabar_etl_clean")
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
                self.assertEqual(db.scalar("SELECT COUNT(*) FROM public.cuaca_jabar_etl_clean"), etl_before)
                db.execute("""UPDATE public.cuaca_jabar_elt_raw SET time='2026-01-01T00:30'
                              WHERE city='Bogor' AND time='2026-01-01T00:00'""")
            with self.assertRaisesRegex(ValueError, "Invalid timestamp"):
                publish(db)
            with db.transaction():
                self.assertEqual(db.scalar("""SELECT COUNT(*) FROM public.cuaca_jabar_elt_clean
                                              WHERE time='2026-01-01 00:30'"""), 0)
                self.assertEqual(db.scalar("SELECT COUNT(*) FROM public.cuaca_jabar_elt_clean"), 210816)

    def test_etl_resume_repairs_replay_and_rollback(self):
        target = "public.cuaca_jabar_etl_clean"
        with connect(dsn=self.dsn) as db:
            elt_before = counts(db)
            self.assertEqual(etl.load_history(db), {
                "inserted": 210528, "updated": 0, "unchanged": 0, "total": 210528,
            })
            with db.transaction():
                db.execute(f"DELETE FROM {target} WHERE city='Bogor' AND time='2024-02-29T12:00'")
            self.assertEqual(etl.load_history(db), {
                "inserted": 1, "updated": 0, "unchanged": 287, "total": 210528,
            })
            clean = transform(sample())
            self.assertEqual(load_batch(db, clean)["inserted"], 288)

        # Simulate a fresh Colab runtime with no local SQLite cache.
        with connect(dsn=self.dsn) as db:
            with patch("src.etl.extract.pd.read_csv", side_effect=AssertionError):
                self.assertIsNone(etl.load_history(db))
            with patch("src.ingestion.incremental.fetch_batch", return_value=sample()):
                replay = transform(extract_update(db, DAY))
            self.assertEqual(load_batch(db, replay)["unchanged"], 288)
            replay.loc[0, "showers"] = 2.0
            with self.assertRaisesRegex(ValueError, "Invalid cleaned data"):
                load_batch(db, replay)
            self.assertEqual(load_batch(db, clean)["unchanged"], 288)
            replay.loc[0, "precipitation"] = 2.0
            self.assertEqual(load_batch(db, replay), {
                "inserted": 0, "updated": 1, "unchanged": 287, "total": 210816,
            })
            tomorrow = DAY + timedelta(days=1)
            with patch("main.fetch_batch", return_value=sample(tomorrow)) as fetch:
                sync_postgres(db, None, "etl", tomorrow, tomorrow)
                fetch.assert_called_once_with(None, tomorrow, tomorrow, pipeline="ETL")
            self.assertEqual(etl.audit(db), 211104)
            self.assertEqual(len(table_coverage(db, "etl.weather_hourly")), 3)
            self.assertEqual(min(update_days(db, DAY + timedelta(days=6), table="etl.weather_hourly")),
                             DAY + timedelta(days=2))
            self.assertEqual(counts(db), elt_before)
