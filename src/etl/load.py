def load(db, hourly, summary):
    db.upsert("etl.weather_hourly", hourly)
    db.upsert("etl.city_summary", summary, ["city"])
