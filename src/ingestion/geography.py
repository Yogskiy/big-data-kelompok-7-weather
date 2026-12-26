"""Resolve administrative codes separately from raw extraction."""

import json

import pandas as pd

from src.config import CITIES


def location_reference(path, cities=CITIES):
    records = json.loads(path.read_bytes())["data"]
    regions = pd.DataFrame(records, columns=["code", "name"])
    if (regions.isna().any().any() or not regions["code"].is_unique
            or not regions["name"].is_unique
            or not regions["code"].str.fullmatch(r"32\.\d{2}", na=False).all()):
        raise ValueError("Invalid or duplicate West Java administrative codes or names")
    # Bogor, Bandung and others have separate Kota and Kabupaten codes.
    sites = cities.assign(name=cities.status_administratif + " " + cities.city)
    result = sites.merge(regions, on="name", how="left", validate="one_to_one")
    missing = result.loc[result.code.isna(), "name"].tolist()
    if missing or not result.city.is_unique:
        raise ValueError(f"Missing or ambiguous weather locations: {missing}")
    return result.rename(columns={"code": "kode_wilayah", "name": "nama_wilayah"})
