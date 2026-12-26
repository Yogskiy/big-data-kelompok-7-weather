"""Capture source evidence before selecting dates, joining or cleaning values."""

import csv
import json
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import file_digest, sha256
from time import perf_counter
from uuid import uuid4

from src.config import HISTORY, ROOT


class Extraction:
    """One log per extraction batch. The bundled files already live in data/raw."""

    def __init__(self, pipeline, root=None):
        self.pipeline = pipeline
        self.root = ROOT if root is None else root
        self.raw = self.root / "data/raw"
        self.run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ-") + uuid4().hex[:12]
        self.log = self.root / "logs/extract" / (self.run_id + ".jsonl")

    @contextmanager
    def record(self, source, fmt, path, **details):
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "run_id": self.run_id, "pipeline": self.pipeline, "stage": "extract",
            "source": source, "format": fmt, "file": path.relative_to(self.root).as_posix(),
            "rows": None, "cols": None, "size_bytes": None, "size_mb": None,
            "status": "SUCCESS", "message": "", **details,
        }
        self.log.parent.mkdir(parents=True, exist_ok=True)
        start = perf_counter()
        try:
            yield entry
        except Exception as exc:
            # Exception text can contain URLs or credentials.
            entry.update(status="FAILED", message=type(exc).__name__)
            raise
        finally:
            entry["duration_s"] = round(perf_counter() - start, 6)
            if entry["size_bytes"] is not None:
                entry["size_mb"] = entry["size_bytes"] / 1_000_000
            with self.log.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps(entry, ensure_ascii=False) + "\n")

    def history(self):
        path = self.raw / HISTORY.name
        with self.record("weather_history", "CSV", path) as entry:
            entry["size_bytes"] = path.stat().st_size
            with path.open("rb") as stream:
                entry["sha256"] = file_digest(stream, "sha256").hexdigest()
            with path.open(encoding="utf-8", newline="") as stream:
                reader = csv.reader(stream, strict=True)
                entry["cols"] = len(next(reader))
                entry["rows"] = sum(1 for _ in reader)
        return path

    def geography(self):
        path = self.raw / "wilayah_jabar.json"
        with self.record("wilayah_jabar", "JSON", path) as entry:
            content = path.read_bytes()
            entry.update(size_bytes=len(content), sha256=sha256(content).hexdigest())
            rows = json.loads(content)["data"]
            entry.update(rows=len(rows), cols=len(rows[0]))
        return path
