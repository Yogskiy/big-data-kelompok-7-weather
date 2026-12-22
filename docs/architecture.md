# Arsitektur pemrosesan cuaca

## Satu sumber bersama

Dua belas CSV asli digabungkan tanpa mengubah nilai, dengan satu baris per kota dan jam. Impor pertama mengisi `source.weather_raw` dari CSV 2024–2025. Pembaruan berikutnya mengakses Open-Meteo satu kali per lokasi untuk setiap batch hingga 31 hari. Semua jam mengikuti WIB.

Pembaruan otomatis mencari hari pertama yang belum lengkap, mengambil ulang sedikitnya tiga hari terakhir dalam rentang yang tersedia, dan berhenti pada H−2. Tanggal eksplisit boleh sampai kemarin WIB. Kunci utama `(city, time)` membuat koreksi jam yang sama memperbarui baris lama. Tabel sumber menyimpan nilai mentah terbaru untuk setiap jam. Riwayat revisi per baris tidak disimpan.

ETL dan ELT membaca tabel yang sama. Pengambilan API tidak bergantung pada keberhasilan salah satu jalur.

## Dua jalur

| Tabel PostgreSQL | Peran | Ukuran historis |
|---|---|---|
| `source.weather_raw` | Sumber gabungan yang terus bertambah | 210.528 × 23 |
| `etl.weather_hourly` | Hasil pembersihan pandas | 210.528 × 26 |
| `etl.city_summary` | Hasil agregasi pandas | 12 × 10 |
| `elt.bronze_raw` | Salinan mentah yang dimuat oleh ELT | 210.528 × 23 |
| `elt.silver_clean` | Hasil transformasi SQL atas Bronze | 210.528 × 26 |
| `elt.gold_city_summary` | Hasil agregasi SQL atas Silver | 12 × 10 |

Pada SQLite, pemisah skema menjadi garis bawah. Sebagai contoh, `elt.silver_clean` menjadi `elt_silver_clean`. Tabel `reference.cities` dan `reference.weather_codes` memasok metadata dan label untuk SQL. Pandas membaca CSV referensi yang sama.

### Contoh satu jam di Bogor

Pada 14 Oktober 2024 pukul 18.00 WIB, **Bronze** menyimpan nilai sumber sebagaimana diterima. Kolom `precipitation` bernilai 0 mm, `rain` bernilai 0 mm, dan `showers` bernilai 15,8 mm. Data ini tetap tersedia untuk audit.

**Silver** memakai aturan proyek `rain + showers` dan menghasilkan 15,8 mm dengan kategori hujan lebat. Jam dan lokasi tetap sama. [Kueri Silver](../src/elt/sql/silver.sql) juga memperbaiki titik embun, mengisi probabilitas kosong, dan menambahkan label.

**Gold** menghitung ringkasan dari seluruh baris Silver. Jam tersebut menyumbang 15,8 mm ke total Bogor dan menambah satu jam dengan hujan di atas 10 mm. Untuk 2024–2025, [kueri Gold](../src/elt/sql/gold.sql) menghasilkan 10.047,7 mm dan 117 jam di atas ambang itu untuk Bogor.

Jalur ETL menghitung kedua hasil akhir dengan [pandas](../src/etl/transform.py) sebelum menyimpannya. ETL tidak membaca tabel ELT.

## Pemulihan setelah gangguan

1. Penyimpanan data mentah dan penambahan tanggal ke `source.pending` berlangsung dalam satu transaksi. Setiap tanggal memiliki entri terpisah untuk ETL dan ELT.
2. Setiap jalur memproses tanggalnya dalam satu transaksi. Jika transaksi gagal, hasil sebelumnya tetap tersimpan dan antrean jalur itu tetap tersedia. Jalur lain tetap mendapat kesempatan berjalan.
3. Jalankan kembali `python main.py` untuk memproses antrean yang tersisa tanpa mengunduh ulang. Jika pengunduhan API terputus, jalankan kembali `python main.py --sync` untuk melanjutkan pengisian.
4. Saat kedua jalur dipilih, program membandingkan semua nilai keluaran setelah keduanya selesai. Perbedaan membuat perintah gagal. Setelah memperbaiki aturan yang bermasalah, jalankan `python main.py --rebuild`.

Penulisan data per jam mencakup tanggal antrean serta baris dengan probabilitas mentah kosong karena median dapat berubah. Pandas masih membaca seluruh riwayat ke memori untuk menghitung median dan ringkasan. SQL menghitung median dari seluruh Bronze dan merangkum seluruh Silver. Perhatikan penggunaan memori dan waktu eksekusi seiring bertambahnya data.
