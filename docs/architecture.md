# Pemrosesan cuaca dengan ETL dan ELT

## Data yang sama, dua urutan kerja

CSV historis memuat satu baris untuk setiap kota dan jam selama 2024–2025. Mulai 1 Januari 2026, [Open-Meteo](../src/ingestion/openmeteo.py) menyediakan pembaruan per jam untuk 12 lokasi yang sama. Setiap batch berisi maksimal 31 hari. Zona waktu yang digunakan adalah Asia/Jakarta (WIB).

Kedua jalur memeriksa nama lokasi terhadap [referensi wilayah](sources.md) saat membaca riwayat atau mengambil pembaruan. Setiap respons API disimpan sebagai JSON asli sebelum pembacaan `hourly`. Program kemudian membentuk 23 kolom untuk pemrosesan. Arsip JSON mencakup metadata dan satuan tambahan yang tidak masuk tabel mentah ELT. Kode wilayah dipakai dalam nama berkas dan log. Kolom di Supabase tetap sama.

Untuk analisis hujan dengan 36 kolom, [ETL](etl_transform.md) menghitung fitur dengan pandas. [ELT](elt_transform.md) memuat seluruh dokumen JSON dan CSV ke database analisis tersendiri, lalu menghitung fitur dan ringkasan bulanan dengan SQL. Perbandingan membaca sumber yang sama untuk kedua perhitungan. Bagian berikut menjelaskan pemrosesan operasional dengan 26 kolom bersih.

## ELT · Extract, Load, Transform

1. **Extract**. [Modul Python](../src/elt/extract.py) memeriksa riwayat yang sudah tersedia. Jika tabel mentah kosong, pandas membaca CSV. Jika riwayat belum lengkap, program berhenti agar penyebabnya bisa diperiksa. Opsi API menggunakan requests untuk mengambil satu respons per kota dalam setiap batch.
2. **Load**. [Validasi](../src/common/validation.py) memeriksa kunci dan kelengkapan data. [Modul Load](../src/elt/load.py) menyimpan nilai asli ke `cuaca_jabar_elt_raw` melalui psycopg2. Kunci `(city, time)` memungkinkan pembaruan jam yang sama tanpa duplikasi. Nilai probabilitas kosong tetap kosong.
3. **Transform**. PostgreSQL menjalankan [SQL pembersihan](../src/elt/sql/weather_hourly.sql) untuk seluruh tabel mentah, menggabungkan tiga referensi, dan membandingkan hasil dengan data bersih menggunakan `EXCEPT`. Hanya baris baru atau berubah yang ditulis. [Ringkasan per kota](../src/elt/sql/city_summary.sql) dihitung saat view dibaca.

[Notebook Colab](../notebooks/ELT_Pipeline.ipynb) dan perintah `python main.py --postgres` memakai fungsi yang sama. Keduanya memeriksa isi referensi terhadap berkas di `config/`. Setiap proses penulisan data mentah diselesaikan sebelum Transform. Jika Transform gagal, hasil bersih sebelumnya tetap tersedia. Perbaiki masalah dan ulangi perintah tanpa `--sync` untuk menggunakan data mentah yang sudah disimpan.

[Orkestrasi ELT](../src/elt/pipeline.py) memakai pemeriksaan [referensi dan imputasi](../src/elt/validation.py), [kalender](../src/common/validation.py), serta [laporan](../src/elt/report.py) untuk notebook. [Jalur SQLite](../src/elt/sqlite.py) menangani antrean pengujian lokal. Berkas `postgres.py` hanya menjaga kompatibilitas impor notebook versi sebelumnya.

## ETL · Extract, Transform, Load

1. **Extract**. [Python](../src/etl/extract.py) membaca jumlah jam per tanggal dari `cuaca_jabar_etl_clean`. Jika ada tanggal historis yang belum lengkap, program membaca dan memvalidasi CSV asli, lalu memilih tanggal tersebut. Untuk pembaruan sejak 1 Januari 2026, requests mengambil data langsung dari Open-Meteo. ETL bisa berjalan meskipun tabel mentah ELT kosong.
2. **Transform**. [pandas dan NumPy](../src/etl/transform.py) membersihkan batch di komputer atau runtime Colab menggunakan referensi di `config/`. [Laporan](../src/etl/report.py) memperlihatkan perubahan pada pasangan kota dan jam yang sama sebelum data dikirim.
3. **Load**. [psycopg2](../src/etl/load.py) mengirim hanya 26 kolom bersih ke `cuaca_jabar_etl_clean`. PostgreSQL menambahkan pasangan baru dan hanya memperbarui pasangan lama bila nilainya berbeda. Validasi memeriksa cakupan hingga akhir batch, nilai hasil pembersihan dan jumlah observasi dalam view. Kegagalan membatalkan transaksi batch tersebut.

[Notebook ETL](../notebooks/ETL_Pipeline.ipynb) dan `python main.py --postgres --pipeline etl --sync` menggunakan tabel tujuan yang sama untuk menentukan tanggal berikutnya. Keduanya dapat dilanjutkan dari komputer atau runtime baru tanpa berkas SQLite. Misalnya, untuk memperbaiki satu jam yang hilang pada 29 Februari 2024, Python memproses kembali 288 baris tanggal itu saja. Bila nilai lain tetap, tahap Load menambah satu baris dan melewati 287 baris identik.

## Warehouse ETL untuk analisis hujan

[Load analitik ETL](warehouse.md) menerima 36 kolom hasil pandas dan membentuk satu tabel fakta beserta lima dimensi pada skema `dw`. View `dw.weather_hourly` mengembalikan urutan kolom asli untuk verifikasi. [Kueri analitik](warehouse_queries.md) menguji keterhubungan dimensi dan mengukur pola hujan. Warehouse serta hasil analisis ELT di skema `mart` memakai database analisis terpisah dari sinkronisasi harian.

## Analisis di Supabase

[Publikasi harian](supabase_analytics.md) memakai kembali nilai dari kedua tabel bersih. ETL menghitung fitur di Python dan menyimpan hasil tambahan pada `dw.fact_hourly_features`. ELT menghitung fitur dalam view PostgreSQL dari tabel bersih ELT. View `dw.weather_hourly` dan `mart.elt_weather_features` menyediakan 36 kolom yang dibandingkan sebelum transaksi analisis selesai.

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

[Penjadwalan batch](../src/ingestion/incremental.py) memeriksa 288 kunci kota dan jam per hari. Dengan `--sync`, tanggal yang dipilih adalah gabungan hari yang belum lengkap dan tiga hari terakhir hingga batas pembaruan. Batas bawaan adalah H−2 WIB. Tanggal lengkap di antara dua celah dilewati. Gunakan `--from-date` bersama `--through` untuk meminta rentang tertentu hingga kemarin WIB. Pastikan data sebelum tanggal awal sudah lengkap.

Notebook mengambil satu batch per eksekusi. CLI memproses seluruh rentang dalam beberapa batch. Pada `--postgres --pipeline both --sync`, program memeriksa tabel mentah ELT dan tabel bersih ETL secara terpisah. Untuk tanggal yang dibutuhkan kedua jalur, [program](../main.py) membagikan satu respons API yang sama. Setiap jalur menyimpan batch dalam transaksinya sendiri. Jika koneksi terputus, ulangi perintah untuk melanjutkan dari cakupan yang tersimpan.

Tanpa `--postgres`, program menyimpan sumber dan antrean tanggal di SQLite untuk pengujian. Setiap jalur memproses tanggal dalam transaksi terpisah. ETL membersihkan hanya tanggal dalam antrean lalu menghitung ringkasan dari seluruh hasil bersih. Jika satu jalur gagal, tanggalnya tetap mengantre. Ulangi `python main.py` untuk melanjutkan dan membandingkan seluruh hasil kedua jalur. Saat membandingkan keluaran Supabase, pilih rentang waktu yang sama karena kedua jalur bisa diperbarui secara terpisah.
