from src.config import RAW


def extract_sql(db):
    return f"""
        SELECT {', '.join('r.' + col for col in RAW)}
        FROM {db.name('source.weather_raw')} r
        JOIN {db.name('source.pending')} p ON p.day = substr(r.time, 1, 10)
        WHERE p.lane = 'elt'
    """
