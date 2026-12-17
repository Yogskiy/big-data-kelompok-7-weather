"""Backfill dan sinkronisasi cuaca per jam ke Bronze, Silver, dan Gold."""

import argparse
import logging
import os
from contextlib import closing
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import psycopg2
from psycopg2.extras import execute_values

from ELT_Pipeline import (
    BRONZE_TABLE,
    ENDPOINT,
    GOLD_TABLE,
    HOURLY_VARS,
    KOTA_JABAR,
    REF_WMO_TABLE,
    SILVER_TABLE,
    TIMEZONE,
    buat_http_session,
    gold_select_sql,
    silver_select_sql,
)

FIRST_DAY = date(2026, 1, 1)
BATCH_DAYS = 31
REPLAY_DAYS = 3
BRONZE_COLUMNS = ("city", "time", "latitude", "longitude", "elevation_m", *HOURLY_VARS)
SILVER_COLUMNS = (
    "city", "status_administratif", "region", "latitude", "longitude", "elevation_m",
    "time", "temperature_2m", "relative_humidity_2m", "dew_point_2m", "precipitation",
    "rain", "showers", "precipitation_probability", "surface_pressure", "cloud_cover",
    "visibility", "vapour_pressure_deficit", "wind_speed_10m", "weather_code",
    "weather_label", "soil_temperature_18cm", "soil_temperature_6cm",
    "soil_temperature_0cm", "rain_intensity_category", "vpd_stress_category",
)
GOLD_COLUMNS = (
    "city", "status_administratif", "region", "elevation_m", "total_observasi",
    "suhu_rata2_c", "total_curah_hujan_mm", "hujan_maks_per_jam_mm",
    "jam_hujan_lebat", "vpd_rata2_kpa",
)
OPTIONAL_RAW_FIELDS = {"precipitation", "precipitation_probability", "snowfall", "snow_depth"}
# Kode lain di daftar Open-Meteo yang belum ada pada referensi snapshot 2024–2025.
ADDITIONAL_WMO_LABELS = (
    (48, "Kabut dengan Endapan Es"),
    (56, "Gerimis Beku Ringan"), (57, "Gerimis Beku Lebat"),
    (66, "Hujan Beku Ringan"), (67, "Hujan Beku Lebat"),
    (71, "Salju Ringan"), (73, "Salju Sedang"), (75, "Salju Lebat"),
    (77, "Butiran Salju"), (85, "Hujan Salju Ringan"), (86, "Hujan Salju Lebat"),
    (96, "Badai Petir dengan Hujan Es Ringan"),
    (99, "Badai Petir dengan Hujan Es Lebat"),
)
LOGGER = logging.getLogger(__name__)


def fetch_rows(session, first_day: date, last_day: date) -> list[tuple]:
    start = datetime.combine(first_day, time.min)
    hours = ((last_day - first_day).days + 1) * 24
    timestamps = [(start + timedelta(hours=i)).isoformat(timespec="minutes") for i in range(hours)]
    required_positions = [i for i, name in enumerate(HOURLY_VARS) if name not in OPTIONAL_RAW_FIELDS]
    rows = []

    for city, (latitude, longitude) in KOTA_JABAR.items():
        response = session.get(ENDPOINT, params={
            "latitude": latitude,
            "longitude": longitude,
            "start_date": first_day.isoformat(),
            "end_date": last_day.isoformat(),
            "hourly": ",".join(HOURLY_VARS),
            "timezone": TIMEZONE,
        }, timeout=90)
        response.raise_for_status()
        payload = response.json()
        hourly = payload["hourly"]
        if payload["utc_offset_seconds"] != 7 * 3600 or hourly["time"] != timestamps:
            raise ValueError(f"{city}: jam sumber hilang, ganda, atau di luar periode {first_day} sampai {last_day}")

        location = (payload["latitude"], payload["longitude"], payload["elevation"])
        if None in location:
            raise ValueError(f"{city}: metadata lokasi dari sumber belum lengkap")
        value_rows = zip(*(hourly[column] for column in HOURLY_VARS), strict=True)
        for timestamp, values in zip(timestamps, value_rows, strict=True):
            if any(values[position] is None for position in required_positions):
                raise ValueError(f"{city} {timestamp}: variabel cuaca wajib belum tersedia")
            rows.append((city, timestamp, *location, *values))
    return rows


def upsert_sql(table: str, columns: tuple, keys: tuple, source_sql: str) -> str:
    updates = ", ".join(f"{column} = EXCLUDED.{column}" for column in columns if column not in keys)
    return (
        f"INSERT INTO public.{table} ({', '.join(columns)}) {source_sql} "
        f"ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {updates}"
    )


def prepare_warehouse(conn) -> None:
    with conn, conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(20260101, 11)")
        for table, keys in ((BRONZE_TABLE, ("city", "time")), (SILVER_TABLE, ("city", "time")), (GOLD_TABLE, ("city",))):
            cur.execute(f"CREATE UNIQUE INDEX IF NOT EXISTS ux_{table}_incremental ON public.{table} ({', '.join(keys)})")


def first_missing_day(conn, last_day: date) -> date | None:
    with conn, conn.cursor() as cur:
        cur.execute(f"""
            WITH coverage AS (
                SELECT time::timestamp::date AS day, COUNT(*) AS n
                FROM public.{BRONZE_TABLE}
                WHERE city = ANY(%s) AND time::timestamp >= %s AND time::timestamp < %s
                  AND time::timestamp = date_trunc('hour', time::timestamp)
                GROUP BY 1
                UNION ALL
                SELECT time::date, COUNT(*)
                FROM public.{SILVER_TABLE}
                WHERE city = ANY(%s) AND time >= %s AND time < %s
                  AND time = date_trunc('hour', time)
                GROUP BY 1
            ), complete_days AS (
                SELECT day FROM coverage GROUP BY day HAVING COUNT(*) = 2 AND MIN(n) = %s AND MAX(n) = %s
            )
            SELECT MIN(d.day)::date
            FROM generate_series(%s::date::timestamp, %s::date::timestamp, interval '1 day') AS d(day)
            LEFT JOIN complete_days AS c ON d.day::date = c.day
            WHERE c.day IS NULL
        """, (
            list(KOTA_JABAR), FIRST_DAY, last_day + timedelta(days=1),
            list(KOTA_JABAR), FIRST_DAY, last_day + timedelta(days=1),
            24 * len(KOTA_JABAR), 24 * len(KOTA_JABAR), FIRST_DAY, last_day,
        ))
        return cur.fetchone()[0]


def sync_batch(conn, rows: list[tuple], first_day: date, last_day: date) -> None:
    end = last_day + timedelta(days=1)
    with conn, conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(20260101, 11)")
        cur.execute(f"LOCK TABLE public.{REF_WMO_TABLE} IN SHARE ROW EXCLUSIVE MODE")
        execute_values(cur, f"""
            INSERT INTO public.{REF_WMO_TABLE} (weather_code, weather_label)
            SELECT codes.code, codes.label FROM (VALUES %s) AS codes(code, label)
            WHERE NOT EXISTS (
                SELECT 1 FROM public.{REF_WMO_TABLE} AS w WHERE w.weather_code = codes.code
            )
        """, ADDITIONAL_WMO_LABELS)
        execute_values(cur, upsert_sql(BRONZE_TABLE, BRONZE_COLUMNS, ("city", "time"), "VALUES %s"), rows, page_size=1000)
        cur.execute(upsert_sql(
            SILVER_TABLE, SILVER_COLUMNS, ("city", "time"),
            silver_select_sql(is_postgres=True, incremental=True),
        ), (first_day, end))
        if cur.rowcount != len(rows):
            raise RuntimeError(f"Jumlah baris Silver ({cur.rowcount}) berbeda dari batch Bronze ({len(rows)})")
        cur.execute(f"""
            SELECT COUNT(*) FROM public.{SILVER_TABLE}
            WHERE time >= %s AND time < %s
              AND (region IS NULL OR status_administratif IS NULL OR weather_label IS NULL
                   OR precipitation_probability IS NULL)
        """, (first_day, end))
        if cur.fetchone()[0]:
            raise RuntimeError("Batch Silver memiliki metadata, label WMO, atau probabilitas yang belum terisi")
        cur.execute(upsert_sql(GOLD_TABLE, GOLD_COLUMNS, ("city",), gold_select_sql(incremental=True)))


def sync_period(session, first_day: date, last_day: date, conn=None) -> None:
    while first_day <= last_day:
        end = min(last_day, first_day + timedelta(days=BATCH_DAYS - 1))
        rows = fetch_rows(session, first_day, end)
        if conn is not None:
            sync_batch(conn, rows, first_day, end)
        LOGGER.info("%s sampai %s: %s baris %s", first_day, end, len(rows),
                    "tersimpan di PostgreSQL" if conn is not None else "lolos validasi sumber")
        first_day = end + timedelta(days=1)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-date", type=date.fromisoformat, help="Tanggal awal eksplisit (YYYY-MM-DD)")
    parser.add_argument("--through", type=date.fromisoformat, help="Tanggal akhir inklusif (YYYY-MM-DD)")
    parser.add_argument("--dry-run", action="store_true", help="Validasi API saja. Tentukan kedua tanggal.")
    args = parser.parse_args()
    yesterday = datetime.now(ZoneInfo(TIMEZONE)).date() - timedelta(days=1)
    last_day = args.through or yesterday - timedelta(days=1)

    if not FIRST_DAY <= (args.from_date or FIRST_DAY) <= last_day <= yesterday:
        parser.error("Periode harus dimulai paling awal 2026-01-01 dan berakhir paling lambat kemarin (WIB)")
    if args.dry_run and not (args.from_date and args.through):
        parser.error("--dry-run memerlukan --from-date dan --through")

    with buat_http_session() as session:
        if args.dry_run:
            sync_period(session, args.from_date, last_day)
            return

        dsn = os.environ.get("SUPABASE_DB_URL", "").strip().replace("postgresql+psycopg2://", "postgresql://", 1)
        if not dsn:
            parser.error("Setel SUPABASE_DB_URL pada lingkungan proses")
        with closing(psycopg2.connect(dsn, connect_timeout=15)) as conn:
            prepare_warehouse(conn)
            first_day = args.from_date
            if first_day is None:
                replay_from = max(FIRST_DAY, last_day - timedelta(days=REPLAY_DAYS - 1))
                first_day = min(first_missing_day(conn, last_day) or replay_from, replay_from)
            sync_period(session, first_day, last_day, conn)


if __name__ == "__main__":
    main()
