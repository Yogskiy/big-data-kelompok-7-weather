# Pemrosesan cuaca dengan ETL dan ELT

## Satu sumber bersama

Dua belas CSV asli digabungkan tanpa mengubah nilai, dengan satu baris per kota dan jam. Impor pertama mengisi `source.weather_raw` dari CSV 2024–2025. Pembaruan berikutnya mengakses Open-Meteo satu kali per lokasi untuk setiap batch hingga 31 hari. Semua jam mengikuti WIB.

Pembaruan otomatis mencari hari pertama yang belum lengkap, mengambil ulang sedikitnya tiga hari terakhir dalam rentang yang tersedia, dan berhenti pada H−2. Tanggal eksplisit boleh sampai kemarin WIB. Kunci utama `(city, time)` membuat koreksi jam yang sama memperbarui baris lama. Tabel sumber menyimpan nilai mentah terbaru untuk setiap jam. Riwayat revisi per baris tidak disimpan.

ETL dan ELT membaca tabel yang sama. Pengambilan API tidak bergantung pada keberhasilan salah satu jalur.

## ETL · Extract, Transform, Load

1. **Extract** — Python menjalankan `SELECT` pada `source.weather_raw` dan membaca hasilnya ke DataFrame pandas.
2. **Transform** — [pandas dan NumPy](../src/etl/transform.py) membersihkan nilai cuaca, menambahkan kategori, dan menghitung ringkasan per kota di memori.
3. **Load** — Python menyimpan kedua hasil ke SQLite melalui `sqlite3` atau ke PostgreSQL melalui `psycopg2`.

## ELT · Extract, Load, Transform

1. **Extract** — [Kueri SELECT](../src/elt/extract.py) memilih baris dari `source.weather_raw` untuk tanggal yang menunggu pemrosesan ELT.
2. **Load** — [Perintah INSERT … SELECT](../src/elt/load.py) memuat baris tersebut ke `elt.weather_raw` tanpa mengubah nilai cuaca. Database menjalankan Extract dan Load dalam satu perintah SQL.
3. **Transform** — SQLite atau PostgreSQL menjalankan [SQL pembersihan per jam](../src/elt/sql/weather_hourly.sql), kemudian [SQL ringkasan per kota](../src/elt/sql/city_summary.sql).

## Tabel yang digunakan

| Tabel PostgreSQL | Peran | Ukuran historis |
|---|---|---|
| `source.weather_raw` | Sumber gabungan yang terus bertambah | 210.528 × 23 |
| `etl.weather_hourly` | Hasil pembersihan pandas | 210.528 × 26 |
| `etl.city_summary` | Hasil agregasi pandas | 12 × 10 |
| `elt.weather_raw` | Data mentah setelah Load | 210.528 × 23 |
| `elt.weather_hourly` | Data per jam setelah Transform dengan SQL | 210.528 × 26 |
| `elt.city_summary` | Ringkasan per kota dari data per jam | 12 × 10 |

Pada SQLite, pemisah skema menjadi garis bawah. Sebagai contoh, `elt.weather_hourly` menjadi `elt_weather_hourly`. Tabel `reference.cities` dan `reference.weather_codes` memasok metadata dan label untuk SQL. Pandas membaca CSV referensi yang sama.

### Contoh satu jam di Bogor

Untuk Bogor pada 14 Oktober 2024 pukul 18.00 WIB, kedua jalur membaca `precipitation` sebesar 0 mm, `rain` sebesar 0 mm, dan `showers` sebesar 15,8 mm. Pada tahap Transform, penjumlahan `rain + showers` menghasilkan 15,8 mm dengan kategori hujan lebat.

ETL menghitung nilai 15,8 mm sebelum Load. ELT memuat ketiga nilai asli terlebih dahulu, lalu menghitung 15,8 mm di database. Pada kedua jalur, jam ini termasuk dalam 117 jam dengan hujan di atas 10 mm di Bogor selama 2024–2025.

## Pemulihan setelah gangguan

1. Penyimpanan data mentah dan penambahan tanggal ke `source.pending` berlangsung dalam satu transaksi. Setiap tanggal memiliki entri terpisah untuk ETL dan ELT.
2. Setiap jalur memproses tanggalnya dalam satu transaksi. Jika transaksi gagal, hasil sebelumnya tetap tersimpan dan antrean jalur itu tetap tersedia. Jalur lain tetap mendapat kesempatan berjalan.
3. Jalankan kembali `python main.py` untuk memproses antrean yang tersisa tanpa mengunduh ulang. Jika pengunduhan API terputus, jalankan kembali `python main.py --sync` untuk melanjutkan pengisian.
4. Saat kedua jalur dipilih, program membandingkan semua nilai keluaran setelah keduanya selesai. Perbedaan membuat perintah gagal. Setelah memperbaiki aturan yang bermasalah, jalankan `python main.py --rebuild`.

Penulisan data per jam mencakup tanggal antrean serta baris dengan probabilitas mentah kosong karena median dapat berubah. ETL membaca seluruh riwayat ke memori untuk menghitung median dan ringkasan. ELT menghitung median dari seluruh data mentah dan merangkum seluruh data bersih di database.
