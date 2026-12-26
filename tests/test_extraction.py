import json
import unittest
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

import pandas as pd
import requests

from src.config import CITIES, HISTORY, ROOT
from src.etl.extract import audit_sources, extract_etl_source1, extract_etl_source2
from src.ingestion.geography import location_reference
from src.ingestion.openmeteo import extract_openmeteo
from src.ingestion.raw import Extraction
from tests.helpers import DAY


class ExtractionTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.run_info = Extraction("ETL", Path(tmp.name))
        self.run_info.raw.mkdir(parents=True)
        self.csv = self.run_info.raw / HISTORY.name
        self.geo = self.run_info.raw / "wilayah_jabar.json"
        self.geo.write_bytes((ROOT / "data/raw/wilayah_jabar.json").read_bytes())
        self.bogor = next(site for site in location_reference(self.geo).itertuples()
                          if site.city == "Bogor")

    def entries(self):
        return [json.loads(line) for line in self.run_info.log.read_text().splitlines()]

    def test_bundled_examples_match_raw_files(self):
        directory = ROOT / "logs/examples"
        entries = []
        for log in ("sources.jsonl", "openmeteo.jsonl"):
            for line in (directory / log).read_text(encoding="utf-8").splitlines():
                row = json.loads(line)
                content = (ROOT / row["file"]).read_bytes()
                self.assertEqual(len(content), row["size_bytes"])
                self.assertEqual(sha256(content).hexdigest(), row["sha256"])
                if row["source"] == "openmeteo":
                    hourly = json.loads(content)["hourly"]
                    self.assertEqual((row["rows"], row["cols"]), (len(hourly["time"]), len(hourly)))
                    entries.append(row)
        self.assertEqual(sum(row["rows"] for row in entries), 288)
        self.assertEqual({row["city"]: row["kode_wilayah"] for row in entries},
                         location_reference(self.geo).set_index("city").kode_wilayah.to_dict())

    def test_original_files_preserved_and_profiled_before_cleaning(self):
        content = b'city,value\r\n"Bogor",\r\n"Bogor",\r\nGarut,0001\r\n'
        self.csv.write_bytes(content)
        self.assertEqual(extract_etl_source1(self.run_info).read_bytes(), content)
        self.assertEqual(extract_etl_source2(self.run_info).read_bytes(), self.geo.read_bytes())
        history, geo = self.entries()
        self.assertEqual((history["rows"], history["cols"], history["format"]), (3, 2, "CSV"))
        self.assertEqual((geo["rows"], geo["cols"], geo["format"]), (27, 2, "JSON"))
        for row in (history, geo):
            data = (self.run_info.root / row["file"]).read_bytes()
            self.assertEqual(row["sha256"], sha256(data).hexdigest())
            self.assertEqual(row["size_mb"], len(data) / 1_000_000)
            self.assertEqual(row["status"], "SUCCESS")
            self.assertEqual(row["run_id"], self.run_info.run_id)
            self.assertGreaterEqual(row["duration_s"], 0)

    def test_geographic_join_retains_city_hours_and_distinguishes_same_names(self):
        pd.concat([CITIES[["city"]]] * 2).to_csv(self.csv, index=False)
        result = pd.read_csv(audit_sources(self.run_info), dtype={"kode_wilayah": str})
        self.assertEqual(result.kode_wilayah.nunique(), 12)
        self.assertTrue((result.city_hours == 2).all())
        codes = result.set_index("city").kode_wilayah
        self.assertEqual(codes["Bogor"], "32.71")
        self.assertEqual(codes["Cianjur"], "32.03")
        self.assertEqual(codes["Bandung"], "32.73")

    def test_missing_and_duplicate_reference_fail_closed(self):
        payload = json.loads(self.geo.read_bytes())
        payload["data"].append(payload["data"][0])
        self.geo.write_text(json.dumps(payload))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            location_reference(self.geo)
        payload["data"] = payload["data"][:-2]
        self.geo.write_text(json.dumps(payload))
        with self.assertRaisesRegex(ValueError, "Kota Banjar"):
            location_reference(self.geo)

    def test_raw_response_and_metadata_survive_repeated_requests(self):
        client = Mock()
        response = client.get.return_value
        response.status_code = 200
        response.content = b'{ "hourly": {"time":["x"],"rain":[null]}, "extra": 3 }\n'
        first = extract_openmeteo(self.run_info, client, self.bogor, DAY, DAY)
        original = response.content
        response.content = original.replace(b"null", b"1.0")
        replay = Extraction("ETL", self.run_info.root)
        second = extract_openmeteo(replay, client, self.bogor, DAY, DAY)
        self.assertNotEqual(first, second)
        self.assertEqual(first.read_bytes(), original)
        self.assertEqual(second.read_bytes(), response.content)
        row, = self.entries()
        self.assertEqual(row["params"], client.get.call_args.kwargs["params"])
        self.assertEqual((row["rows"], row["cols"], row["kode_wilayah"]), (1, 2, "32.71"))
        self.assertEqual(row["sha256"], sha256(original).hexdigest())

    def test_failure_logging_preserves_evidence_and_omits_exception_details(self):
        client = Mock()
        client.get.return_value.status_code = 200
        client.get.return_value.content = b"invalid json"
        with self.assertRaises(json.JSONDecodeError):
            extract_openmeteo(self.run_info, client, self.bogor, DAY, DAY)
        client.get.side_effect = requests.Timeout("sensitive message")
        with self.assertRaises(requests.Timeout):
            extract_openmeteo(self.run_info, client, self.bogor, DAY, DAY)
        with self.assertRaises(FileNotFoundError):
            extract_etl_source1(self.run_info)
        rows = self.entries()
        self.assertTrue(all(row["status"] == "FAILED" for row in rows))
        self.assertEqual([r["message"] for r in rows], ["JSONDecodeError", "Timeout", "FileNotFoundError"])
        self.assertNotIn("sensitive", self.run_info.log.read_text())
        self.assertEqual((self.run_info.root / rows[0]["file"]).read_bytes(), b"invalid json")
