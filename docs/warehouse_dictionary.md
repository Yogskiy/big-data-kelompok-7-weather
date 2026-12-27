# Kamus data warehouse ETL

Di [Supabase](supabase_analytics.md), `dw.fact_weather_hourly` adalah view dengan kolom fakta yang dijelaskan di bawah. Tabel fisik `dw.fact_hourly_features` menyimpan kelima kunci asing, penanda pencilan, dua kolom normalisasi, akumulasi hujan, perubahan tekanan dan selisih titik embun. Kolom lainnya berasal dari tabel bersih ETL atau dimensi.

[ERD dan cara menjalankan](warehouse.md) · [DDL PostgreSQL](../sql/ddl_etl.sql) · [Sumber](sources.md) · [Rumus fitur](etl_transform.md)

Contoh observasi berasal dari Bandung pada 1 Januari 2024 pukul 03.00 WIB. Semua kolom tabel bintang wajib terisi kecuali dua kolom riwayat yang dijelaskan di bawah. PK berarti kunci utama, FK berarti kunci asing. Nama tabel memakai skema `dw`, kecuali log dalam skema `meta`.

## Dimensi

| Tabel | Kolom | Tipe | Arti | Contoh | Sumber |
|---|---|---|---|---|---|
| dim_date | date_wib | date | PK tanggal lokal | 2024-01-01 | Waktu observasi WIB |
| dim_date | year_wib | integer | Tahun | 2024 | Kalender WIB |
| dim_date | month_wib | smallint | Bulan 1–12 | 1 | Kalender WIB |
| dim_date | iso_weekday | smallint | Senin = 1 hingga Minggu = 7 | 1 | Kalender ISO |
| dim_date | is_weekend | boolean | Sabtu atau Minggu | false | iso_weekday ≥ 6 |
| dim_hour | hour_wib | smallint | PK jam lokal 0–23 | 3 | Jam WIB |
| dim_hour | hour_block | text | Kelompok enam jam, inklusif | 00–05 | Pembagian jam dalam Python |
| dim_location | kode_wilayah | text | PK kode wilayah administratif | 32.73 | Wilayah.id |
| dim_location | city | text | Nama lokasi unik dalam studi | Bandung | Open-Meteo dan cities.csv |
| dim_location | status_administratif | text | Kota atau Kabupaten | Kota | cities.csv |
| dim_location | region | text | Kelompok wilayah proyek | Bandung Raya | cities.csv |
| dim_weather | weather_code | smallint | PK kode cuaca WMO | 3 | weather_codes.csv |
| dim_weather | weather_label | text | Nama kondisi cuaca | Berawan Tebal (Overcast) | weather_codes.csv |
| dim_rain | rain_intensity_code | smallint | PK tingkat hujan ordinal 0–4 | 0 | RAIN_LABELS di transform.py |
| dim_rain | rain_intensity_category | text | Kategori intensitas per jam | Tidak Hujan (0 mm) | RAIN_LABELS di transform.py |

## Fakta per jam

Tabel `fact_weather_hourly` memakai PK gabungan tiga kolom pertama. Open-Meteo mencakup CSV 2024–2025 dan respons API untuk tanggal setelahnya. Posisi dan elevasi grid disimpan per observasi untuk mempertahankan nilai yang diterima dari model.

| Kolom | Tipe | Arti dan satuan | Contoh | Sumber |
|---|---|---|---|---|
| kode_wilayah | text | FK ke dim_location | 32.73 | Pencocokan nama wilayah lengkap |
| date_wib | date | FK ke dim_date | 2024-01-01 | Tanggal dari time WIB |
| hour_wib | smallint | FK ke dim_hour | 3 | Jam dari time WIB |
| weather_code | smallint | FK ke dim_weather | 3 | Open-Meteo |
| rain_intensity_code | smallint | FK ke dim_rain | 0 | Kategori dari precipitation |
| latitude | double precision | Lintang grid dalam derajat | -6.9244285 | Open-Meteo |
| longitude | double precision | Bujur grid dalam derajat | 107.60539 | Open-Meteo |
| elevation_m | double precision | Elevasi grid dalam m | 703 | Open-Meteo |
| temperature_2m | double precision | Suhu udara 2 m dalam °C | 20 | Open-Meteo |
| relative_humidity_2m | smallint | Kelembapan relatif 2 m dalam persen | 90 | Open-Meteo |
| dew_point_2m | double precision | Titik embun 2 m dalam °C | 18.3 | Minimum titik embun dan suhu udara |
| precipitation | double precision | Presipitasi per jam dalam mm | 0 | rain + showers dibulatkan dua desimal |
| rain | double precision | Hujan skala luas dalam mm | 0 | Open-Meteo |
| showers | double precision | Hujan konvektif dalam mm | 0 | Open-Meteo |
| precipitation_probability | double precision | Probabilitas presipitasi dalam persen | 14 | Open-Meteo atau median historis tetap jika kosong |
| surface_pressure | double precision | Tekanan permukaan dalam hPa | 932.3 | Open-Meteo |
| cloud_cover | smallint | Tutupan awan dalam persen | 99 | Open-Meteo |
| visibility | double precision | Jarak pandang dalam m | 24140 | Open-Meteo |
| vapour_pressure_deficit | double precision | Defisit tekanan uap dalam kPa | 0.24 | Open-Meteo |
| wind_speed_10m | double precision | Kecepatan angin 10 m dalam km/jam | 4.6 | Open-Meteo |
| soil_temperature_18cm | double precision | Suhu tanah 18 cm dalam °C | 23.2 | Open-Meteo |
| soil_temperature_6cm | double precision | Suhu tanah 6 cm dalam °C | 20.8 | Open-Meteo |
| soil_temperature_0cm | double precision | Suhu tanah permukaan dalam °C | 22.3 | Open-Meteo |
| vpd_stress_category | text | Kategori defisit tekanan uap | Rendah / Risiko Jamur (<0.4 kPa) | Ambang VPD di transform.py |
| is_rain_outlier | boolean | Jam hujan di luar pagar IQR | false | Kuartil jam basah 2024 |
| relative_humidity_2m_norm | double precision | Kelembapan skala 0–1 | 0.9 | relative_humidity_2m ÷ 100 |
| cloud_cover_norm | double precision | Awan skala 0–1 | 0.99 | cloud_cover ÷ 100 |
| rain_mm_last_3h | double precision | Akumulasi mm hingga jam ini, kosong pada dua jam awal per lokasi | 0 | Jumlah precipitation dari t−2 sampai t |
| pressure_change_3h | double precision | Perubahan hPa, kosong pada tiga jam awal per lokasi | -1.2 | surface_pressure(t) − surface_pressure(t−3) |
| dew_point_gap_c | double precision | Selisih suhu dalam °C | 1.7 | temperature_2m − dew_point_2m |

View `dw.weather_hourly` menyusun kembali [36 kolom analisis](data_dictionary.md) dengan nama dan urutan ETL. Kolom `time` bertipe `timestamptz` berasal dari `date_wib` dan `hour_wib` di Asia/Jakarta, misalnya `2024-01-01 03:00:00+07`. Kolom lain menggunakan tipe dan sumber pada tabel di atas.

## Log Load

Setiap baris `meta.etl_load_log` mewakili satu tabel untuk satu proses. PK gabungan adalah `(load_id, table_name)`. Lihat [contoh log lengkap](../logs/examples/warehouse/load_log.csv).

| Kolom | Tipe | Arti | Contoh | Sumber |
|---|---|---|---|---|
| load_id | uuid | ID eksekusi Load | e654101a-215d-4237-853d-39ee841e45d4 | UUID Python |
| transform_run_id | text | ID proses Transform | 20261226T165857Z-074642d7b366 | run.json ETL |
| through_wib | date | Tanggal terakhir yang dimuat | 2025-12-31 | run.json ETL |
| table_name | text | Tabel tujuan di dw | fact_weather_hourly | Daftar tabel ETL |
| transform_rows | bigint | Jumlah baris yang disiapkan | 210528 | DataFrame hasil Transform per tabel |
| rows_after | bigint | Jumlah setelah Load, kosong jika batal | 210528 | COUNT di PostgreSQL |
| rows_changed | bigint | Jumlah baris baru atau dikoreksi yang tersimpan | 210528 | Jumlah perubahan INSERT ON CONFLICT |
| started_at | timestamptz | Waktu mulai atau pencatatan saat dilewati | 2026-12-26 23:59:40+07 | Jam sistem |
| duration_s | double precision | Durasi pemuatan tabel dalam detik | 53.401921 | perf_counter Python |
| status | text | Hasil transaksi untuk tabel | SUCCESS | Proses Load |
| error_type | text | Kelas kesalahan, kosong bila tidak ada | CheckViolation | Exception Python atau PostgreSQL |
