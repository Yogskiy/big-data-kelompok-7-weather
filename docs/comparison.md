# Perbandingan ETL dan ELT untuk data hujan

**Hasil lokal** kedua jalur sama pada semua 219.456 pasangan kota dan jam hingga 31 Januari 2026. Tidak ada selisih pada 26 kolom per jam maupun pada 12 ringkasan kota. Untuk pembaruan Januari, ETL membutuhkan rata-rata 3,36 detik dan ELT 7,01 detik. Perbedaan ini berlaku untuk kode dan mesin yang diuji.

[Buka notebook perbandingan di Colab](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/Perbandingan_ETL_ELT.ipynb) · [Hasil pengukuran CSV](benchmark.csv) · [Kode pemeriksaan](../src/comparison.py)

## Mengapa jumlah baris Colab berbeda?

| Hasil yang tersimpan | Tanggal terakhir (WIB) | Observasi | Jam per lokasi |
|---|---|---:|---:|
| [ETL dari Colab](https://github.com/Yogskiy/big-data-kelompok-7-weather/blob/872766388915ef86c0eeea79703d6c7258b93ac2/notebooks/ETL_Pipeline.ipynb) | 31 Januari 2026 | 219.456 | 18.288 |
| [ELT dari Colab](https://github.com/Yogskiy/big-data-kelompok-7-weather/blob/a1253539667b2cfd5e01f1b39a939001d6345df5/notebooks/ELT_Pipeline.ipynb) | 20 Desember 2026 | 312.480 | 26.040 |

Kedua periode dimulai 1 Januari 2024. ELT mencakup 323 hari tambahan. Selisih 93.024 baris tepat sama dengan 323 × 12 kota × 24 jam. Bagian validasi ETL melaporkan 326 hari tersisa karena batas pengambilan API saat eksekusi adalah 23 Desember, tiga hari lebih baru dari tanggal terakhir ELT.

Pemeriksaan ulang memakai CSV asli dan data Open-Meteo untuk 1–31 Januari 2026. Transformasi lokal menghasilkan angka yang sama dengan delapan pemeriksaan kualitas, kedua contoh perubahan dan seluruh 12 ringkasan kota pada notebook ETL. Keempat titik embun yang melebihi suhu udara diperbaiki. Dari 8.928 observasi tambahan, 4.692 memiliki hujan ≥ 0,1 mm dan 52 memiliki hujan > 10 mm.

Notebook menyimpan ringkasan dan contoh. Pemeriksaan seluruh baris dilakukan pada PostgreSQL lokal. Untuk memeriksa isi Supabase saat ini, jalankan bagian berikut dengan koneksi yang memiliki hak baca.

## Pemeriksaan tanpa menulis ke database

Gunakan notebook perbandingan atau setel `WEATHER_DATABASE_URL` sebelum menjalankan salah satu perintah berikut.

```powershell
python compare.py --read-only
python compare.py --read-only --through 2026-01-31
```

1. Program membuka satu transaksi PostgreSQL `REPEATABLE READ, READ ONLY`. Semua kueri melihat keadaan database yang sama. Tidak ada inisialisasi skema maupun panggilan API.
2. Perbandingan dimulai pada 1 Januari 2024 dan berakhir pada tanggal terakhir yang tersedia di kedua tabel, atau tanggal pilihan yang lebih awal. `coverage` menunjukkan jumlah dan tanggal terakhir masing-masing tabel.
3. Waktu teks ETL dan timestamp ELT dicocokkan dalam WIB. `only_etl` dan `only_elt` menghitung kunci yang hanya muncul di satu jalur. `different` menghitung baris dengan kunci sama dan nilai berbeda. `by_column` merinci kolomnya. Satu baris bisa berbeda pada beberapa kolom. Pemeriksaan juga menghitung jumlah jam yang diharapkan dan kunci yang tidak valid.
4. Jika kedua tabel berakhir pada tanggal perbandingan, program memeriksa view ringkasan yang ada. Untuk periode lebih pendek, [rumus yang sama](../src/elt/sql/city_summary.sql) diterapkan pada rentang terpilih di masing-masing jalur.
5. `match: true` berarti semua pemeriksaan sesuai pada periode tersebut. CLI mengembalikan kode 1 jika terjadi perbedaan. Kesesuaian hasil tidak mengukur ketepatan model cuaca terhadap hujan di lapangan.

## Kinerja dan pembaruan bertahap

![Waktu dan memori Python serta PostgreSQL untuk lima skenario](benchmark.svg)

| Skenario | Baris masuk per jalur | Baris Transform ETL | Baris Transform ELT | Baris bersih baru atau berubah per jalur | ETL (detik) | ELT (detik) |
|---|---:|---:|---:|---:|---:|---:|
| CSV 2024–2025 | 210.528 | 210.528 | 210.528 | 210.528 | 28,21 | 32,37 |
| Tambah Januari 2026 | 8.928 | 8.928 | 219.456 | 8.928 | 3,36 | 7,01 |
| Ulang 29–31 Januari | 864 | 864 | 219.456 | 0 | 2,48 | 5,90 |
| Koreksi satu observasi | 864 | 864 | 219.456 | 1 | 2,38 | 5,98 |
| Pulihkan nilai asal | 864 | 864 | 219.456 | 1 | 2,42 | 5,93 |

Pada pembaruan Januari, ETL membersihkan 8.928 baris di Python. ELT menjalankan SQL atas seluruh 219.456 baris mentah untuk mendeteksi perbedaan dengan tabel bersih. Keduanya hanya menulis hasil bersih yang baru atau berubah. Pemeriksaan kualitas dan view ringkasan masih membaca riwayat kedua jalur. Kolom Transform menghitung baris masukan proses pembersihan berdasarkan cakupan kode, bukan jumlah operasi baca fisik.

ETL memakai lebih banyak memori Python saat impor CSV (sekitar 393 MiB dibanding 327 MiB). Saat pembaruan Januari, proses PostgreSQL yang melayani ETL memakai sekitar 75 MiB dan ELT 242 MiB. Untuk prediksi hujan, pilih satu keluaran per jam agar data yang sama tidak masuk dua kali. Kedua hasil lokal memuat 89.014 jam dengan hujan ≥ 0,1 mm dan 1.209 jam di atas 10 mm.

## Cara mengulang pengukuran

Gunakan Python 3.12 dan PostgreSQL lokal. Siapkan database **kosong dan khusus pengujian** di loopback. Setel `WEATHER_TEST_DATABASE_URL` untuk database ini. Perintah benchmark membuat tabel dan menyimpan data uji di sana. Gunakan database kosong lain untuk pengulangan dan untuk tes integrasi.

```powershell
python -m pip install -r requirements-benchmark.txt
python compare.py --benchmark
```

Perintah tersebut mengambil data Januari sekali dari [Open-Meteo](https://open-meteo.com/en/docs/historical-forecast-api) untuk kedua jalur. Untuk memakai unduhan yang sama lintas eksekusi, gunakan `--snapshot`. Jika berkas belum ada, program mengunduh dan memvalidasi data lalu menyimpannya. Jika berkas sudah ada, kedua jalur memakai isi CSV tersebut tanpa menghubungi API.

```powershell
python compare.py --benchmark --snapshot data/local/january.csv
Copy-Item data/output/benchmark.csv data/output/benchmark-etl-first.csv
# Arahkan WEATHER_TEST_DATABASE_URL ke database kosong kedua sebelum menjalankan baris berikut.
python compare.py --benchmark --snapshot data/local/january.csv --elt-first
```

Setiap eksekusi menulis `data/output/benchmark.csv`. Simpan hasil pertama sebelum mengulang. [CSV laporan](benchmark.csv) menggabungkan kedua pengukuran dengan penanda urutan. Pada skenario koreksi, program menambah 1 mm pada `showers` di satu observasi uji, lalu memulihkannya pada skenario terakhir. CSV sumber tidak disentuh.

### Batas pengukuran

- Dua percobaan pada Windows 11, Python 3.12.16, pandas 2.3.3, NumPy 2.5.5 dan PostgreSQL 19.0 lokal dengan `shared_buffers` 128 MiB dan `work_mem` 4 MiB. ETL berjalan lebih dulu pada percobaan pertama dan ELT pada percobaan kedua. Grafik dan tabel menampilkan rata-rata.
- [Pengukuran](../src/benchmark.py) memakai proses Python dan koneksi PostgreSQL baru per jalur dan skenario. Waktu mencakup pembacaan CSV pada impor awal, pemilihan tanggal untuk pembaruan, transformasi, penulisan, dan validasi jalur. Persiapan skema, pembukaan koneksi, pengambilan API, serta pemeriksaan kesamaan antartabel berada di luar waktu tersebut.
- Memori adalah RSS puncak yang teramati pada interval 20 ms, termasuk memori awal proses. Pengukuran PostgreSQL terbatas pada proses yang menangani koneksi jika terlihat oleh sistem operasi. Memori bersama bisa terhitung di beberapa proses. Jangan menjumlahkan dua kolom memori untuk mengukur seluruh penggunaan mesin.
- Hasil lokal dipengaruhi cache, beban sistem dan konfigurasi PostgreSQL. Pengukuran ini tidak mencakup latensi koneksi Colab ke Supabase. Data API juga dapat berubah setelah tanggal pengambilan.
