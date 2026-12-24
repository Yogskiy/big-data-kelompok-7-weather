# Pemrosesan cuaca dengan ETL dan ELT

## Data yang sama, dua urutan kerja

CSV historis memuat satu baris untuk setiap kota dan jam selama 2024–2025. Mulai 1 Januari 2026, [Open-Meteo](../src/ingestion/openmeteo.py) menyediakan pembaruan per jam untuk 12 lokasi yang sama. Setiap batch berisi maksimal 31 hari. Zona waktu yang digunakan adalah Asia/Jakarta (WIB).

## ELT · Extract, Load, Transform

1. **Extract**. [Modul Python](../src/elt/extract.py) memeriksa riwayat yang sudah tersedia. Jika tabel mentah kosong, pandas membaca CSV. Jika riwayat belum lengkap, program berhenti agar penyebabnya bisa diperiksa. Opsi API menggunakan requests untuk mengambil satu respons per kota dalam setiap batch.
2. **Load**. [Validasi](../src/common/validation.py) memeriksa kunci dan kelengkapan data. [Modul Load](../src/elt/load.py) menyimpan nilai asli ke `cuaca_jabar_elt_raw` melalui psycopg2. Kunci `(city, time)` memungkinkan pembaruan jam yang sama tanpa duplikasi. Nilai probabilitas kosong tetap kosong.
3. **Transform**. PostgreSQL menjalankan [SQL pembersihan](../src/elt/sql/weather_hourly.sql) untuk seluruh tabel mentah, menggabungkan tiga referensi, dan membandingkan hasil dengan data bersih menggunakan `EXCEPT`. Hanya baris baru atau berubah yang ditulis. [Ringkasan per kota](../src/elt/sql/city_summary.sql) dihitung saat view dibaca.

[Notebook Colab](../notebooks/ELT_Pipeline.ipynb) dan perintah `python main.py --postgres` memakai fungsi yang sama. Keduanya memeriksa isi referensi terhadap berkas di `config/`. Setiap proses penulisan data mentah diselesaikan sebelum Transform. Jika Transform gagal, hasil bersih sebelumnya tetap tersedia. Perbaiki masalah dan ulangi perintah tanpa `--sync` untuk menggunakan data mentah yang sudah disimpan.

[Orkestrasi ELT](../src/elt/pipeline.py) memakai pemeriksaan [referensi dan imputasi](../src/elt/validation.py), [kalender](../src/common/validation.py), serta [laporan](../src/elt/report.py) untuk notebook. [Jalur SQLite](../src/elt/sqlite.py) menangani antrean pengujian lokal. Berkas `postgres.py` hanya menjaga kompatibilitas impor notebook versi sebelumnya.

## ETL · Extract, Transform, Load

1. **Extract**. Python membaca CSV dan pembaruan API melalui penyimpanan lokal SQLite.
2. **Transform**. [pandas dan NumPy](../src/etl/transform.py) membersihkan data di komputer dan memakai berkas referensi yang sama. ETL tidak membaca tabel mentah ELT di Supabase.
3. **Load**. Dengan opsi `--postgres --pipeline etl`, psycopg2 mengirim hanya data bersih per jam ke `cuaca_jabar_etl_clean`.

## Objek di skema public Supabase

| Nama | Jenis | Isi |
|---|---|---|
| `cuaca_jabar_elt_raw` | Tabel | 23 kolom asli CSV dan API |
| `cuaca_jabar_elt_clean` | Tabel | 26 kolom hasil SQL |
| `cuaca_jabar_etl_clean` | Tabel | 26 kolom hasil pandas |
| `ref_metadata_kota_jabar` | Tabel | Status administratif dan wilayah 12 lokasi |
| `ref_wmo_weather_codes` | Tabel | 28 kode dan label cuaca |
| `ref_precipitation_medians` | Tabel | 19 median tetap dari CSV 2024–2025 |
| `cuaca_jabar_elt_city_summary` | View | Ringkasan hasil ELT per kota |
| `cuaca_jabar_etl_city_summary` | View | Ringkasan hasil ETL per kota |

[Migrasi](../sql/migrations/001_transition.sql) mengganti nama tiga tabel data tanpa menyalin ulang observasi. Dua ringkasan lama tetap tersimpan di skema `weather_archive`. Kedua view menggunakan hak akses pemanggil. Tidak ada kebijakan akses publik baru. Kolom waktu mengikuti [kamus data](data_dictionary.md).

## Contoh satu jam di Bogor

Pada 14 Oktober 2024 pukul 18.00 WIB di Bogor, nilai asli `precipitation` dan `rain` adalah 0 mm, sedangkan `showers` mencapai 15,8 mm. Kedua jalur menghasilkan 15,8 mm dan kategori hujan lebat. ETL menghitungnya di Python sebelum mengirim data ke Supabase. ELT menyimpan ketiga angka asli dan menghitung hasil di PostgreSQL.

## Pembaruan dan perbandingan lokal

Opsi `--sync` mencari hari yang belum lengkap, mengambil ulang tiga hari terakhir yang tersedia untuk menerima koreksi, lalu berhenti pada H−2. Rentang eksplisit boleh sampai kemarin WIB. Notebook mengambil satu batch per eksekusi. CLI memproses seluruh rentang dalam beberapa batch. Saat kedua jalur dijalankan bersamaan, keduanya menerima respons API yang sama.

Tanpa `--postgres`, program menyimpan sumber dan antrean tanggal di SQLite untuk pengujian. Setiap jalur memproses tanggal dalam transaksi terpisah. Jika satu jalur gagal, tanggalnya tetap mengantre. Ulangi `python main.py` untuk melanjutkan dan membandingkan seluruh hasil kedua jalur. Saat membandingkan keluaran Supabase, pilih rentang waktu yang sama karena kedua jalur bisa diperbarui secara terpisah.
