# Data untuk prediksi hujan

## Pertanyaan yang bisa diuji

Pada akhir jam `t`, apakah presipitasi di lokasi yang sama pada jam `t+1` mencapai **0,1 mm**? Ambang dan horizon satu jam ini merupakan usulan awal. Prediksi jumlah hujan dalam mm atau hujan lebat di atas 10 mm adalah pertanyaan berbeda.

Sebagai contoh, pada 14 Oktober 2024 pukul 18.00 WIB di Bogor, `rain = 0` dan `showers = 15,8`. Aturan proyek menghasilkan 15,8 mm. Untuk prediksi yang dibuat pukul 17.00, angka 15,8 mm menentukan **label 1**. Semua nilai cuaca pukul 18.00 dikeluarkan dari masukan untuk prediksi itu.

## Tiga kegunaan data

| Data | Satu baris | Isi |
|---|---|---|
| Mentah | Kota dan jam WIB | Semua 23 kolom sumber termasuk nilai kosong, salju dan presipitasi asli |
| Bersih | Kota dan jam WIB | 26 kolom untuk audit dan analisis. ETL dan ELT memakai definisi yang sama |
| Contoh pelatihan | Kota, waktu prediksi dan waktu target | Informasi yang tersedia sampai jam prediksi, fitur riwayat dan satu label dari jam berikutnya |

Pertahankan keluaran bersih untuk semua jam, termasuk jam terakhir setiap kota. [Contoh SQL PostgreSQL](../sql/examples/rain_next_hour.sql) hanya membaca tabel ELT bersih. Kueri memasangkan jam berikutnya secara tepat per kota dan mengabaikan baris tanpa pasangan. Kolom target tidak disimpan di tabel bersih. Kueri juga bisa digunakan pada ETL dengan mengganti nama tabel dan mengonversi `time` ke `timestamp` WIB.

## Dari 23 menjadi 26 kolom

- **18 dipertahankan** — `city`, `time`, `latitude`, `longitude`, `elevation_m`, `temperature_2m`, `relative_humidity_2m`, `rain`, `showers`, `surface_pressure`, `cloud_cover`, `visibility`, `vapour_pressure_deficit`, `wind_speed_10m`, `weather_code` dan tiga suhu tanah. Waktu ELT dikonversi dari teks menjadi timestamp lokal.
- **3 dibersihkan** — `precipitation` dihitung dari `rain + showers`, `dew_point_2m` dibatasi pada suhu udara, dan hanya `precipitation_probability` kosong yang diisi dari 19 median tetap. Lihat [batas interpretasi](data_quality.md).
- **2 hanya disimpan di data mentah** — `snowfall` dan `snow_depth` bernilai nol sepanjang CSV ini.
- **5 ditambahkan** — `status_administratif`, `region`, `weather_label`, `rain_intensity_category` dan `vpd_stress_category`.

Jika perlu menelusuri imputasi, cocokkan `city` dan waktu dengan data mentah lalu periksa apakah probabilitas asli kosong. Pertimbangkan penanda `probability_imputed` dan waktu data tersedia dalam versi berikutnya. Skema saat ini belum menyimpannya.

## Memilih masukan

| Kelompok | Kandidat awal yang tersedia sampai jam t | Alasan |
|---|---|---|
| Kelembapan dan suhu | Suhu udara, kelembapan relatif, titik embun, VPD | Menggambarkan kondisi udara. Beberapa fitur saling berkaitan |
| Atmosfer | Tutupan awan, tekanan permukaan, perubahan tekanan selama 3 jam, jarak pandang dan kecepatan angin | Menggambarkan perubahan cuaca setempat |
| Riwayat hujan | Presipitasi jam t, jumlah 3 jam terakhir, lalu uji jendela 6 atau 24 jam | Membandingkan dengan pola hujan yang baru terjadi |
| Tempat dan waktu | Lokasi, elevasi, jam WIB dan bulan | Mewakili variasi antarwilayah dan musim |
| Opsional | Suhu tanah 0, 6, 18 cm | Uji apakah membantu saat validasi |

Gunakan `city` dan kedua waktu untuk menentukan baris dan pembagian data. Hanya fitur yang dipilih boleh masuk model. Kolom `target_time_wib` dan `rain_next_hour` bukan masukan. Saat data belum tersedia tepat pada akhir jam, geser batas fitur ke jam terakhir yang sudah tersedia.

**Risiko kebocoran target.** Jangan mengambil `rain`, `showers`, `precipitation`, kode cuaca, kategori atau variabel lain dari jam yang hendak diprediksi. Hindari `precipitation_probability` dalam model awal. Nilai isian memakai status hujan pada jam tersebut dan median dari dua tahun penuh. Nilai asli merupakan prakiraan penyedia yang bisa dijadikan pembanding terpisah jika waktu terbitnya diketahui. Imputasi fitur model, penskalaan dan pemilihan fitur harus dipelajari dari data latih saja.

## Pemeriksaan awal CSV 2024–2025

[Notebook EDA prediksi hujan](../notebooks/EDA_Prediksi_Hujan.ipynb) memakai 2024 untuk eksplorasi fitur dan 2025 untuk evaluasi berdasarkan waktu target. Pada 2025, prediksi persistensi mencapai F1 hujan 0,822 dan akurasi 85,3%. Prediksi kelas mayoritas mencapai akurasi 58,7% dan melewatkan seluruh jam hujan. Gunakan kedua prediksi ini sebagai pembanding saat mengevaluasi model.

- 84.322 dari 210.528 observasi memiliki presipitasi hasil rekonsiliasi minimal 0,1 mm (40,05%).
- Setelah memasangkan jam berikutnya, tersedia 210.516 pasangan dan 84.320 label positif. Dua belas jam terakhir tanpa pasangan, satu per lokasi, tidak diberi label kering.
- Tiga jam awal setiap lokasi belum memiliki riwayat lengkap untuk perubahan tekanan tiga jam. Pertahankan nilai kosong sampai tahap persiapan model. Jangan mengisinya menggunakan jam mendatang.
- Contoh pembagian berdasarkan **waktu target** adalah 2024 untuk latihan, 2025 untuk validasi dan 2026 untuk pengujian akhir setelah cakupan disamakan. Gunakan batas tanggal yang sama untuk semua kota. Bandingkan dengan prediksi sederhana bahwa jam berikutnya sama dengan jam ini. Laporkan precision, recall, F1 dan kesalahan per kota.

[Open-Meteo Historical Forecast](https://open-meteo.com/en/docs/historical-forecast-api) menggabungkan keluaran model cuaca. Label di atas mengukur hujan menurut data model. Untuk mengukur ketepatan terhadap hujan di lapangan, cocokkan dengan pengamatan stasiun yang sesuai. CSV ini hanya mencatat waktu cuaca, tanpa waktu rilis model. Sinkronisasi H−2 mendukung eksperimen historis. Prediksi operasional membutuhkan sumber terkini dan pencatatan kapan setiap masukan benar-benar tersedia.
