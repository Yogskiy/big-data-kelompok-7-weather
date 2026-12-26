# Kamus data

[Kamus data warehouse ETL](warehouse_dictionary.md) memuat nama, tipe, contoh, arti dan sumber setiap kolom pada fakta, dimensi dan log Load. Lihat juga [diagram relasi](warehouse.md#erd).

Ekspor [fitur analisis ETL](etl_transform.md#standardisasi-dan-lima-fitur) dan [ELT](elt_transform.md) mempertahankan 26 kolom bersih, menulis waktu WIB dalam format `YYYY-MM-DD HH:MM:SS` dan menambah sepuluh kolom. Saat membaca CSV, tetapkan tipe `kode_wilayah` sebagai teks. PostgreSQL menyimpan waktu di `mart.elt_weather_features` sebagai `timestamptz`. Ekspor SQL menulis boolean sebagai `t` atau `f`. Lihat juga [arti kolom ringkasan bulanan](elt_transform.md#ringkasan-bulanan).

Setiap baris mewakili satu titik grid model untuk satu jam. [Daftar lokasi](../config/cities.csv) menyimpan koordinat permintaan. Kolom pada data mentah menyimpan koordinat dan elevasi grid yang dikembalikan Open-Meteo.

## Data mentah di sumber dan tabel ELT

| Kolom | Arti dan satuan |
|---|---|
| `city` | Nama kota atau kabupaten |
| `time` | Waktu lokal WIB dalam format `YYYY-MM-DDTHH:MM` pada CSV, data mentah, dan keluaran ETL. PostgreSQL menyimpan waktu keluaran ELT sebagai `timestamp` lokal WIB |
| `latitude`, `longitude` | Derajat desimal |
| `elevation_m` | Elevasi dalam meter |
| `temperature_2m`, `dew_point_2m` | Suhu udara dan titik embun pada 2 m dalam °C |
| `relative_humidity_2m` | Kelembapan relatif dalam persen |
| `precipitation` | Presipitasi per jam dari sumber dalam mm |
| `rain`, `showers` | Komponen hujan skala luas dan hujan konvektif dalam mm |
| `snowfall`, `snow_depth` | Salju turun dalam cm dan kedalaman salju dalam m |
| `precipitation_probability` | Probabilitas presipitasi dalam persen, dapat kosong di sumber |
| `surface_pressure` | Tekanan permukaan dalam hPa |
| `cloud_cover` | Tutupan awan dalam persen |
| `visibility` | Jarak pandang dalam m |
| `vapour_pressure_deficit` | Defisit tekanan uap (VPD) dalam kPa |
| `wind_speed_10m` | Kecepatan angin pada 10 m dalam km/jam |
| `weather_code` | Kode cuaca WMO sesuai [tabel referensi](../config/weather_codes.csv) |
| `soil_temperature_0cm`, `soil_temperature_6cm`, `soil_temperature_18cm` | Suhu tanah pada tiga kedalaman dalam °C |

## Keluaran per jam

Pada tahap Transform, ETL dan ELT menghapus dua kolom salju dan menambahkan lima kolom berikut. Kolom `precipitation`, `dew_point_2m`, dan `precipitation_probability` mengikuti [aturan pembersihan](data_quality.md).

| Kolom | Isi |
|---|---|
| `status_administratif`, `region` | Status kota atau kabupaten dan pengelompokan wilayah |
| `weather_label` | Deskripsi kode cuaca |
| `rain_intensity_category` | Kategori intensitas berdasarkan presipitasi hasil rekonsiliasi |
| `vpd_stress_category` | Kategori kondisi transpirasi berdasarkan VPD |

## Ringkasan kota

Setiap baris menyimpan `city`, `status_administratif`, `region`, dan `elevation_m` dari jam pertama yang tersedia, disertai enam statistik untuk seluruh periode.

| Kolom | Arti |
|---|---|
| `total_observasi` | Jumlah jam |
| `suhu_rata2_c` | Rata-rata suhu udara dalam °C |
| `total_curah_hujan_mm` | Jumlah presipitasi dalam mm |
| `hujan_maks_per_jam_mm` | Presipitasi tertinggi dalam satu jam, dalam mm |
| `jam_hujan_lebat` | Jumlah jam dengan presipitasi di atas 10 mm |
| `vpd_rata2_kpa` | Rata-rata VPD dalam kPa |
