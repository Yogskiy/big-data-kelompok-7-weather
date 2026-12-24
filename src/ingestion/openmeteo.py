"""Fetch the same locations and hourly fields using Open-Meteo's default model selection."""

import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from src.config import CITIES, ENDPOINT, HOURLY, RAW, TIMEZONE


def session():
    retries = Retry(total=5, backoff_factor=2, allowed_methods=["GET"],
                    status_forcelist=[429, 500, 502, 503, 504])
    client = requests.Session()
    client.mount("https://", HTTPAdapter(max_retries=retries))
    return client


def fetch_batch(client, start, end):
    frames = []
    for city in CITIES.itertuples(index=False):
        response = client.get(ENDPOINT, params={
            "latitude": city.latitude, "longitude": city.longitude,
            "start_date": start.isoformat(), "end_date": end.isoformat(),
            "hourly": ",".join(HOURLY), "timezone": TIMEZONE,
        }, timeout=90)
        response.raise_for_status()
        payload = response.json()
        if payload["utc_offset_seconds"] != 7 * 3600:
            raise ValueError(f"Unexpected timezone for {city.city}")
        frame = pd.DataFrame(payload["hourly"])
        frame["city"] = city.city
        frame["latitude"] = payload["latitude"]
        frame["longitude"] = payload["longitude"]
        frame["elevation_m"] = payload["elevation"]
        frames.append(frame[RAW])
    return pd.concat(frames, ignore_index=True)
