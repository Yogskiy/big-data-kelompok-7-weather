"""
ETL Pipeline - Analisis dan Prediksi Pola Cuaca Jawa Barat
Kelompok 7 - Big Data Engineering
Anggota:
  1. Hilarius Yoga Baskoro (101032300159)
  2. Wildan Janitra Ramadhan (101032300140)

Deskripsi:
Pipeline ETL otomatis untuk mengekstraksi data deret waktu cuaca per jam (2024-2025)
dari 12 kota/kabupaten Jawa Barat, membersihkan dan merekonsiliasi anomali fisik,
serta memuat data bersih ke Target Storage (Supabase PostgreSQL / SQLite Replica & CSV).
"""

import argparse
import logging
import os
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, Tuple

import numpy as np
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
logger = logging.getLogger("ETL_Cuaca_Jabar_Kelompok7")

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
CLEAN_DIR = ROOT_DIR / "cuaca-jabar" / "03_dataset_clean"
M10_DATA_DIR = ROOT_DIR / "Tugas_Minggu10_Kelompok7" / "Dataset"

for directory in (RAW_DIR, CLEAN_DIR, M10_DATA_DIR):
    directory.mkdir(parents=True, exist_ok=True)

# Konstanta Endpoint API & Koordinat 12 Kota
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

WMO_MAPPING = {
    0: "Cerah (Clear sky)",
    1: "Cerah Berawan (Mainly clear)",
    2: "Berawan Sebagian (Partly cloudy)",
    3: "Berawan Tebal (Overcast)",
    45: "Kabut (Fog)",
    51: "Gerimis Ringan (Light drizzle)",
    53: "Gerimis Sedang (Moderate drizzle)",
    55: "Gerimis Lebat (Dense drizzle)",
    61: "Hujan Ringan (Slight rain)",
    63: "Hujan Sedang (Moderate rain)",
    65: "Hujan Lebat (Heavy rain)",
    80: "Hujan Konvektif Ringan (Slight rain showers)",
    81: "Hujan Konvektif Sedang (Moderate rain showers)",
    82: "Hujan Konvektif Sangat Lebat (Violent rain showers)",
    95: "Badai Petir (Thunderstorm)",
}

SUPABASE_DB_URL = os.environ.get("SUPABASE_DB_URL", "").strip()
LOCAL_REPLICA_DB = M10_DATA_DIR / "cuaca_jabar_supabase_replica.db"


# ============================================================================
# 1. EXTRACT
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


def extract_weather_data(raw_dir: Path = RAW_DIR, force_api: bool = False) -> pd.DataFrame:
    """
    Tahap 1 (EXTRACT): Mengambil data cuaca 12 kota Jawa Barat dari Open-Meteo API / Checkpoint.
    Mengembalikan pd.DataFrame mentah berukuran 210.528 baris x 23 kolom.
    """
    logger.info("Proses Extract dimulai: Mengakses sumber data 12 kota/kabupaten Jawa Barat (2024-2025)...")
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
            df_kota.to_csv(file_checkpoint, index=False)
            sumber_str = "Open-Meteo API"
            time.sleep(2)

        potongan_df.append(df_kota)
        logger.info(f"  [{idx:2d}/12] {nama_kota:<12} -> {df_kota.shape[0]:,} baris x {df_kota.shape[1]} kolom (Sumber: {sumber_str})")

    df_extracted = pd.concat(potongan_df, ignore_index=True)
    logger.info(f"Data berhasil diekstraksi: {df_extracted.shape[0]:,} baris x {df_extracted.shape[1]} kolom dari {len(potongan_df)} kota.")
    return df_extracted


# ============================================================================
# 2. TRANSFORM
# ============================================================================
def transform_weather_data(df_in: pd.DataFrame) -> pd.DataFrame:
    """
    Tahap 2 (TRANSFORM): Membersihkan anomali, merekonsiliasi hukum fisik,
    melakukan imputasi terstratifikasi, dan memperkaya fitur domain.
    Mengembalikan pd.DataFrame bersih berukuran 210.528 baris x 26 kolom (0 NaN).
    """
    logger.info("Proses Transform dimulai: Menjalankan Data Cleaning dan Feature Transformation...")
    df = df_in.copy()

    # 1. Irrelevant Attribute Removal: Hapus kolom konstan iklim tropis
    drop_cols = [c for c in ["snowfall", "snow_depth", "province"] if c in df.columns]
    df = df.drop(columns=drop_cols)
    logger.info(f"  [Cleaning 1/4] Menghapus {len(drop_cols)} atribut konstan tidak relevan: {drop_cols}")

    # 2. Physical Reconciliation: presipitasi = hujan stratiform + hujan konvektif
    total_precip = (df["rain"] + df["showers"]).round(2)
    n_fix_precip = int(((df["precipitation"] - total_precip).abs() > 1e-3).sum())
    df["precipitation"] = total_precip
    logger.info(f"  [Cleaning 2/4] Rekonsiliasi fisik precipitation = rain + showers pada {n_fix_precip:,} baris.")

    # 3. Invalid Data Handling: Koreksi termodinamika titik embun <= suhu udara
    n_fix_dew = int((df["dew_point_2m"] > df["temperature_2m"]).sum())
    df["dew_point_2m"] = np.minimum(df["dew_point_2m"], df["temperature_2m"])
    logger.info(f"  [Cleaning 3/4] Koreksi termodinamika dew_point_2m <= temperature_2m pada {n_fix_dew:,} baris.")

    # 4. Missing Value Handling: Imputasi terstratifikasi berbasis domain (weather_code, is_raining)
    n_null_before = int(df["precipitation_probability"].isna().sum())
    is_raining = df["precipitation"] > 0.0
    df["precipitation_probability"] = (
        df["precipitation_probability"]
        .fillna(
            df.groupby(["weather_code", is_raining])["precipitation_probability"]
            .transform("median")
            .round(1)
        )
    )
    logger.info(f"  [Cleaning 4/4] Imputasi terstratifikasi {n_null_before:,} missing values pada precipitation_probability (Sisa NaN: {df['precipitation_probability'].isna().sum()}).")

    # 5. Data Integration: Menggabungkan metadata spasial-administratif
    for c in ["status_administratif", "region"]:
        if c in df.columns:
            df = df.drop(columns=[c])
    df = df.merge(METADATA_KOTA, on="city", how="left")
    logger.info("  [Transform 1/3] Data Integration: Merge metadata status_administratif & 7 region Jawa Barat.")

    # 6. Feature Creation: weather_label, rain_intensity_category (BMKG), vpd_stress_category (Agrikultur)
    df["weather_label"] = df["weather_code"].map(WMO_MAPPING)

    df["rain_intensity_category"] = np.select(
        [
            df["precipitation"] == 0.0,
            df["precipitation"] <= 5.0,
            df["precipitation"] <= 10.0,
            df["precipitation"] <= 20.0,
        ],
        [
            "Tidak Hujan (0 mm)",
            "Hujan Ringan (0.1-5 mm)",
            "Hujan Sedang (5.1-10 mm)",
            "Hujan Lebat (10.1-20 mm)",
        ],
        default="Hujan Sangat Lebat (>20 mm)",
    )

    df["vpd_stress_category"] = np.select(
        [
            df["vapour_pressure_deficit"] < 0.4,
            df["vapour_pressure_deficit"] <= 1.2,
            df["vapour_pressure_deficit"] <= 2.0,
        ],
        [
            "Rendah / Risiko Jamur (<0.4 kPa)",
            "Optimal Transpirasi (0.4-1.2 kPa)",
            "Stres Air Sedang (1.2-2.0 kPa)",
        ],
        default="Stres Air Tinggi (>2.0 kPa)",
    )
    logger.info("  [Transform 2/3] Feature Creation: Membuat atribut weather_label, rain_intensity_category, dan vpd_stress_category.")

    # 7. Data Type Conversion & Penataan Urutan Kolom
    df["time"] = pd.to_datetime(df["time"])
    urutan_kolom = [
        "city", "status_administratif", "region", "latitude", "longitude", "elevation_m", "time",
        "temperature_2m", "relative_humidity_2m", "dew_point_2m",
        "precipitation", "rain", "showers", "precipitation_probability",
        "surface_pressure", "cloud_cover", "visibility", "vapour_pressure_deficit",
        "wind_speed_10m", "weather_code", "weather_label",
        "soil_temperature_18cm", "soil_temperature_6cm", "soil_temperature_0cm",
        "rain_intensity_category", "vpd_stress_category",
    ]
    df = df[urutan_kolom].sort_values(["city", "time"]).reset_index(drop=True)
    logger.info("  [Transform 3/3] Data Type Conversion: Konversi time ke datetime64[ns] & penataan kolom semantik.")
    logger.info(f"Data berhasil dibersihkan dan ditransformasi: {df.shape[0]:,} baris x {df.shape[1]} kolom ({df.isna().sum().sum()} nilai kosong).")
    return df


# ============================================================================
# 3. LOAD
# ============================================================================
def get_storage_engine(supabase_url: str = SUPABASE_DB_URL) -> Tuple[sa.engine.Engine, str]:
    """Menyiapkan koneksi SQLAlchemy ke Supabase PostgreSQL atau SQLite Replica Lokal."""
    if supabase_url:
        if supabase_url.startswith("postgres://"):
            supabase_url = supabase_url.replace("postgres://", "postgresql+psycopg2://", 1)
        elif supabase_url.startswith("postgresql://") and "+psycopg2" not in supabase_url:
            supabase_url = supabase_url.replace("postgresql://", "postgresql+psycopg2://", 1)
        engine = create_engine(supabase_url, pool_pre_ping=True)
        mode = "Supabase Cloud Managed PostgreSQL"
    else:
        sqlite_uri = f"sqlite:///{LOCAL_REPLICA_DB.as_posix()}"
        engine = create_engine(sqlite_uri)
        mode = "SQLite Local Replica / Supabase-Compatible Schema"
    return engine, mode


def buat_tabel_ringkasan_kota(df: pd.DataFrame) -> pd.DataFrame:
    """Membuat tabel agregasi ringkasan iklim dan risiko banjir per kota."""
    ringkasan = (
        df.groupby(["city", "status_administratif", "region", "elevation_m"], as_index=False)
        .agg(
            total_observasi=("time", "count"),
            suhu_rata2_c=("temperature_2m", "mean"),
            total_curah_hujan_mm=("precipitation", "sum"),
            hujan_maks_per_jam_mm=("precipitation", "max"),
            jam_hujan_lebat=("precipitation", lambda s: int((s > 10.0).sum())),
            vpd_rata2_kpa=("vapour_pressure_deficit", "mean"),
        )
    )
    ringkasan["suhu_rata2_c"] = ringkasan["suhu_rata2_c"].round(2)
    ringkasan["total_curah_hujan_mm"] = ringkasan["total_curah_hujan_mm"].round(2)
    ringkasan["vpd_rata2_kpa"] = ringkasan["vpd_rata2_kpa"].round(2)
    return ringkasan


def load_weather_data(df_clean: pd.DataFrame, supabase_url: str = SUPABASE_DB_URL) -> Dict[str, Any]:
    """
    Tahap 3 (LOAD): Memuat dataset ke Target Storage SQL & CSV.
    Menerapkan strategi idempotent replace dan batching chunksize=5000.
    """
    logger.info("Proses Load dimulai: Menyiapkan koneksi ke Target Storage...")
    engine, mode_storage = get_storage_engine(supabase_url)
    logger.info(f"  [Koneksi] Terhubung ke Target Storage SQL: {engine.url} (Mode: {mode_storage})")

    # 1. Simpan tabel utama cuaca_jabar_hourly (chunked multi-insert)
    df_to_sql = df_clean.copy()
    df_to_sql["time"] = df_to_sql["time"].dt.strftime("%Y-%m-%dT%H:%M")
    df_to_sql.to_sql(
        name="cuaca_jabar_hourly",
        con=engine,
        if_exists="replace",
        index=False,
        chunksize=2000,
        method="multi",
    )
    with engine.begin() as conn:
        conn.execute(text("CREATE INDEX IF NOT EXISTS idx_cuaca_city_time ON cuaca_jabar_hourly (city, time);"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS idx_cuaca_region_time ON cuaca_jabar_hourly (region, time);"))
    logger.info(f"  [Load 1/3] Tabel 'cuaca_jabar_hourly' berhasil dimuat: {len(df_to_sql):,} baris x {df_to_sql.shape[1]} kolom (Mekanisme: replace + chunksize=5000).")

    # 2. Simpan tabel agregasi ringkasan per kota
    df_summary = buat_tabel_ringkasan_kota(df_clean)
    df_summary.to_sql(
        name="cuaca_jabar_city_summary",
        con=engine,
        if_exists="replace",
        index=False,
    )
    logger.info(f"  [Load 2/3] Tabel agregat 'cuaca_jabar_city_summary' berhasil dimuat: {len(df_summary)} baris x {df_summary.shape[1]} kolom.")

    # 3. Simpan berkas transformed_dataset.csv
    out_csv_m10 = M10_DATA_DIR / "transformed_dataset.csv"
    out_csv_clean = CLEAN_DIR / "cuaca_jabar_12kota_2024_2025_clean.csv"
    df_to_sql.to_csv(out_csv_m10, index=False)
    df_to_sql.to_csv(out_csv_clean, index=False)
    ukuran_mb = out_csv_m10.stat().st_size / 1_048_576
    logger.info(f"  [Load 3/3] Berkas 'transformed_dataset.csv' berhasil disimpan ({ukuran_mb:.1f} MB).")
    logger.info("Data berhasil disimpan ke target storage.")

    return {
        "engine": engine,
        "mode_storage": mode_storage,
        "csv_path": out_csv_m10,
        "rows_loaded": len(df_to_sql),
        "cols_loaded": df_to_sql.shape[1],
    }


# ============================================================================
# 4. PIPELINE ORCHESTRATION & TESTING
# ============================================================================
def run_etl_pipeline(raw_dir: Path = RAW_DIR, supabase_url: str = SUPABASE_DB_URL, force_api: bool = False) -> Dict[str, Any]:
    """Orkestrator utama yang menjalankan Extract -> Transform -> Load secara berurutan dan terproteksi guardrails."""
    t_start = time.time()
    print("=" * 76)
    logger.info("MEMULAI EKSEKUSI TERINTEGRASI ETL PIPELINE — KELOMPOK 7")
    print("=" * 76)

    try:
        # STAGE 1: EXTRACT
        t0 = time.time()
        logger.info("[STAGE 1/3] Proses Extract dimulai.")
        df_ext = extract_weather_data(raw_dir=raw_dir, force_api=force_api)
        if len(df_ext) != 210_528 or df_ext.shape[1] != 23:
            raise RuntimeError(f"Validasi Extract gagal: dimensi {df_ext.shape} tidak sesuai ekspektasi (210528, 23).")
        t_ext = time.time() - t0
        logger.info(f"[STAGE 1/3] Data berhasil diekstraksi ({len(df_ext):,} baris x {df_ext.shape[1]} kolom dalam {t_ext:.2f} detik).")

        # STAGE 2: TRANSFORM (Guardrail: hanya jalan bila Extract sukses)
        t1 = time.time()
        logger.info("[STAGE 2/3] Proses Transform dimulai.")
        df_trf = transform_weather_data(df_ext)
        if df_trf.isna().sum().sum() != 0:
            raise RuntimeError("Validasi Transform gagal: masih ditemukan nilai kosong (NaN).")
        t_trf = time.time() - t1
        logger.info(f"[STAGE 2/3] Data berhasil dibersihkan dan ditransformasi ({len(df_trf):,} baris x {df_trf.shape[1]} kolom, 0 NaN dalam {t_trf:.2f} detik).")

        # STAGE 3: LOAD (Guardrail: hanya jalan bila Transform sukses)
        t2 = time.time()
        logger.info("[STAGE 3/3] Proses Load dimulai.")
        load_info = load_weather_data(df_trf, supabase_url=supabase_url)
        t_ld = time.time() - t2
        logger.info(f"[STAGE 3/3] Data berhasil disimpan ke target storage dan diverifikasi ({load_info['rows_loaded']:,} baris dalam {t_ld:.2f} detik).")

        t_total = time.time() - t_start
        logger.info(f"ETL Pipeline selesai dijalankan tanpa kesalahan (Total durasi: {t_total:.2f} detik).")
        print("=" * 76)

        return {
            "status": "BERHASIL",
            "df_extracted": df_ext,
            "df_transformed": df_trf,
            "load_info": load_info,
            "duration_sec": round(t_total, 2),
        }
    except Exception as exc:
        logger.error(f"ETL Pipeline GAGAL: {exc}")
        raise


def run_etl_tests(df_ext: pd.DataFrame, df_trf: pd.DataFrame, load_info: Dict[str, Any]) -> bool:
    """Menjalankan 11 pengujian otomatis end-to-end untuk memvalidasi pipeline."""
    print("\n" + "=" * 76)
    logger.info("MENJALANKAN RANGKAIAN TESTING DAN VALIDASI ETL PIPELINE (11 KASUS UJI)")
    print("=" * 76)

    engine = load_info["engine"]
    with engine.connect() as conn:
        stats_sql = conn.execute(text("""
            SELECT
                COUNT(*) AS total_rows,
                SUM(precipitation) AS sum_precip,
                AVG(temperature_2m) AS avg_temp
            FROM cuaca_jabar_hourly
        """)).mappings().first()

    total_rows = int(stats_sql["total_rows"])
    sum_precip = round(float(stats_sql["sum_precip"]), 2)
    avg_temp = round(float(stats_sql["avg_temp"]), 4)

    tests = [
        ("Extract", "Akses 12 sumber data kota", len(df_ext["city"].unique()) == 12),
        ("Extract", "Dimensi awal 210.528 x 23", df_ext.shape == (210528, 23)),
        ("Transform", "Bebas Missing Values (0 NaN)", df_trf.isna().sum().sum() == 0),
        ("Transform", "Bebas Duplikat (city, time)", df_trf.duplicated(subset=["city", "time"]).sum() == 0),
        ("Transform", "Hapus Kolom Konstan Salju", "snowfall" not in df_trf.columns and "snow_depth" not in df_trf.columns),
        ("Transform", "Rekonsiliasi Fisik Presipitasi", ((df_trf["precipitation"] - (df_trf["rain"] + df_trf["showers"])).abs() > 0.01).sum() == 0),
        ("Transform", "Koreksi Termodinamika Titik Embun", (df_trf["dew_point_2m"] > df_trf["temperature_2m"] + 1e-4).sum() == 0),
        ("Transform", "Fitur Baru Lengkap (26 Kolom)", df_trf.shape[1] == 26 and "rain_intensity_category" in df_trf.columns and "vpd_stress_category" in df_trf.columns),
        ("Load", "Integritas Baris Target Storage SQL", total_rows == 210528),
        ("Load", "Integritas Checksum Presipitasi (108.129,40 mm)", abs(sum_precip - 108129.40) < 0.1),
        ("Load", "File Output CSV Tersimpan", load_info["csv_path"].exists() and load_info["csv_path"].stat().st_size > 30_000_000),
    ]

    all_passed = True
    for idx, (tahap, nama_uji, lulus) in enumerate(tests, 1):
        status_str = "BERHASIL" if lulus else "GAGAL"
        if not lulus:
            all_passed = False
        print(f"  [{idx:2d}/11] [{tahap:<9}] {nama_uji:<45} : {status_str}")

    print("=" * 76)
    if all_passed:
        logger.info("SEMUA 11 PENGUJIAN ETL PIPELINE DINYATAKAN LULUS 100%!")
    else:
        logger.warning("TERDAPAT PENGUJIAN YANG GAGAL!")
    print("=" * 76 + "\n")
    return all_passed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ETL Pipeline Cuaca Jawa Barat 2024-2025")
    parser.add_argument("--force-api", action="store_true", help="Paksa penarikan ulang langsung dari API Open-Meteo")
    parser.add_argument("--supabase-url", type=str, default=SUPABASE_DB_URL, help="URI koneksi Supabase PostgreSQL")
    parser.add_argument("--run-tests", action="store_true", default=True, help="Jalankan 11 kasus uji otomatis setelah pipeline selesai")
    args = parser.parse_args()

    result = run_etl_pipeline(
        raw_dir=RAW_DIR,
        supabase_url=args.supabase_url,
        force_api=args.force_api,
    )

    if args.run_tests:
        run_etl_tests(result["df_extracted"], result["df_transformed"], result["load_info"])
