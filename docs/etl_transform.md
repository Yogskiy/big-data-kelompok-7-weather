# Transform ETL untuk analisis hujan

Untuk 2024–2025, setiap lokasi menghasilkan 17.544 jam. Setelah Transform, **210.528 baris × 36 kolom** tersedia untuk analisis. Enam pemeriksaan lulus. Dua puluh enam kolom pertama memuat nilai bersih yang sama dengan ETL operasional. Waktu pada hasil analisis ditulis sampai detik dalam WIB. Sepuluh kolom berikutnya berisi kode wilayah, penanda pencilan, dua hasil normalisasi, satu kode ordinal, dan lima fitur cuaca.

[Analisis ELT](elt_transform.md) menghitung 36 kolom yang sama dalam PostgreSQL. Opsi `--compare` pada perintah ELT menjalankan ulang perhitungan Python pada masukan yang sama.

Setelah Transform, [Load ke warehouse ETL](warehouse.md) memeriksa data dan membentuk lima dimensi serta fakta per jam. Perintah `python -m src.etl.warehouse` mencakup Transform dan Load.

## Menjalankan ulang

Dengan Python 3.12 dari akar proyek, jalankan perintah berikut. Kedua percobaan menggunakan [sumber lokal](sources.md) dan tidak memerlukan kredensial atau koneksi database.

```powershell
python -m pip install -r requirements-eda.txt
python -m src.etl.analysis
python -m src.etl.analysis --demo-duplicates
```

| Perintah atau berkas | Isi |
|---|---|
| `data/output/etl/features.csv` | Keluaran analisis utama dari perintah pertama |
| `data/output/etl/features_demo.csv` | Hasil percobaan duplikat yang terpisah |
| `logs/transform/<run_id>/` | Status proses, langkah, persentase kosong, validasi, distribusi, batas IQR dan boxplot |
| `python -m src.etl.analysis --through 2026-01-01` | Opsional. Ambil data API sejak 1 Januari 2026 sampai batas inklusif dan hitung ulang seluruh riwayat ke `features.csv` |

Gunakan perintah pertama untuk mengembalikan cakupan 2024–2025. Opsi API membaca riwayat lengkap agar fitur tiga jam pada awal Januari tetap memakai jam terakhir Desember. Ini adalah ekspor analisis terpisah. `main.py`, proses Load ke Supabase dan sinkronisasi harian tetap menggunakan kontrak 26 kolom. Jangan menggabungkan keluaran ETL dan ELT dengan menjumlahkan barisnya.

## Pembersihan dan penggabungan

1. [Program analisis](../src/etl/analysis.py) membaca CSV dan referensi Wilayah.id. Program menafsirkan waktu sumber dalam `Asia/Jakarta`, mengeluarkan kunci tanpa kota atau waktu valid, lalu mempertahankan **baris terakhir** untuk setiap pasangan `(city, time)`. Ini mengikuti urutan berkas dan batch karena CSV tidak mencatat waktu penerbitan. Pemeriksaan kalender menghentikan ekspor bila masih ada jam yang hilang atau bergeser.
2. [Transformasi bersama](../src/etl/transform.py) menentukan presipitasi dari `round(rain + showers, 2)`, membatasi titik embun pada suhu udara dan mengisi probabilitas kosong dari 19 median tetap per kode WMO dan status hujan. Nilai probabilitas nol yang teramati dipertahankan. Kolom salju tetap di data sumber. Bila komponen hujan, kategori WMO, referensi wajib atau median untuk imputasi tidak tersedia, perbaiki sumber sebelum mengulang. Memaksakan kategori cuaca tertentu dapat mengubah hasil imputasi.
3. Left join melalui `city`, `weather_code`, serta pasangan `(weather_code, is_raining)` menambahkan metadata lokasi, label cuaca dan median. [Pemetaan administratif](locations.csv) memakai nama lengkap Kota/Kabupaten sebelum dicocokkan dengan setiap jam melalui `city`. Semua join jam ke referensi bersifat banyak-ke-satu. Masing-masing mempertahankan 210.528 baris dengan nol kegagalan pencocokan. Sebanyak 15 wilayah lain di JSON berada di luar cakupan.
4. [Log langkah](../logs/examples/transform/steps.csv) menunjukkan jumlah baris masuk dan keluar, durasi dalam detik dan alasan tiap operasi. Kolom `affected` menghitung baris yang dikoreksi, dikeluarkan, ditandai atau ditambahkan. Untuk join, kolom ini menghitung baris tanpa pasangan. Nol pada langkah yang berlaku untuk semua baris berarti tidak ada kasus khusus yang dihitung.

### Percobaan duplikat terkontrol

CSV asli memiliki nol duplikat. Mode demonstrasi mengambil sampel acak 1% tanpa pengembalian dengan seed 13, menyalin seluruh 23 nilai dan menandai salinan `is_synthetic=True` di memori. Sebanyak 2.105 salinan ditempatkan sebelum data asli. [Log demonstrasi](../logs/examples/transform/demo_steps.csv) memperlihatkan perubahan 210.528 → 212.633 → 210.528. Pemeriksaan menolak salinan yang lolos. Percobaan ini menunjukkan pengulangan pengiriman, sementara kasus nilai bertentangan diuji terpisah dalam [tes](../tests/test_etl_analysis.py). Tidak ada observasi sintetis dalam CSV hasil. Pada pengujian lokal, berkas hasil kedua percobaan identik.

## Pencilan dan distribusi

![Boxplot jam hujan sebelum dan sesudah rekonsiliasi dengan pagar IQR acuan](../logs/examples/transform/boxplots.png)

[Batas acuan](../logs/examples/transform/iqr.csv) dihitung dari 40.861 jam dengan presipitasi hasil rekonsiliasi minimal 0,1 mm pada 2024. Jam kering dikeluarkan hanya dari perhitungan kuartil agar banyaknya nilai nol tidak mendominasi batas intensitas. Pembaruan 2025 dan seterusnya tidak mengubah acuan ini.

Dengan Q1 = 0,1 dan Q3 = 1,5 mm, IQR = 1,4 mm. Pagar Q1 − 1,5 × IQR dan Q3 + 1,5 × IQR adalah −2,0 dan 3,6 mm. Sebanyak **7.598 jam** pada 2024–2025 ditandai karena melewati pagar. Nilai tepat 3,6 mm tetap di dalam pagar. Kejadian ekstrem relevan bagi analisis hujan, sehingga nilainya dipertahankan. Ambang [KPI hujan lebat](analytical_questions.md) tetap di atas 10 mm.

Kedua boxplot memakai kelompok jam basah masing-masing. Perubahan sebaran berasal dari rekonsiliasi komponen hujan. Jumlah jam basah berubah dari 70.898 menjadi 84.322. Jam di atas 10 mm naik dari 759 menjadi 1.157 (+52,4%). [Catatan kualitas](data_quality.md) menjelaskan perubahan pola komponen sumber. Verifikasi lapangan tetap memerlukan data stasiun.

## Standardisasi dan lima fitur

| Kolom tambahan | Tipe dan rumus | Kegunaan |
|---|---|---|
| `kode_wilayah` | Teks, misalnya `32.03` | Menjaga identitas kota atau kabupaten secara konsisten |
| `is_rain_outlier` | Boolean, intensitas jam basah di luar pagar IQR | Menandai nilai yang perlu ditinjau |
| `relative_humidity_2m_norm` | Numerik, kelembapan relatif ÷ 100 | Skala 0–1 dengan batas fisik tetap |
| `cloud_cover_norm` | Numerik, tutupan awan ÷ 100 | Skala yang sama tanpa memakai statistik masa mendatang |
| `rain_intensity_code` | Bilangan bulat ordinal 0–4 | Mempertahankan urutan kering, ringan, sedang, lebat, sangat lebat. Jarak antarkode tidak menyatakan selisih mm |
| `hour_wib` | Bilangan bulat, jam dari waktu WIB | Membandingkan waktu kegiatan dalam sehari |
| `month_wib` | Bilangan bulat, bulan dari waktu WIB | Membandingkan pola musiman |
| `rain_mm_last_3h` | Numerik, jumlah presipitasi pada t−2, t−1, t dalam mm | Mengukur akumulasi hujan terbaru |
| `pressure_change_3h` | Numerik, tekanan pada t dikurangi tekanan pada t−3 dalam hPa | Mengukur perubahan kondisi atmosfer |
| `dew_point_gap_c` | Numerik, suhu udara dikurangi titik embun dalam °C | Memperkirakan kedekatan udara dengan kondisi jenuh |

Normalisasi Min-Max menggunakan minimum 0% dan maksimum 100%. Kolom asli dipertahankan. [Fitur riwayat](../src/etl/features.py) hanya memakai jam yang berurutan dalam satu lokasi sampai waktu t. Dua jam awal per lokasi belum memiliki jumlah tiga jam dan tiga jam awal belum memiliki perubahan tekanan. Sebanyak 24 dan 36 nilai kosong tersebut disengaja. Saat membangun model, pisahkan label t+1 dan pelajari imputasi fitur dari data latih saja.

## Enam aturan validasi

| [Aturan](../src/etl/quality.py) | Sebelum | Sesudah |
|---|---:|---:|
| Kunci kota dan jam unik | PASS · 0 | PASS · 0 |
| Kolom wajib lengkap dan jendela sesuai | FAIL · 34.128 | PASS · 0 |
| Waktu, titik embun, persentase, intensitas dan rentang fitur valid | FAIL · 11 | PASS · 0 |
| Tipe data sesuai, termasuk waktu WIB | FAIL · 1 | PASS · 0 |
| Lokasi, ID wilayah dan kode cuaca sesuai referensi yang tersedia | PASS · 0 | PASS · 0 |
| Distribusi per lokasi sesuai acuan | FAIL · 12 | PASS · 0 |

Untuk distribusi, bandingkan rata-rata suhu dengan sumber unik per kota (toleransi 0,01 °C) dan rata-rata presipitasi dengan jumlah komponen sumber (toleransi 0,005 mm, setengah satuan pembulatan). Proporsi jam basah dan hujan lebat harus sama dengan hasil komponen yang dibulatkan, dengan toleransi numerik 10⁻⁹ poin persentase. Perbandingan ini menguji konsistensi terhadap definisi proyek. Angka sebelum dan sesudah tetap dilaporkan agar besarnya koreksi terlihat.

Lihat [validasi asli](../logs/examples/transform/validation.csv), [validasi demonstrasi](../logs/examples/transform/demo_validation.csv), [distribusi per lokasi](../logs/examples/transform/distribution.csv) serta [persentase kosong dan tipe setiap kolom](../logs/examples/transform/missing.csv). Sel kosong pada kolom yang ditambah atau dihapus berarti kolom belum atau tidak lagi tersedia pada tahap tersebut. Ekspor hanya berjalan setelah semua pemeriksaan akhir lulus.
