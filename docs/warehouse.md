# Data warehouse ETL untuk analisis hujan

Dokumen ini menjelaskan eksperimen mandiri pada database analisis. [Versi Supabase](supabase_analytics.md) memakai view fakta dengan kolom yang sama dan tabel fitur terpisah untuk menghemat ruang. Gunakan database terpisah untuk percobaan di bawah.

Satu baris fakta mewakili **satu lokasi dan satu jam WIB**. Pada periode 2024–2025 terdapat 12 lokasi × 731 tanggal × 24 jam = **210.528 observasi**. [Kelima dimensi dan fakta](../sql/ddl_etl.sql) berada di skema `dw` dalam database analisis PostgreSQL. [Kamus data](warehouse_dictionary.md) memuat tipe, arti, contoh nilai dan sumber setiap kolom.

[Delapan kueri, hasil dan interpretasi](warehouse_queries.md) · [SQL analitik](../sql/analytics_queries.sql) · [Log pengujian](../logs/examples/warehouse)

## ERD

```mermaid
erDiagram
    dim_location ||--o{ fact_weather_hourly : kode_wilayah
    dim_date ||--o{ fact_weather_hourly : date_wib
    dim_hour ||--o{ fact_weather_hourly : hour_wib
    dim_weather ||--o{ fact_weather_hourly : weather_code
    dim_rain ||--o{ fact_weather_hourly : rain_intensity_code
    dim_location {
        text kode_wilayah PK
        text city UK
        text status_administratif
        text region
    }
    dim_date {
        date date_wib PK
        integer year_wib
        smallint month_wib
        smallint iso_weekday
        boolean is_weekend
    }
    dim_hour {
        smallint hour_wib PK
        text hour_block
    }
    dim_weather {
        smallint weather_code PK
        text weather_label
    }
    dim_rain {
        smallint rain_intensity_code PK
        text rain_intensity_category
    }
    fact_weather_hourly {
        text kode_wilayah PK, FK
        date date_wib PK, FK
        smallint hour_wib PK, FK
        smallint weather_code FK
        smallint rain_intensity_code FK
        float precipitation
        float rain_mm_last_3h
        float pressure_change_3h
        float dew_point_gap_c
        boolean is_rain_outlier
    }
```

Diagram menampilkan semua kunci serta sebagian ukuran fakta. PK gabungan `(kode_wilayah, date_wib, hour_wib)` mencegah duplikasi satu jam di lokasi yang sama. Kode Wilayah.id disimpan sebagai teks. Data grid seperti elevasi dan koordinat mengikuti observasi. Setiap dimensi terhubung langsung ke tabel fakta. Dimensi cuaca memuat 28 kode referensi termasuk kode yang belum muncul. Blok jam terdiri dari 00–05, 06–11, 12–17 dan 18–23 WIB.

## Menjalankan dari awal

Siapkan Python 3.12 dan PostgreSQL 15+ dengan database khusus analisis, misalnya `weather_analysis`. Akun perlu dapat membuat skema, tabel dan view. Database ini dapat dipakai bersama [analisis ELT](elt_transform.md). Ganti nilai URL contoh dengan kredensial lokal yang sesuai. Jangan menyimpan kredensial di Git.

```powershell
python -m pip install -r requirements-eda.txt
$env:WEATHER_ANALYSIS_DATABASE_URL = "postgresql://user:password@127.0.0.1:5432/weather_analysis"
python -m src.etl.warehouse
```

Perintah mencakup [Transform ETL](etl_transform.md), Load, pembacaan ulang 36 kolom dan eksekusi delapan kueri. Riwayat bawaan menggunakan sumber di repositori tanpa permintaan API. Untuk menambah data sejak 1 Januari 2026 hingga tanggal pilihan yang telah selesai dalam WIB, jalankan misalnya `python -m src.etl.warehouse --through 2026-01-01`. Jalur ini membaca kembali seluruh periode supaya fitur lintas tahun tetap lengkap. Memuat periode yang lebih pendek dari data yang sudah ada akan gagal dan mempertahankan isi sebelumnya. Pakai database analisis terpisah untuk mengulang eksperimen dengan periode yang lebih pendek.

Di [notebook ETL](../notebooks/ETL_Pipeline.ipynb), jalankan persiapan dan analisis historis, lalu buka bagian **Load ETL · Data warehouse**. Mode bawaan menampilkan bukti lokal tanpa kredensial. Untuk memuat sendiri, gunakan `DEMO_DUPLIKAT = False`, aktifkan `JALANKAN_WAREHOUSE`, dan simpan URL database analisis yang dapat diakses runtime di Colab Secrets. Berhenti sebelum **Koneksi PostgreSQL** untuk menghindari penulisan ke tabel operasional.

## Urutan Load dan pengujian

1. [Program Python](../src/etl/warehouse.py) memeriksa hasil enam aturan, status proses Transform, jumlah observasi dan kolom, serta kalender WIB. Hasil percobaan duplikat tidak dapat diterbitkan. pandas membentuk lima dimensi dan satu tabel fakta sebelum Load.
2. PostgreSQL membuat objek bila belum tersedia. Program memuat data melalui `COPY` dalam batch hingga 10.000 baris per tabel, lalu menggunakan `INSERT ... ON CONFLICT` untuk menambah baris atau memperbarui nilai yang berubah. Seluruh dimensi dan fakta beserta log sukses berada dalam satu transaksi.
3. [Log Load](../logs/examples/warehouse/load_log.csv) menyimpan status, waktu, durasi dan jumlah baris setiap tabel di `meta.etl_load_log`. ID proses mengarah ke [laporan Transform](../logs/examples/warehouse/transform_run.json). Jumlah fakta dibandingkan terhadap log Transform, sedangkan jumlah dimensi berasal dari hasil pembentukan masing-masing DataFrame. Jika satu tabel gagal, seluruh transaksi dibatalkan. Log terpisah menandai tabel sebelumnya `ROLLED_BACK`, tabel bermasalah `FAILED` dan sisanya `SKIPPED`.
4. Setelah commit, program membaca view `dw.weather_hourly`, mencocokkan 36 kolom dengan hasil pandas menurut kunci kota dan waktu, lalu menjalankan kueri analitik. Nilai kosong hanya dianggap sama bila posisinya sama. Kegagalan verifikasi setelah commit menghentikan perintah. Hasil Load yang sudah tersimpan tetap dapat diperiksa.

Setiap proses menulis bukti di `logs/warehouse/<load_id>/`. Bandingkan dengan [hasil yang disimpan](../logs/examples/warehouse). Untuk membaca seluruh hasil kueri, jalankan [skrip SQL](../sql/analytics_queries.sql) di database analisis. Aplikasi analitik dapat membaca `dw.weather_hourly` atau memakai tabel bintang. Pilih satu keluaran ETL atau ELT per analisis agar setiap jam dihitung sekali.

| Uji lokal PostgreSQL 17 | Hasil |
|---|---|
| [Jumlah tabel dan kesesuaian log](../logs/examples/warehouse/01_counts.csv) | 6 dari 6 sesuai |
| [Integritas referensi](../logs/examples/warehouse/02_orphans.csv) | 0 kunci tanpa pasangan pada kelima dimensi |
| [Pembacaan kembali](../logs/examples/warehouse/roundtrip.json) | 210.528 observasi × 36 kolom, tanpa perbedaan |
| [Load kedua atas keluaran yang sama](../logs/examples/warehouse/replay_log.csv) | 0 penambahan atau koreksi |
| [Uji tambahan satu hari API](../logs/examples/warehouse/api_counts.csv) | 732 tanggal dan 210.816 observasi pada database uji tersendiri |

Tabel bersih operasional ETL dan ELT tetap memiliki 26 kolom. Sinkronisasi harian memakai jalur operasional. Perbarui warehouse secara terpisah dengan perintah di atas.
