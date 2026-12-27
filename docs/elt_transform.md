# Analisis hujan dengan ELT di PostgreSQL

Bagian ini menjelaskan eksperimen mandiri dengan salinan mentah lengkap. [Versi Supabase](supabase_analytics.md) memakai kembali keluaran ELT operasional dan rumus SQL fitur yang sama dalam view privat.

Pada riwayat 2024–2025, SQL menghasilkan **210.528 baris × 36 kolom** dan **288 ringkasan lokasi per bulan**. Seluruh [enam pemeriksaan akhir](../logs/examples/elt/validation.csv) lulus. [Perbandingan dengan ETL](../logs/examples/elt/comparison.json) menemukan nol kunci hilang dan nol jam dengan nilai berbeda.

## Menjalankan analisis

Gunakan Python 3.12 dan database PostgreSQL 15 atau lebih baru. Siapkan satu database kosong khusus analisis, misalnya `weather_analysis`, dengan hak membuat skema, tabel dan view. Contoh PowerShell ini mengasumsikan PostgreSQL sudah berjalan. Sesuaikan URL dengan akun lokal dan simpan kredensial di luar Git.

```powershell
python -m pip install -r requirements.txt
$env:WEATHER_ANALYSIS_DATABASE_URL = "postgresql://user:password@127.0.0.1:5432/weather_analysis"
python -m src.elt.analysis --compare
```

Perintah membaca `WEATHER_ANALYSIS_DATABASE_URL` secara khusus. Tabel bersih operasional di Supabase dan jadwal harian tetap terpisah. Untuk melihat bukti tanpa koneksi, buka [notebook ELT](../notebooks/ELT_Pipeline.ipynb), jalankan persiapan dan **Analisis ELT**, lalu berhenti sebelum **Koneksi operasional**. Untuk menghitung ulang di Colab, simpan URL database analisis yang dapat dijangkau Colab dalam Secrets dan aktifkan `JALANKAN_ANALISIS`. Alamat `127.0.0.1` di Colab merujuk ke runtime Colab.

| Percobaan | Opsi tambahan untuk `python -m src.elt.analysis --compare` | Hasil |
|---|---|---|
| Historis | Tanpa opsi | 12 lokasi × 17.544 jam |
| Arsip API | `--api-log logs/examples/openmeteo.jsonl` | [210.816 jam lokasi](../logs/examples/elt/api_comparison.json) sampai 1 Januari 2026, tanpa akses jaringan ke API |
| API baru | `--through 2026-01-01` | Unduh sejak 1 Januari 2026 hingga tanggal pilihan dalam WIB, maksimal kemarin. Setiap batch mencakup paling banyak 31 hari |
| Duplikat | `--demo-duplicates` | [212.633 baris masukan menjadi 210.528](../logs/examples/elt/demo_transform_log.csv) setelah deduplikasi |

Setiap eksekusi membangun ulang hasil analisis dari riwayat dan berkas API yang dipilih. Gunakan `--api-log` berulang dari batch tertua ke terbaru untuk cakupan lengkap. Pilih salah satu antara arsip atau unduhan baru. Jalankan kembali tanpa opsi API untuk mengembalikan periode historis. Berkas keluaran utama adalah `data/output/elt/features.csv`, sedangkan demonstrasi menulis `features_demo.csv`. Keduanya memperbarui tabel analisis yang sama jika memakai database yang sama.

## Extract dan Load

[Python](../src/elt/analysis_load.py) membaca [sumber](sources.md) beserta berkas konfigurasi. Pengunduhan API memakai kode wilayah untuk mengenali lokasi permintaan. Program memeriksa status, nama berkas, direktori dan SHA-256 sebelum membaca kembali arsip. PostgreSQL menerima nilai CSV melalui `COPY` dengan pemeriksaan header dan menyimpan dokumen JSON utuh. Pembentukan baris cuaca, konversi tipe, penggabungan, pembersihan dan perhitungan fitur berlangsung di SQL setelah Load.

| [Tabel tujuan](../src/elt/sql/analysis/00_storage.sql) | Isi |
|---|---|
| `raw.weather_history` | 23 kolom teks dari CSV 2024–2025 dan nomor urut baris |
| `raw.weather_json` | Dokumen Wilayah.id berisi 27 wilayah dan setiap respons Open-Meteo yang dipilih |
| `raw.weather_sites` | Koordinat dan klasifikasi 12 lokasi |
| `raw.weather_codes` | Kode WMO dan label |
| `raw.weather_medians` | Median tetap 2024–2025 untuk probabilitas yang kosong |

Setiap tabel mentah menyimpan `_source_file`, `_loaded_at` dan sidik berkas `_snapshot`. Setiap berkas dimuat dalam transaksi tersendiri. [Log Load](../logs/examples/elt/load_log.csv) di `meta.load_log` mencatat sumber, format, ukuran, baris, kolom, tipe fisik, waktu, durasi dan status. Untuk JSON, `source_rows` dan `source_cols` menghitung isi data, sedangkan `stored_rows` menghitung dokumen. Lihat [contoh API](../logs/examples/elt/api_load_log.csv). Status `REUSED` berarti salinan identik tersedia dan dipakai kembali. `FAILED` mencatat kegagalan pemuatan. Hanya sumber yang terdaftar untuk `run_id` berjalan yang diproses.

## Transform dengan SQL

[Program ELT](../src/elt/analysis.py) mengisi parameter kolom dari [definisi bersama](../src/common/analysis_schema.py) lalu menjalankan skrip berurutan dalam satu transaksi. [Log waktu](../logs/examples/elt/transform_log.csv) di `meta.transform_log` memuat jumlah baris hasil tiap langkah. Tabel kerja sementara dibuang saat transaksi selesai.

| Langkah | Perhitungan PostgreSQL |
|---|---|
| [01 · Baca sumber](../src/elt/sql/analysis/01_sources.sql) | Gabungkan nama lengkap Kota/Kabupaten dengan Wilayah.id. Uraikan larik JSON menurut posisi jam dan satukan dengan CSV menggunakan `UNION ALL`. Pastikan panjang larik sama, lokasi dikenal dan zona waktu sesuai WIB. |
| [02 · Deduplikasi](../src/elt/sql/analysis/02_deduplicate.sql) | `ROW_NUMBER()` per lokasi dan jam mengutamakan baris asli, waktu muat pada proses berjalan, lalu urutan baris terakhir. Wajib ada tepat 24 jam per tanggal untuk setiap lokasi. |
| [03 · Pembersihan](../src/elt/sql/analysis/03_clean.sql) | [SQL per jam](../src/elt/sql/weather_hourly.sql) menggabungkan referensi, membatasi titik embun pada suhu udara, menghitung `round(rain + showers, 2)` dan memakai `COALESCE` untuk mengisi probabilitas kosong sesuai kode WMO dan status hujan. |
| [04 · Fitur](../src/elt/sql/analysis/04_features.sql) | Tambahkan kode wilayah, tanda pencilan, skala 0–1 untuk kelembapan dan awan, intensitas ordinal 0–4, jam dan bulan WIB, akumulasi hujan tiga jam, perubahan tekanan tiga jam dan selisih suhu dengan titik embun. |
| [05 · Validasi](../src/elt/sql/analysis/05_validate.sql) | Uji enam aturan pada data masukan dan hasil SQL. Simpan jumlah pelanggaran di `meta.weather_quality`. Kegagalan membatalkan pembaruan `mart.elt_weather_features` dan mempertahankan hasil sebelumnya. |
| [06 · Agregasi](../src/elt/sql/analysis/06_monthly.sql) | Bentuk view `mart.elt_weather_monthly` untuk empat [indikator hujan](analytical_questions.md). |

Fitur per jam hanya memakai data hingga jam berjalan pada lokasi yang sama. Dua jam pertama per lokasi belum memiliki tiga observasi hujan dan tiga jam pertama belum memiliki nilai tekanan pembanding. Pemeriksaan menerima tepat 24 dan 36 nilai kosong tersebut. Lihat [rumus dan satuan](etl_transform.md#standardisasi-dan-lima-fitur).

SQL menghitung [kuartil acuan](../logs/examples/elt/iqr.csv) dengan `percentile_cont` atas 40.861 jam hujan tahun 2024. Q1 = 0,1 dan Q3 = 1,5 mm. Batas atas IQR adalah 3,6 mm. Seluruh 7.598 jam di atas batas dipertahankan dan ditandai. Definisi hujan lebat tetap di atas 10 mm per jam.

## Validasi dan perbandingan

| Aturan | Pelanggaran sebelum | Sesudah |
|---|---:|---:|
| Kunci lokasi dan jam unik | 0 | 0 |
| Kelengkapan kolom wajib dan jendela waktu | 34.128 | 0 |
| Rentang nilai | 11 | 0 |
| Tipe kolom, termasuk waktu | 1 | 0 |
| Kesesuaian dengan referensi | 0 | 0 |
| [Distribusi per lokasi](../logs/examples/elt/distribution.csv) | 12 | 0 |

Pengukuran awal dilakukan setelah pembacaan kolom numerik, saat waktu sumber masih bertipe teks. Distribusi menggunakan [acuan dan toleransi ETL](etl_transform.md#enam-aturan-validasi). Pada [uji duplikat](../logs/examples/elt/demo_validation.csv), SQL menyalin setiap baris ke-100 ke tabel sementara dengan penanda khusus. Pemeriksaan menolak salinan yang lolos deduplikasi. CSV dan tabel mentah tetap asli.

Opsi `--compare` berjalan setelah transaksi SQL berhasil. [Pembanding](../src/elt/analysis_compare.py) menghitung ulang [ETL Python](etl_transform.md) dari CSV, referensi dan berkas API yang sama. Ia memeriksa urutan 36 kolom, keunikan dan kecocokan kedua kunci serta kesamaan tepat 34 nilai lain. Dua nilai kosong pada posisi yang sama dianggap cocok. Perbedaan menghasilkan status keluar gagal dan rincian per kolom di `comparison.json`. Perbandingan ini terpisah dari validasi transaksi SQL. Semua log lokal tersimpan di `logs/elt_transform/<run_id>/`.

## Ringkasan bulanan

[Hasil bulanan](../logs/examples/elt/monthly.csv) mengelompokkan lokasi dan bulan menurut waktu awal WIB. `city_hours` menghitung jam teramati, `wet_hours` jam dengan curah hujan ≥ 0,1 mm, dan `heavy_hours` jam di atas 10 mm. `wet_pct` dan `heavy_pct` memakai seluruh jam sebagai penyebut. `peak_mm` mencatat curah hujan maksimum per jam.

SQL memasangkan jam saat ini dengan jam berikutnya menggunakan `LEAD` sebelum mengelompokkan per bulan. `wet_pairs` menghitung jam hujan yang memiliki pengamatan satu jam kemudian, termasuk saat berganti bulan. `continuing_pairs` menghitung pasangan yang masih hujan. `persistence_pct` adalah persentase pasangan yang masih hujan. Untuk beberapa lokasi, jumlahkan pembilang dan penyebut terlebih dahulu. Pada riwayat 2024–2025, 69.715 dari 84.312 pasangan masih hujan satu jam kemudian atau **82,69%**. Angka ini menggambarkan riwayat cuaca model dan belum mengukur akurasi prediksi.
