"""Archive Open-Meteo JSON first, then read the requested hourly values."""

import json
from hashlib import sha256

import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from src.config import ENDPOINT, HOURLY, RAW, TIMEZONE
from src.ingestion.geography import location_reference
from src.ingestion.raw import Extraction


def session():
    retries = Retry(total=5, backoff_factor=2, allowed_methods=["GET"],
                    status_forcelist=[429, 500, 502, 503, 504])
    client = requests.Session()
    client.mount("https://", HTTPAdapter(max_retries=retries))
    return client


def extract_openmeteo(run, client, city, start, end):
    """One response per location and date window. Keep even malformed responses for audit."""
    params = {
        "latitude": city.latitude, "longitude": city.longitude,
        "start_date": start.isoformat(), "end_date": end.isoformat(),
        "hourly": ",".join(HOURLY), "timezone": TIMEZONE,
    }
    path = run.raw / "openmeteo" / run.run_id / f"{city.kode_wilayah}_{start}_{end}.json"
    with run.record("openmeteo", "JSON", path, city=city.city, kode_wilayah=city.kode_wilayah,
                    endpoint=ENDPOINT, params=params) as entry:
        response = client.get(ENDPOINT, params=params, timeout=90)
        content = response.content
        entry.update(http_status=response.status_code, size_bytes=len(content),
                     sha256=sha256(content).hexdigest())
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as stream:
            stream.write(content)
        response.raise_for_status()
        hourly = json.loads(content)["hourly"]
        entry.update(rows=len(hourly["time"]), cols=len(hourly))
    return path


def read_response(path, city):
    """Use the same Python projection for a new download and a verified replay."""
    payload = json.loads(path.read_bytes())
    if payload["utc_offset_seconds"] != 7 * 3600:
        raise ValueError(f"Unexpected timezone for {city}")
    frame = pd.DataFrame(payload["hourly"])
    frame["city"] = city
    frame["latitude"] = payload["latitude"]
    frame["longitude"] = payload["longitude"]
    frame["elevation_m"] = payload["elevation"]
    return frame[RAW]


def fetch_batch(client, start, end, *, pipeline="SHARED"):
    run = Extraction(pipeline)
    locations = location_reference(run.geography())
    frames = []
    for city in locations.itertuples(index=False):
        path = extract_openmeteo(run, client, city, start, end)
        frames.append(read_response(path, city.city))
    return pd.concat(frames, ignore_index=True)
