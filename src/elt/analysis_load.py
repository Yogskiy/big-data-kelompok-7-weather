"""Land original CSV fields and JSON documents. SQL owns all weather transformations."""

import io
import json
from hashlib import sha256
from time import perf_counter

from src.config import CITIES, CODES, MEDIANS, RAW, ROOT

FILES = {
    "history": ("raw.weather_history", RAW),
    "cities": ("raw.weather_sites", list(CITIES.columns)),
    "codes": ("raw.weather_codes", list(CODES.columns)),
    "medians": ("raw.weather_medians", list(MEDIANS.columns)),
    "wilayah": ("raw.weather_json", ["payload"]),
    "openmeteo": ("raw.weather_json", ["payload"]),
}


def sources(run):
    yield "history", run.history()
    yield "wilayah", run.geography()
    for source, file in (("cities", "cities.csv"), ("codes", "weather_codes.csv"),
                         ("medians", "precipitation_medians.csv")):
        yield source, run.root / "config" / file


def load_file(db, run_id, source, path, *, site_code=None, root=ROOT):
    """One transaction per source. Reuse a committed snapshot on a byte-identical replay."""
    table, fields = FILES[source]
    fmt = "JSON" if fields == ["payload"] else "CSV"
    filename = path.relative_to(root).as_posix()
    started = perf_counter()
    content = path.read_bytes()
    digest = sha256(content).hexdigest()
    rows, stored, cols, types = None, 0, len(fields), {}

    def receipt(status, message=None):
        db.execute("""
            INSERT INTO meta.load_log
              (run_id,table_name,source_file,source,format,sha256,site_code,source_rows,
               source_cols,stored_rows,size_bytes,column_types,duration_s,status,message)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)
        """, (run_id, table, filename, source, fmt, digest, site_code, rows, cols, stored,
              len(content), json.dumps(types), perf_counter() - started, status, message))

    try:
        with db.transaction():
            types = dict(db.execute("""
                SELECT attname, format_type(atttypid, atttypmod) FROM pg_attribute
                WHERE attrelid = ?::regclass AND attnum > 0 AND NOT attisdropped
            """, (table,)).fetchall())
            db.execute("SELECT set_config('weather.snapshot', ?, true), "
                       "set_config('weather.source_file', ?, true)", (digest, filename))
            stored = db.scalar(f"SELECT count(*) FROM {table} WHERE _snapshot=?", (digest,))
            reused = stored > 0
            if not reused:
                if fmt == "CSV":
                    with db.conn.cursor() as cursor:
                        cursor.copy_expert(f"COPY {table} ({', '.join(fields)}) FROM STDIN "
                                           "WITH (FORMAT csv, HEADER MATCH, ENCODING 'UTF8')", io.BytesIO(content))
                        stored = cursor.rowcount
                else:
                    stored = db.execute(f"INSERT INTO {table} (payload) VALUES (?::json)",
                                        (content.decode("utf-8"),)).rowcount
            if fmt == "CSV":
                rows = stored
            else:
                counts = ("json_array_length(payload->'data'), "
                          "(SELECT count(*) FROM json_object_keys(payload->'data'->0))"
                          if source == "wilayah" else
                          "json_array_length(payload->'hourly'->'time'), "
                          "(SELECT count(*) FROM json_object_keys(payload->'hourly'))")
                rows, cols = db.execute(f"SELECT {counts} FROM {table} WHERE _snapshot=?", (digest,)).fetchone()
            if not rows or not cols:
                raise ValueError(f"Missing source records in {filename}")
            receipt("REUSED" if reused else "SUCCESS")
    except Exception as exc:
        stored = 0
        with db.transaction():
            receipt("FAILED", type(exc).__name__)
        raise


def api_files(log_path, root=ROOT):
    """Replay a Phase 12 extraction without trusting arbitrary paths from the log."""
    for line in log_path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        if row["source"] != "openmeteo":
            continue
        path = (root / row["file"]).resolve()
        params = row["params"]
        expected = f"{row['kode_wilayah']}_{params['start_date']}_{params['end_date']}.json"
        if (row["status"] != "SUCCESS" or not path.is_relative_to((root / "data/raw/openmeteo").resolve())
                or path.name != expected or sha256(path.read_bytes()).hexdigest() != row["sha256"]):
            raise ValueError("Invalid Open-Meteo extraction record")
        yield row["kode_wilayah"], path
