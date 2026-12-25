# Kualitas data dan batas interpretasi

## Pemeriksaan sebelum penyimpanan

Setiap batch harus berisi tepat satu baris untuk setiap pasangan lokasi dan jam yang diharapkan. Program memeriksa zona waktu respons API, kelengkapan kolom wajib, kode WMO, persentase, dan nilai hujan negatif. Kolom mentah yang boleh kosong adalah `precipitation`, `precipitation_probability`, `snowfall`, dan `snow_depth`.

ELT memeriksa tabel mentah sebelum menyelesaikan Transform. ETL memeriksa kunci hasil Transform sebelum Load dan memvalidasi tabel bersih di dalam transaksi Load. Setiap kota harus memiliki semua jam dari 00.00 hari pertama hingga 23.00 hari terakhir dalam WIB. Kunci unik, format jam, jumlah dan batas waktu setiap kota diperiksa bersama. Pemeriksaan ini mendeteksi jam hilang, termasuk ketika tabel mentah dan bersih sama-sama berisi waktu 00.30 sebagai pengganti 00.00. Tanggal terakhir mengikuti rentang yang tersimpan. Status lengkap tidak menjamin data sudah diperbarui hingga H−2.

## Aturan bersama ETL dan ELT

| Variabel | Aturan |
|---|---|
| Presipitasi | Jumlah `rain + showers` dibulatkan ke dua desimal |
| Titik embun | Ambil nilai terkecil antara titik embun dan suhu udara |
| Probabilitas | Jika kosong, gunakan median dari baris yang memiliki kode WMO dan status hujan yang sama |
| Intensitas hujan | 0 mm kering, hingga 5 mm ringan, hingga 10 mm sedang, hingga 20 mm lebat, di atas 20 mm sangat lebat |
| VPD | Di bawah 0,4 kPa rendah, 0,4–1,2 optimal, di atas 1,2 hingga 2 sedang, di atas 2 tinggi |

Status hujan memakai presipitasi hasil rekonsiliasi di atas 0 mm. Jika median kelompok tidak tersedia, pemrosesan gagal dan data sumber tetap bisa diaudit. [Sebanyak 19 median tetap](../config/precipitation_medians.csv) berasal dari 176.400 probabilitas yang terisi di CSV 2024–2025. Sebanyak 34.128 nilai kosong diabaikan saat menghitung median. Sebagai contoh, saat hujan nilai pengganti untuk kode WMO 53 adalah 85% dan untuk kode 55 adalah 88%. Angka 0% yang teramati tetap 0%. Pembaruan API tidak menghitung ulang median. [Pengujian](../tests/test_medians.py) menghitung ulang setiap kelompok langsung dari CSV untuk memeriksa referensi. Untuk pemodelan prediktif, hitung ulang imputasi hanya dari data latih dan hindari penggunaan informasi hujan pada jam yang diprediksi.

Kategori VPD adalah indikator eksploratif. Kebutuhan tanaman bergantung pada jenis dan tahap pertumbuhannya. Analisis risiko banjir juga memerlukan informasi tambahan seperti kondisi sungai dan drainase.

## Mengapa menghitung ulang hujan?

Pada 183.744 baris dari 1 Januari 2024 hingga 29 September 2025, `precipitation` selalu sama dengan `rain`. Dalam 41.213 baris di antaranya, `showers` bernilai positif. Sejak 30 September hingga akhir 2025, hanya 10 dari 26.784 baris yang berbeda lebih dari 0,05 mm dari `rain + showers`, dengan selisih maksimum 0,1 mm. Perubahan pola sudah terlihat di CSV sebelum periode tambahan API tahun 2026.

Pengecekan ulang ke API untuk 29–30 September 2025 menghasilkan nilai yang sama dengan CSV untuk ketiga kolom pada semua 96 pasangan kota dan jam di Bogor dan Bandung. Contoh akumulasi harian di Bogor dalam mm ditampilkan di bawah.

| Tanggal WIB | Presipitasi asli | Rain | Showers | Hasil penjumlahan |
|---|---:|---:|---:|---:|
| 29 September 2025 | 24,8 | 24,8 | 31,8 | 56,6 |
| 30 September 2025 | 7,9 | 1,3 | 6,6 | 7,9 |

[Dokumentasi Open-Meteo](https://open-meteo.com/en/docs/historical-forecast-api) memasukkan hujan, hujan konvektif dan salju ke dalam presipitasi. Dalam CSV ini kedua kolom salju selalu nol. Proyek memakai jumlah dua komponen hujan sebagai definisi yang konsisten, sambil menyimpan nilai mentah untuk audit. Penyebab perubahan pola belum terkonfirmasi. Periksa kembali asumsi ini saat berganti lokasi, sumber atau model cuaca.

## Acuan pengujian historis

Angka berikut hanya berlaku pada CSV 2024–2025. Pemeriksaan operasional mengikuti jumlah data yang benar-benar tersimpan.

| Pemeriksaan | Sumber | Hasil bersih |
|---|---:|---:|
| Baris | 210.528 | 210.528 |
| Probabilitas kosong | 34.128 | 0 |
| Selisih presipitasi terhadap jumlah komponennya di atas 0,05 mm | 41.223 | 0 |
| Titik embun melebihi suhu udara | 11 | 0 |
| Jam per lokasi yang melampaui 10 mm, dijumlahkan di 12 lokasi | 759 | 1.157 |
| Jumlah nilai presipitasi di seluruh baris untuk pemeriksaan konsistensi (mm) | 69.283,90 | 108.129,40 |

Penjumlahan lintas lokasi digunakan untuk pemeriksaan data. Nilai tersebut tidak mewakili tinggi curah hujan seluruh Jawa Barat. Perubahan besar pada jumlah jam hujan lebat menunjukkan pentingnya menguji aturan presipitasi terhadap data pembanding sebelum menarik kesimpulan tentang banjir.
