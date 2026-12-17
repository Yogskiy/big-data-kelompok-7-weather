"""
ELT Pipeline - Analisis dan Prediksi Pola Cuaca Jawa Barat
Kelompok 7 - Big Data Engineering (Tugas Minggu 11)
Anggota:
  1. Hilarius Yoga Baskoro (101032300159)
  2. Wildan Janitra Ramadhan (101032300140)

Deskripsi:
Pipeline ELT (Extract -> Load -> Transform) otomatis untuk data deret waktu cuaca per jam
(2024-2025) dari 12 kota/kabupaten Jawa Barat.
Berbeda dengan ETL (Minggu 10), pada arsitektur ELT:
  1. EXTRACT  : Mengambil 210.528 baris x 23 kolom mentah tanpa cleaning/transformasi.
  2. LOAD     : Memuat raw data apa adanya ke lapisan Bronze (`cuaca_jabar_bronze_raw`)
                di Target Storage (Supabase PostgreSQL / SQLite Replica) + `raw_dataset.csv`.
  3. TRANSFORM: Mengeksekusi inspeksi, pembersihan, rekonsiliasi fisika, imputasi median
                terstratifikasi via SQL Window Functions, integrasi metadata, dan agregasi
                SEPENUHNYA DI DALAM TARGET STORAGE menghasilkan lapisan Silver
                (`cuaca_jabar_silver_clean`) dan Gold (`cuaca_jabar_gold_city_summary`),
                sementara tabel raw tetap dipertahankan utuh.
"""

import argparse
import io
import logging
import os
import sys
import time
from pathlib import Path
from typing import Any, Dict, Tuple

import pandas as pd
import requests
import sqlalchemy as sa
from requests.adapters import HTTPAdapter
from sqlalchemy import create_engine, text
from urllib3.util.retry import Retry

# Konfigurasi Logging Terstruktur
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | [%(levelname)s] | %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger("ELT_Cuaca_Jabar_Kelompok7")

# Deteksi root direktori proyek
CWD = Path.cwd()
if (CWD / "cuaca-jabar").exists():
    ROOT_DIR = CWD
elif (CWD.parent / "cuaca-jabar").exists():
    ROOT_DIR = CWD.parent
elif (CWD.parent.parent / "cuaca-jabar").exists():
    ROOT_DIR = CWD.parent.parent
else:
    ROOT_DIR = CWD

RAW_DIR = ROOT_DIR / "cuaca-jabar" / "01_data_mentah"
M11_DATA_DIR = ROOT_DIR / "Tugas_Minggu11_Kelompok7" / "Dataset"
M11_DATA_DIR.mkdir(parents=True, exist_ok=True)

# Konstanta Sumber Data Open-Meteo
ENDPOINT = "https://historical-forecast-api.open-meteo.com/v1/forecast"
START_DATE = "2024-01-01"
END_DATE = "2025-12-31"
TIMEZONE = "Asia/Jakarta"

KOTA_JABAR = {
    "Bandung": (-6.9175, 107.6191),
    "Banjar": (-7.3700, 108.5342),
    "Bekasi": (-6.2383, 106.9756),
    "Bogor": (-6.5950, 106.8166),
    "Cianjur": (-6.8201, 107.1423),
    "Cimahi": (-6.8722, 107.5425),
    "Cirebon": (-6.7320, 108.5523),
    "Depok": (-6.4025, 106.7942),
    "Garut": (-7.2145, 107.9087),
    "Purwakarta": (-6.5569, 107.4433),
    "Sukabumi": (-6.9277, 106.9300),
    "Tasikmalaya": (-7.3274, 108.2207),
}

HOURLY_VARS = [
    "temperature_2m", "relative_humidity_2m", "dew_point_2m",
    "precipitation", "rain", "showers", "snowfall", "snow_depth",
    "precipitation_probability", "surface_pressure", "cloud_cover",
    "visibility", "vapour_pressure_deficit", "wind_speed_10m",
    "weather_code", "soil_temperature_18cm", "soil_temperature_6cm",
    "soil_temperature_0cm",
]

METADATA_KOTA = pd.DataFrame([
    ("Bandung", "Kota", "Bandung Raya"),
    ("Cimahi", "Kota", "Bandung Raya"),
    ("Bogor", "Kota", "Bodebek"),
    ("Depok", "Kota", "Bodebek"),
    ("Bekasi", "Kota", "Bodebek"),
    ("Cirebon", "Kota", "Pantura"),
    ("Sukabumi", "Kota", "Jawa Barat Selatan"),
    ("Cianjur", "Kabupaten", "Jawa Barat Tengah"),
    ("Tasikmalaya", "Kota", "Priangan Timur"),
    ("Banjar", "Kota", "Priangan Timur"),
    ("Garut", "Kabupaten", "Priangan Timur"),
    ("Purwakarta", "Kabupaten", "Purwasuka"),
], columns=["city", "status_administratif", "region"])

WMO_DF = pd.DataFrame([
    (0, "Cerah (Clear sky)"),
    (1, "Cerah Berawan (Mainly clear)"),
    (2, "Berawan Sebagian (Partly cloudy)"),
    (3, "Berawan Tebal (Overcast)"),
    (45, "Kabut (Fog)"),
    (51, "Gerimis Ringan (Light drizzle)"),
    (53, "Gerimis Sedang (Moderate drizzle)"),
    (55, "Gerimis Lebat (Dense drizzle)"),
    (61, "Hujan Ringan (Slight rain)"),
    (63, "Hujan Sedang (Moderate rain)"),
    (65, "Hujan Lebat (Heavy rain)"),
    (80, "Hujan Konvektif Ringan (Slight rain showers)"),
    (81, "Hujan Konvektif Sedang (Moderate rain showers)"),
    (82, "Hujan Konvektif Sangat Lebat (Violent rain showers)"),
    (95, "Badai Petir (Thunderstorm)"),
], columns=["weather_code", "weather_label"])

SUPABASE_DB_URL = os.environ.get("SUPABASE_DB_URL", "").strip()
LOCAL_REPLICA_DB = M11_DATA_DIR / "cuaca_jabar_elt_replica.db"

BRONZE_TABLE = "cuaca_jabar_bronze_raw"
SILVER_TABLE = "cuaca_jabar_silver_clean"
GOLD_TABLE = "cuaca_jabar_gold_city_summary"
REF_KOTA_TABLE = "ref_metadata_kota_jabar"
REF_WMO_TABLE = "ref_wmo_weather_codes"


# ============================================================================
# 1. EXTRACT (DATA MENTAH APA ADANYA TANPA CLEANING/TRANSFORMASI)
# ============================================================================
def buat_http_session(total_retry: int = 5) -> requests.Session:
    """Membangun sesi HTTP dengan exponential backoff retry untuk ketahanan rate limit."""
    retry = Retry(
        total=total_retry,
        backoff_factor=2,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET"],
    )
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=retry))
    return session


def extract_raw_weather_data(raw_dir: Path = RAW_DIR, force_api: bool = False) -> pd.DataFrame:
    """
    Tahap 1 ELT (EXTRACT): Mengambil data mentah 12 kota Jawa Barat dari Open-Meteo API / Checkpoint.
    Mengembalikan pd.DataFrame mentah apa adanya (210.528 baris x 23 kolom) tanpa modifikasi nilai.
    """
    logger.info("Proses Extract dimulai: Mengambil data mentah 12 kota Jawa Barat tanpa transformasi...")
    session = buat_http_session()
    potongan_df = []

    for idx, (nama_kota, (lat, lon)) in enumerate(sorted(KOTA_JABAR.items()), start=1):
        file_checkpoint = raw_dir / f"{nama_kota.lower()}_2024_2025.csv"

        if file_checkpoint.exists() and not force_api:
            df_kota = pd.read_csv(file_checkpoint)
            sumber_str = file_checkpoint.name
        else:
            params = {
                "latitude": lat,
                "longitude": lon,
                "start_date": START_DATE,
                "end_date": END_DATE,
                "hourly": ",".join(HOURLY_VARS),
                "timezone": TIMEZONE,
            }
            resp = session.get(ENDPOINT, params=params, timeout=120)
            resp.raise_for_status()
            payload = resp.json()
            df_kota = pd.DataFrame(payload["hourly"])
            df_kota.insert(0, "city", nama_kota)
            df_kota["latitude"] = payload["latitude"]
            df_kota["longitude"] = payload["longitude"]
            df_kota["elevation_m"] = payload["elevation"]
            file_checkpoint.parent.mkdir(parents=True, exist_ok=True)
            df_kota.to_csv(file_checkpoint, index=False)
            sumber_str = "Open-Meteo API"
            time.sleep(2)

        potongan_df.append(df_kota)
        logger.info(f"  [{idx:2d}/12] {nama_kota:<12} -> {df_kota.shape[0]:,} baris x {df_kota.shape[1]} kolom (Sumber: {sumber_str})")

    df_raw = pd.concat(potongan_df, ignore_index=True)
    logger.info(
        f"Data mentah berhasil diekstraksi: {df_raw.shape[0]:,} baris x {df_raw.shape[1]} kolom "
        f"(Missing values: {df_raw.isna().sum().sum():,} NaN — dipertahankan utuh untuk Load)."
    )
    return df_raw


# ============================================================================
# 2. LOAD RAW DATA (MEMUAT DATA MENTAH KE TARGET STORAGE)
# ============================================================================
def get_storage_engine(supabase_url: str = SUPABASE_DB_URL) -> Tuple[sa.engine.Engine, str, bool]:
    """Menyiapkan koneksi SQLAlchemy ke Supabase PostgreSQL atau SQLite Replica Lokal."""
    if supabase_url:
        if supabase_url.startswith("postgres://"):
            supabase_url = supabase_url.replace("postgres://", "postgresql+psycopg2://", 1)
        elif supabase_url.startswith("postgresql://") and "+psycopg2" not in supabase_url:
            supabase_url = supabase_url.replace("postgresql://", "postgresql+psycopg2://", 1)
        engine = create_engine(supabase_url, pool_pre_ping=True)
        return engine, "Supabase Cloud Managed PostgreSQL", True

    sqlite_uri = f"sqlite:///{LOCAL_REPLICA_DB.as_posix()}"
    engine = create_engine(sqlite_uri)
    return engine, "SQLite Local Replica / Supabase-Compatible Schema", False


def _copy_to_postgres(df: pd.DataFrame, table_name: str, engine: sa.engine.Engine) -> None:
    """Memuat DataFrame besar ke PostgreSQL menggunakan native COPY FROM STDIN agar super cepat."""
    with engine.begin() as conn:
        conn.execute(text(f"DROP TABLE IF EXISTS {table_name} CASCADE;"))
    df.head(0).to_sql(name=table_name, con=engine, if_exists="replace", index=False)

    buf = io.StringIO()
    df.to_csv(buf, index=False, header=True, na_rep="")
    buf.seek(0)

    raw_conn = engine.raw_connection()
    try:
        with raw_conn.cursor() as cur:
            cur.copy_expert(
                f"COPY {table_name} FROM STDIN WITH (FORMAT CSV, HEADER TRUE, NULL '')",
                buf,
            )
        raw_conn.commit()
    finally:
        raw_conn.close()


def load_raw_to_storage(
    df_raw: pd.DataFrame,
    supabase_url: str = SUPABASE_DB_URL,
    data_dir: Path = M11_DATA_DIR,
) -> Dict[str, Any]:
    """
    Tahap 2 ELT (LOAD): Memuat data mentah apa adanya (tanpa cleaning/transformasi)
    ke lapisan Bronze (`cuaca_jabar_bronze_raw`) serta tabel referensi di Target Storage,
    lalu menyimpannya ke `raw_dataset.csv` dan melakukan read-back verification.
    """
    logger.info("Proses Load Raw Data dimulai: Menyiapkan koneksi Target Storage...")
    engine, mode_storage, is_postgres = get_storage_engine(supabase_url)
    logger.info(f"  [Koneksi] Terhubung ke Target Storage SQL ({mode_storage}).")

    # 1. Muat tabel raw apa adanya ke lapisan Bronze
    if is_postgres:
        _copy_to_postgres(df_raw, BRONZE_TABLE, engine)
    else:
        df_raw.to_sql(name=BRONZE_TABLE, con=engine, if_exists="replace", index=False, chunksize=5000)

    with engine.begin() as conn:
        conn.execute(text(f"CREATE INDEX IF NOT EXISTS idx_bronze_city_time ON {BRONZE_TABLE} (city, time);"))
    logger.info(
        f"  [Load Raw 1/3] Tabel '{BRONZE_TABLE}' berhasil dimuat apa adanya: "
        f"{len(df_raw):,} baris x {df_raw.shape[1]} kolom."
    )

    # 2. Muat tabel referensi agar proses Transform join berjalan 100% di dalam storage
    METADATA_KOTA.to_sql(name=REF_KOTA_TABLE, con=engine, if_exists="replace", index=False)
    WMO_DF.to_sql(name=REF_WMO_TABLE, con=engine, if_exists="replace", index=False)
    logger.info(
        f"  [Load Raw 2/3] Tabel referensi '{REF_KOTA_TABLE}' (12 baris) & '{REF_WMO_TABLE}' (15 baris) dimuat."
    )

    # 3. Simpan berkas raw_dataset.csv sebagai artefak dataset mentah Tugas Minggu 11
    raw_csv_path = data_dir / "raw_dataset.csv"
    df_raw.to_csv(raw_csv_path, index=False)
    raw_mb = raw_csv_path.stat().st_size / 1_048_576
    logger.info(f"  [Load Raw 3/3] Berkas 'raw_dataset.csv' berhasil disimpan ({raw_mb:.1f} MB).")

    # 4. Read-Back Verification langsung dari Target Storage
    with engine.connect() as conn:
        rb = conn.execute(text(f"""
            SELECT
                COUNT(*) AS total_rows,
                SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END) AS null_prob,
                SUM(precipitation) AS raw_precip_sum
            FROM {BRONZE_TABLE}
        """)).mappings().first()

    logger.info(
        f"  [Read-Back Raw] Terbaca kembali dari '{BRONZE_TABLE}': {int(rb['total_rows']):,} baris, "
        f"{int(rb['null_prob']):,} NaN dipertahankan, sum(precip)={float(rb['raw_precip_sum']):,.2f} mm."
    )

    return {
        "engine": engine,
        "mode_storage": mode_storage,
        "is_postgres": is_postgres,
        "raw_csv_path": raw_csv_path,
        "raw_rows_loaded": int(rb["total_rows"]),
        "raw_null_count": int(rb["null_prob"]),
    }


# ============================================================================
# 3. TRANSFORM IN-STORAGE (INSPEKSI, CLEANING, ENRICHMENT & AGREGASI DI DB)
# ============================================================================
def inspect_raw_in_storage(engine: sa.engine.Engine) -> Dict[str, Any]:
    """Tahap 3a ELT (Data Inspection): Mengaudit kualitas raw data langsung di dalam Target Storage via SQL."""
    logger.info(f"  [Inspect In-DB] Menginspeksi permasalahan pada tabel '{BRONZE_TABLE}' via SQL...")
    with engine.connect() as conn:
        stats = conn.execute(text(f"""
            SELECT
                COUNT(*) AS total_rows,
                SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END) AS null_prob_rows,
                SUM(CASE WHEN ABS(precipitation - (rain + showers)) > 0.05 THEN 1 ELSE 0 END) AS inconsistent_precip_rows,
                SUM(CASE WHEN precipitation = 0.0 AND showers > 0.0 THEN 1 ELSE 0 END) AS zero_precip_with_showers,
                SUM(CASE WHEN dew_point_2m > temperature_2m + 0.0001 THEN 1 ELSE 0 END) AS invalid_dew_rows,
                COUNT(DISTINCT snowfall) AS distinct_snowfall,
                COUNT(DISTINCT snow_depth) AS distinct_snow_depth,
                SUM(precipitation) AS raw_precip_sum
            FROM {BRONZE_TABLE}
        """)).mappings().first()

        dup_cnt = conn.execute(text(f"""
            SELECT COUNT(*) FROM (
                SELECT city, time FROM {BRONZE_TABLE} GROUP BY city, time HAVING COUNT(*) > 1
            ) d
        """)).scalar()

    result = {k: (int(v) if k != "raw_precip_sum" else float(v)) for k, v in stats.items()}
    result["duplicate_key_rows"] = int(dup_cnt)

    logger.info(
        f"  [Inspect In-DB] Ditemukan: {result['null_prob_rows']:,} NaN prob | "
        f"{result['inconsistent_precip_rows']:,} inkonsistensi hujan | "
        f"{result['invalid_dew_rows']} anomali dew_point | "
        f"snowfall/snow_depth nunique=({result['distinct_snowfall']},{result['distinct_snow_depth']}) | "
        f"{result['duplicate_key_rows']} duplikat."
    )
    return result


def _copy_from_postgres_to_csv(table_name: str, time_col_expr: str, cols_sql: str, out_path: Path, engine: sa.engine.Engine) -> None:
    """Mengekspor tabel besar dari PostgreSQL ke CSV menggunakan native COPY TO STDOUT."""
    raw_conn = engine.raw_connection()
    try:
        with raw_conn.cursor() as cur, open(out_path, "w", encoding="utf-8", newline="") as f:
            copy_sql = (
                f"COPY (SELECT {cols_sql} FROM {table_name} ORDER BY city, {time_col_expr}) "
                f"TO STDOUT WITH (FORMAT CSV, HEADER TRUE)"
            )
            cur.copy_expert(copy_sql, f)
    finally:
        raw_conn.close()


def silver_select_sql(is_postgres: bool, *, incremental: bool = False) -> str:
    time_expr = "CAST(b.time AS TIMESTAMP)" if is_postgres else "b.time"
    schema = "public." if incremental else ""
    window_filter = f"WHERE {time_expr} >= %s AND {time_expr} < %s" if incremental else ""

    return f"""
    WITH base AS (
        SELECT
            r.city,
            r.latitude,
            r.longitude,
            r.elevation_m,
            r.time,
            r.temperature_2m,
            r.relative_humidity_2m,
            CASE
                WHEN r.dew_point_2m > r.temperature_2m THEN r.temperature_2m
                ELSE r.dew_point_2m
            END AS dew_point_2m_clean,
            CAST(ROUND(CAST((r.rain + r.showers) AS NUMERIC), 2) AS DOUBLE PRECISION) AS precipitation_clean,
            r.rain,
            r.showers,
            r.precipitation_probability,
            CASE
                WHEN ROUND(CAST((r.rain + r.showers) AS NUMERIC), 2) > 0.0 THEN 1
                ELSE 0
            END AS is_raining,
            r.surface_pressure,
            r.cloud_cover,
            r.visibility,
            r.vapour_pressure_deficit,
            r.wind_speed_10m,
            r.weather_code,
            r.soil_temperature_18cm,
            r.soil_temperature_6cm,
            r.soil_temperature_0cm
        FROM {schema}{BRONZE_TABLE} r
    ),
    ordered_probs AS (
        SELECT
            weather_code,
            is_raining,
            precipitation_probability,
            ROW_NUMBER() OVER (
                PARTITION BY weather_code, is_raining
                ORDER BY precipitation_probability
            ) AS rn,
            COUNT(*) OVER (
                PARTITION BY weather_code, is_raining
            ) AS cnt
        FROM base
        WHERE precipitation_probability IS NOT NULL
    ),
    medians AS (
        SELECT
            weather_code,
            is_raining,
            CAST(ROUND(CAST(AVG(precipitation_probability) AS NUMERIC), 1) AS DOUBLE PRECISION) AS median_prob
        FROM ordered_probs
        WHERE rn IN ((cnt + 1) / 2, (cnt + 2) / 2)
        GROUP BY weather_code, is_raining
    )
    SELECT
        b.city,
        mk.status_administratif,
        mk.region,
        b.latitude,
        b.longitude,
        b.elevation_m,
        {time_expr} AS time,
        b.temperature_2m,
        b.relative_humidity_2m,
        b.dew_point_2m_clean AS dew_point_2m,
        b.precipitation_clean AS precipitation,
        b.rain,
        b.showers,
        COALESCE(b.precipitation_probability, m.median_prob, 0.0) AS precipitation_probability,
        b.surface_pressure,
        b.cloud_cover,
        b.visibility,
        b.vapour_pressure_deficit,
        b.wind_speed_10m,
        b.weather_code,
        w.weather_label,
        b.soil_temperature_18cm,
        b.soil_temperature_6cm,
        b.soil_temperature_0cm,
        CASE
            WHEN b.precipitation_clean = 0.0 THEN 'Tidak Hujan (0 mm)'
            WHEN b.precipitation_clean <= 5.0 THEN 'Hujan Ringan (0.1-5 mm)'
            WHEN b.precipitation_clean <= 10.0 THEN 'Hujan Sedang (5.1-10 mm)'
            WHEN b.precipitation_clean <= 20.0 THEN 'Hujan Lebat (10.1-20 mm)'
            ELSE 'Hujan Sangat Lebat (>20 mm)'
        END AS rain_intensity_category,
        CASE
            WHEN b.vapour_pressure_deficit < 0.4 THEN 'Rendah / Risiko Jamur (<0.4 kPa)'
            WHEN b.vapour_pressure_deficit <= 1.2 THEN 'Optimal Transpirasi (0.4-1.2 kPa)'
            WHEN b.vapour_pressure_deficit <= 2.0 THEN 'Stres Air Sedang (1.2-2.0 kPa)'
            ELSE 'Stres Air Tinggi (>2.0 kPa)'
        END AS vpd_stress_category
    FROM base b
    LEFT JOIN {schema}{REF_KOTA_TABLE} mk ON b.city = mk.city
    LEFT JOIN {schema}{REF_WMO_TABLE} w ON b.weather_code = w.weather_code
    LEFT JOIN medians m ON b.weather_code = m.weather_code AND b.is_raining = m.is_raining
    {window_filter}
    ORDER BY b.city, {time_expr}
    """


def gold_select_sql(*, incremental: bool = False) -> str:
    metadata = "status_administratif, region, elevation_m"
    metadata_select = metadata
    if incremental:
        # Pertahankan metadata lokasi dari observasi pertama jika elevasi API berubah.
        metadata_select = ", ".join(
            f"(ARRAY_AGG({column} ORDER BY time))[1] AS {column}"
            for column in metadata.split(", ")
        )
    schema = "public." if incremental else ""
    group_by = "city" if incremental else f"city, {metadata}"
    return f"""
    SELECT
        city,
        {metadata_select},
        COUNT(*) AS total_observasi,
        CAST(ROUND(CAST(AVG(temperature_2m) AS NUMERIC), 2) AS DOUBLE PRECISION) AS suhu_rata2_c,
        CAST(ROUND(CAST(SUM(precipitation) AS NUMERIC), 2) AS DOUBLE PRECISION) AS total_curah_hujan_mm,
        CAST(ROUND(CAST(MAX(precipitation) AS NUMERIC), 2) AS DOUBLE PRECISION) AS hujan_maks_per_jam_mm,
        SUM(CASE WHEN precipitation > 10.0 THEN 1 ELSE 0 END) AS jam_hujan_lebat,
        CAST(ROUND(CAST(AVG(vapour_pressure_deficit) AS NUMERIC), 2) AS DOUBLE PRECISION) AS vpd_rata2_kpa
    FROM {schema}{SILVER_TABLE}
    GROUP BY {group_by}
    ORDER BY total_curah_hujan_mm DESC
    """


def transform_in_storage(
    engine: sa.engine.Engine,
    is_postgres: bool,
    data_dir: Path = M11_DATA_DIR,
) -> Dict[str, Any]:
    """Bersihkan Bronze menjadi Silver dan hitung ringkasan Gold di database."""
    logger.info("Proses Transform In-Storage dimulai: Mengolah data langsung di dalam Target Storage...")
    inspection = inspect_raw_in_storage(engine)
    silver_sql = f"CREATE TABLE {SILVER_TABLE} AS {silver_select_sql(is_postgres)}"
    gold_sql = f"CREATE TABLE {GOLD_TABLE} AS {gold_select_sql()}"

    cascade_kw = " CASCADE" if is_postgres else ""
    with engine.begin() as conn:
        conn.execute(text(f"DROP TABLE IF EXISTS {SILVER_TABLE}{cascade_kw};"))
        conn.execute(text(silver_sql))
        conn.execute(text(f"CREATE INDEX IF NOT EXISTS idx_silver_city_time ON {SILVER_TABLE} (city, time);"))
        conn.execute(text(f"CREATE INDEX IF NOT EXISTS idx_silver_region_time ON {SILVER_TABLE} (region, time);"))
        logger.info(f"  [Transform SQL 1/2] Lapisan Silver '{SILVER_TABLE}' berhasil dibentuk di dalam storage.")

        conn.execute(text(f"DROP TABLE IF EXISTS {GOLD_TABLE}{cascade_kw};"))
        conn.execute(text(gold_sql))
        logger.info(f"  [Transform SQL 2/2] Lapisan Gold '{GOLD_TABLE}' (12 baris agregat kota) berhasil dibentuk di dalam storage.")

    # Read-Back & Export transformed_dataset.csv dari Silver Layer
    transformed_csv_path = data_dir / "transformed_dataset.csv"
    if is_postgres:
        cols_export = (
            "city, status_administratif, region, latitude, longitude, elevation_m, "
            "TO_CHAR(time, 'YYYY-MM-DD\"T\"HH24:MI') AS time, "
            "temperature_2m, relative_humidity_2m, dew_point_2m, "
            "precipitation, rain, showers, precipitation_probability, "
            "surface_pressure, cloud_cover, visibility, vapour_pressure_deficit, "
            "wind_speed_10m, weather_code, weather_label, "
            "soil_temperature_18cm, soil_temperature_6cm, soil_temperature_0cm, "
            "rain_intensity_category, vpd_stress_category"
        )
        _copy_from_postgres_to_csv(SILVER_TABLE, "time", cols_export, transformed_csv_path, engine)
        silver_col_count = 26
    else:
        df_silver = pd.read_sql(text(f"SELECT * FROM {SILVER_TABLE} ORDER BY city, time"), engine)
        df_silver["time"] = pd.to_datetime(df_silver["time"]).dt.strftime("%Y-%m-%dT%H:%M")
        df_silver.to_csv(transformed_csv_path, index=False)
        silver_col_count = df_silver.shape[1]

    trf_mb = transformed_csv_path.stat().st_size / 1_048_576
    logger.info(f"  [Export Clean] Berkas 'transformed_dataset.csv' berhasil diekspor ({trf_mb:.1f} MB).")

    # Verifikasi bahwa tabel Bronze Raw tetap utuh dan tidak tertimpa
    with engine.connect() as conn:
        bronze_check = conn.execute(text(f"""
            SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END) AS null_cnt,
                   SUM(precipitation) AS raw_precip_sum
            FROM {BRONZE_TABLE}
        """)).mappings().first()

        silver_check = conn.execute(text(f"""
            SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END) AS null_cnt,
                   SUM(CASE WHEN ABS(precipitation - (rain + showers)) > 0.05 THEN 1 ELSE 0 END) AS inc_cnt,
                   SUM(CASE WHEN dew_point_2m > temperature_2m + 0.0001 THEN 1 ELSE 0 END) AS dew_cnt,
                   SUM(precipitation) AS clean_precip_sum,
                   AVG(temperature_2m) AS avg_temp
            FROM {SILVER_TABLE}
        """)).mappings().first()

        gold_rows = conn.execute(text(f"SELECT COUNT(*) FROM {GOLD_TABLE}")).scalar()

    logger.info(
        f"  [Validasi Terpisah] Bronze='{int(bronze_check['cnt']):,}' baris ({int(bronze_check['null_cnt']):,} NaN utuh) | "
        f"Silver='{int(silver_check['cnt']):,}' baris ({int(silver_check['null_cnt'])} NaN, sum_precip={float(silver_check['clean_precip_sum']):,.2f} mm) | "
        f"Gold='{int(gold_rows)}' baris."
    )

    return {
        "inspection": inspection,
        "transformed_csv_path": transformed_csv_path,
        "silver_rows": int(silver_check["cnt"]),
        "silver_cols": silver_col_count,
        "silver_nulls": int(silver_check["null_cnt"]),
        "silver_inconsistent": int(silver_check["inc_cnt"]),
        "silver_invalid_dew": int(silver_check["dew_cnt"]),
        "silver_precip_sum": round(float(silver_check["clean_precip_sum"]), 2),
        "silver_avg_temp": round(float(silver_check["avg_temp"]), 4),
        "bronze_rows_after": int(bronze_check["cnt"]),
        "bronze_nulls_after": int(bronze_check["null_cnt"]),
        "bronze_precip_after": round(float(bronze_check["raw_precip_sum"]), 2),
        "gold_rows": int(gold_rows),
    }


# ============================================================================
# 4. PIPELINE ORCHESTRATION (EXTRACT -> LOAD RAW -> TRANSFORM IN-DB)
# ============================================================================
def run_elt_pipeline(
    raw_dir: Path = RAW_DIR,
    supabase_url: str = SUPABASE_DB_URL,
    force_api: bool = False,
) -> Dict[str, Any]:
    """Orkestrator utama yang menjalankan Extract -> Load Raw -> Transform In-Storage secara berurutan."""
    t_start = time.time()
    print("=" * 76)
    logger.info("MEMULAI EKSEKUSI TERINTEGRASI ELT PIPELINE — KELOMPOK 7 (MINGGU 11)")
    print("=" * 76)

    try:
        # STAGE 1: EXTRACT
        t0 = time.time()
        logger.info("[STAGE 1/3] Proses Extract dimulai.")
        df_raw = extract_raw_weather_data(raw_dir=raw_dir, force_api=force_api)
        if df_raw.shape != (210_528, 23):
            raise RuntimeError(f"Validasi Extract gagal: dimensi {df_raw.shape} tidak sesuai ekspektasi (210528, 23).")
        t_ext = time.time() - t0
        logger.info(f"[STAGE 1/3] Data mentah berhasil diekstraksi ({len(df_raw):,} baris x {df_raw.shape[1]} kolom dalam {t_ext:.2f} detik).")

        # STAGE 2: LOAD RAW (Guardrail: hanya jalan bila Extract valid; memuat data mentah apa adanya)
        t1 = time.time()
        logger.info("[STAGE 2/3] Proses Load Raw Data ke Target Storage dimulai.")
        load_info = load_raw_to_storage(df_raw, supabase_url=supabase_url)
        if load_info["raw_rows_loaded"] != 210_528 or load_info["raw_null_count"] != 34_128:
            raise RuntimeError("Validasi Load Raw gagal: jumlah baris atau keutuhan raw NaN tidak cocok.")
        t_ld = time.time() - t1
        logger.info(f"[STAGE 2/3] Raw data berhasil dimuat & diverifikasi ({load_info['raw_rows_loaded']:,} baris dalam {t_ld:.2f} detik).")

        # STAGE 3: TRANSFORM IN-STORAGE (Guardrail: hanya jalan setelah Raw Data tersimpan di Target Storage)
        t2 = time.time()
        logger.info("[STAGE 3/3] Proses Transform di dalam Target Storage dimulai.")
        trf_info = transform_in_storage(
            engine=load_info["engine"],
            is_postgres=load_info["is_postgres"],
        )
        if trf_info["silver_nulls"] != 0 or trf_info["bronze_rows_after"] != 210_528:
            raise RuntimeError("Validasi Transform In-Storage gagal: masih ada NaN atau tabel raw terganggu.")
        t_trf = time.time() - t2
        logger.info(
            f"[STAGE 3/3] Transformasi in-storage selesai ({trf_info['silver_rows']:,} baris x "
            f"{trf_info['silver_cols']} kolom, 0 NaN dalam {t_trf:.2f} detik)."
        )

        t_total = time.time() - t_start
        logger.info(f"ELT Pipeline selesai dijalankan tanpa kesalahan (Total durasi: {t_total:.2f} detik).")
        print("=" * 76)

        return {
            "status": "BERHASIL",
            "df_raw": df_raw,
            "load_info": load_info,
            "trf_info": trf_info,
            "duration_sec": round(t_total, 2),
        }
    except Exception as exc:
        logger.error(f"ELT Pipeline GAGAL: {exc}")
        raise


# ============================================================================
# 5. TESTING AND VALIDATION
# ============================================================================
def run_elt_tests(pipeline_res: Dict[str, Any]) -> bool:
    """Menjalankan pengujian otomatis Extract, Load Raw, Transform In-DB, Raw Preservation, & End-to-End."""
    print("\n" + "=" * 76)
    logger.info("MENJALANKAN RANGKAIAN TESTING DAN VALIDASI ELT PIPELINE (12 KASUS UJI)")
    print("=" * 76)

    df_raw = pipeline_res["df_raw"]
    load_info = pipeline_res["load_info"]
    trf_info = pipeline_res["trf_info"]
    engine = load_info["engine"]

    with engine.connect() as conn:
        bronze_cols = len(pd.read_sql(text(f"SELECT * FROM {BRONZE_TABLE} LIMIT 1"), conn).columns)
        silver_sample = pd.read_sql(text(f"SELECT * FROM {SILVER_TABLE} LIMIT 1"), conn)
        silver_cols = len(silver_sample.columns)
        dup_silver = conn.execute(text(f"""
            SELECT COUNT(*) FROM (
                SELECT city, time FROM {SILVER_TABLE} GROUP BY city, time HAVING COUNT(*) > 1
            ) d
        """)).scalar()

    tests = [
        ("Extract", "Pembacaan 12 sumber data mentah", df_raw["city"].nunique() == 12),
        ("Extract", "Dimensi raw awal 210.528 x 23 (tanpa cleaning)", df_raw.shape == (210_528, 23) and int(df_raw.isna().sum().sum()) == 34_128),
        ("Load", "Penyimpanan raw data utuh ke Bronze SQL", load_info["raw_rows_loaded"] == 210_528 and bronze_cols == 23),
        ("Load", "Pembacaan kembali raw data & NaN dipertahankan", load_info["raw_null_count"] == 34_128),
        ("Load", "Berkas Dataset/raw_dataset.csv tersimpan", load_info["raw_csv_path"].exists() and load_info["raw_csv_path"].stat().st_size > 25_000_000),
        ("Transform", "Raw data tetap utuh tidak tertimpa pasca-Transform", trf_info["bronze_rows_after"] == 210_528 and trf_info["bronze_nulls_after"] == 34_128),
        ("Transform", "Pembersihan NaN terstratifikasi di SQL (0 NaN)", trf_info["silver_nulls"] == 0),
        ("Transform", "Rekonsiliasi presipitasi di SQL (108.129,40 mm)", trf_info["silver_inconsistent"] == 0 and abs(trf_info["silver_precip_sum"] - 108_129.40) < 0.1),
        ("Transform", "Koreksi termodinamika & bebas duplikat (city, time)", trf_info["silver_invalid_dew"] == 0 and int(dup_silver) == 0),
        ("Transform", "Pemisahan hasil Silver (26 kol) & Gold (12 kota)", silver_cols == 26 and trf_info["gold_rows"] == 12),
        ("Transform", "Berkas Dataset/transformed_dataset.csv tersimpan", trf_info["transformed_csv_path"].exists() and trf_info["transformed_csv_path"].stat().st_size > 30_000_000),
        ("End-to-End", "Eksekusi ELT terintegrasi (E -> L -> T)", pipeline_res["status"] == "BERHASIL"),
    ]

    all_passed = True
    for idx, (tahap, nama_uji, lulus) in enumerate(tests, 1):
        status_str = "BERHASIL" if lulus else "GAGAL"
        if not lulus:
            all_passed = False
        print(f"  [{idx:2d}/12] [{tahap:<10}] {nama_uji:<52} : {status_str}")

    print("=" * 76)
    if all_passed:
        logger.info("SEMUA 12 PENGUJIAN ELT PIPELINE DINYATAKAN LULUS 100%!")
    else:
        logger.warning("TERDAPAT PENGUJIAN YANG GAGAL!")
    print("=" * 76 + "\n")
    return all_passed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ELT Pipeline Cuaca Jawa Barat 2024-2025")
    parser.add_argument("--force-api", action="store_true", help="Paksa penarikan ulang langsung dari API Open-Meteo")
    parser.add_argument("--supabase-url", type=str, default=SUPABASE_DB_URL, help="URI koneksi Supabase PostgreSQL")
    parser.add_argument("--no-tests", action="store_true", help="Lewati rangkaian 12 kasus uji otomatis")
    args = parser.parse_args()

    res = run_elt_pipeline(
        raw_dir=RAW_DIR,
        supabase_url=args.supabase_url,
        force_api=args.force_api,
    )

    if not args.no_tests:
        ok = run_elt_tests(res)
        if not ok:
            sys.exit(1)
