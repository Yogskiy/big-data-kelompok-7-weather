# Delapan kueri analitik untuk curah hujan Jawa Barat

Jalankan [skrip SQL](../sql/analytics_queries.sql) setelah [Load ETL](warehouse.md). Hasil berikut berasal dari PostgreSQL lokal untuk 1 Januari 2024 sampai 31 Desember 2025 WIB. Tabel menampilkan sepuluh baris pertama atau seluruh hasil bila lebih pendek. Tautan CSV tersedia untuk setiap kueri.

Setiap baris fakta mewakili satu lokasi selama satu jam. [Empat KPI](analytical_questions.md) memakai ambang hujan ≥ 0,1 mm dan hujan lebat > 10 mm per jam. Sel kosong menunjukkan nilai yang belum tersedia. Persentase dihitung dari observasi model Open-Meteo.

## 1. Periksa jumlah baris

Cocokkan hitungan hasil Transform Python, hitungan setelah Load, dan hitungan tabel saat kueri dijalankan. Pilih proses Load terakhir yang berhasil.

[Hasil kueri 1](../logs/examples/warehouse/01_counts.csv)

| table_name | transform_rows | rows_after | actual_rows | matches |
|---|---|---|---|---|
| dim_date | 731 | 731 | 731 | True |
| dim_hour | 24 | 24 | 24 | True |
| dim_location | 12 | 12 | 12 | True |
| dim_rain | 5 | 5 | 5 | True |
| dim_weather | 28 | 28 | 28 | True |
| fact_weather_hourly | 210528 | 210528 | 210528 | True |

Semua tabel cocok. Sebanyak 731 tanggal, 24 jam per hari dan 12 lokasi menghasilkan 210.528 observasi. Dimensi cuaca menyimpan seluruh 28 kode referensi WMO yang didukung proyek.

## 2. Cari kunci tanpa pasangan

Uji kelima foreign key dengan LEFT JOIN dan hitung fakta yang tidak memiliki pasangan di dimensi.

[Hasil kueri 2](../logs/examples/warehouse/02_orphans.csv)

| dimension | orphans |
|---|---|
| dim_date | 0 |
| dim_hour | 0 |
| dim_location | 0 |
| dim_rain | 0 |
| dim_weather | 0 |

Semua hitungan nol. Setiap observasi dapat dihubungkan dengan tanggal, jam, lokasi, kategori cuaca dan intensitas hujan.

## 3. Ukur empat KPI bulanan

Hitung frekuensi hujan dan hujan lebat, curah hujan maksimum, serta persentase hujan berlanjut satu jam kemudian. Pasangkan jam berurutan per lokasi sebelum pengelompokan bulan.

[Hasil kueri 3](../logs/examples/warehouse/03_monthly.csv)

| month_start | city_hours | wet_hours | heavy_hours | peak_mm | wet_pairs | continuing_pairs | wet_pct | heavy_pct | persistence_pct |
|---|---|---|---|---|---|---|---|---|---|
| 2024-01-01 | 8928 | 4710 | 71 | 29.3 | 4710 | 4092 | 52.76 | 0.80 | 86.88 |
| 2024-02-01 | 8352 | 4455 | 78 | 22.0 | 4455 | 3844 | 53.34 | 0.93 | 86.29 |
| 2024-03-01 | 8928 | 4580 | 83 | 26.5 | 4580 | 3960 | 51.30 | 0.93 | 86.46 |
| 2024-04-01 | 8640 | 4406 | 65 | 21.8 | 4406 | 3816 | 51.00 | 0.75 | 86.61 |
| 2024-05-01 | 8928 | 2944 | 28 | 20.0 | 2944 | 2308 | 32.97 | 0.31 | 78.40 |
| 2024-06-01 | 8640 | 2771 | 13 | 18.2 | 2771 | 2178 | 32.07 | 0.15 | 78.60 |
| 2024-07-01 | 8928 | 1889 | 5 | 15.0 | 1889 | 1466 | 21.16 | 0.06 | 77.61 |
| 2024-08-01 | 8928 | 1305 | 4 | 14.8 | 1305 | 933 | 14.62 | 0.04 | 71.49 |
| 2024-09-01 | 8640 | 2305 | 29 | 24.4 | 2305 | 1850 | 26.68 | 0.34 | 80.26 |
| 2024-10-01 | 8928 | 2555 | 14 | 16.4 | 2555 | 1971 | 28.62 | 0.16 | 77.14 |

Pada Januari 2024, hujan tercatat pada 52,76% jam. Sebanyak 4.092 dari 4.710 pasangan yang dimulai saat hujan masih basah satu jam kemudian (86,88%). Puncak 29,3 mm merupakan maksimum satu jam.

## 4. Temukan tiga kejadian tertinggi per wilayah

Gunakan ROW_NUMBER untuk memilih tiga kejadian tertinggi per wilayah. Tanggal, jam dan kode lokasi memecahkan nilai seri. Satu lokasi dapat muncul beberapa kali.

[Hasil kueri 4](../logs/examples/warehouse/04_peaks.csv)

| region | city | date_wib | hour_wib | peak_mm | position |
|---|---|---|---|---|---|
| Bandung Raya | Bandung | 2024-01-07 | 12 | 27.9 | 1 |
| Bandung Raya | Cimahi | 2024-11-02 | 13 | 25.7 | 2 |
| Bandung Raya | Cimahi | 2024-01-07 | 12 | 22.7 | 3 |
| Bodebek | Bogor | 2025-09-17 | 15 | 25.4 | 1 |
| Bodebek | Bogor | 2025-09-10 | 16 | 24.8 | 2 |
| Bodebek | Depok | 2024-03-27 | 14 | 23.8 | 3 |
| Jawa Barat Selatan | Sukabumi | 2025-04-12 | 15 | 28.7 | 1 |
| Jawa Barat Selatan | Sukabumi | 2024-11-12 | 13 | 28.4 | 2 |
| Jawa Barat Selatan | Sukabumi | 2024-11-11 | 12 | 25.6 | 3 |
| Jawa Barat Tengah | Cianjur | 2024-03-03 | 14 | 26.5 | 1 |

Di Bandung Raya, puncak tertinggi terjadi di Bandung pada 7 Januari 2024 pukul 12.00 WIB dengan 27,9 mm. Dua kejadian tertinggi berikutnya terjadi di Cimahi.

## 5. Bandingkan bulan berurutan

Gunakan LAG untuk membandingkan persentase jam dengan hujan di atas 10 mm terhadap bulan sebelumnya. Hitung selisih dari angka sebelum pembulatan. Batasi hasil pada bulan lengkap.

[Hasil kueri 5](../logs/examples/warehouse/05_change.csv)

| month_start | heavy_pct | previous_pct | change_pp |
|---|---|---|---|
| 2024-01-01 | 0.795 |  |  |
| 2024-02-01 | 0.934 | 0.795 | 0.139 |
| 2024-03-01 | 0.930 | 0.934 | -0.004 |
| 2024-04-01 | 0.752 | 0.930 | -0.177 |
| 2024-05-01 | 0.314 | 0.752 | -0.439 |
| 2024-06-01 | 0.150 | 0.314 | -0.163 |
| 2024-07-01 | 0.056 | 0.150 | -0.094 |
| 2024-08-01 | 0.045 | 0.056 | -0.011 |
| 2024-09-01 | 0.336 | 0.045 | 0.291 |
| 2024-10-01 | 0.157 | 0.336 | -0.179 |

Pada Februari 2024 frekuensi hujan lebat naik 0,139 poin persentase terhadap Januari. Januari tidak memiliki pembanding. Nilai kosong menandakan perbandingan belum tersedia.

## 6. Urutkan jam dengan frekuensi hujan terendah

Hitung frekuensi per jam WIB di setiap lokasi dan tampilkan peringkat satu hingga tiga dengan RANK. Jam dengan frekuensi yang sama berbagi peringkat.

[Hasil kueri 6](../logs/examples/warehouse/06_ranking.csv)

| city | hour_wib | observations | wet_pct | position |
|---|---|---|---|---|
| Bandung | 7 | 731 | 6.70 | 1 |
| Bandung | 6 | 731 | 6.98 | 2 |
| Bandung | 8 | 731 | 8.48 | 3 |
| Banjar | 7 | 731 | 18.06 | 1 |
| Banjar | 6 | 731 | 21.07 | 2 |
| Banjar | 5 | 731 | 26.13 | 3 |
| Bekasi | 7 | 731 | 15.87 | 1 |
| Bekasi | 8 | 731 | 17.92 | 2 |
| Bekasi | 6 | 731 | 18.06 | 3 |
| Bogor | 7 | 731 | 12.31 | 1 |

Di Bandung, jam 07.00 WIB menempati urutan pertama dengan 6,70% dari 731 pengamatan. Ini merupakan pola historis untuk perencanaan kegiatan. Kondisi aktual tetap perlu diperiksa menjelang kegiatan.

## 7. Haluskan perubahan harian

Hitung rata-rata bergerak persentase jam hujan selama tujuh tanggal WIB terakhir. Setiap hari lengkap memiliki 288 pengamatan.

[Hasil kueri 7](../logs/examples/warehouse/07_moving.csv)

| date_wib | wet_pct | wet_pct_7d |
|---|---|---|
| 2024-01-01 | 47.92 |  |
| 2024-01-02 | 58.33 |  |
| 2024-01-03 | 83.33 |  |
| 2024-01-04 | 72.57 |  |
| 2024-01-05 | 71.88 |  |
| 2024-01-06 | 63.89 |  |
| 2024-01-07 | 69.44 | 66.77 |
| 2024-01-08 | 64.24 | 69.10 |
| 2024-01-09 | 46.18 | 67.36 |
| 2024-01-10 | 67.71 | 65.13 |

Enam hari pertama belum mempunyai riwayat tujuh hari. Pada 7 Januari 2024 rata-rata tujuh hari mencapai 66,77%, sedangkan frekuensi hari itu 69,44%.

## 8. Bandingkan wilayah, blok jam dan akhir pekan

Gabungkan fakta dengan dimensi lokasi, jam, dan tanggal untuk membandingkan blok enam jam pada Senin–Jumat dan Sabtu–Minggu.

[Hasil kueri 8](../logs/examples/warehouse/08_regions.csv)

| region | hour_block | is_weekend | city_hours | wet_pct | heavy_pct | peak_mm |
|---|---|---|---|---|---|---|
| Bandung Raya | 00–05 | False | 6276 | 15.52 | 0.00 | 8.5 |
| Bandung Raya | 00–05 | True | 2496 | 15.14 | 0.00 | 3.6 |
| Bandung Raya | 06–11 | False | 6276 | 19.92 | 0.10 | 16.5 |
| Bandung Raya | 06–11 | True | 2496 | 19.91 | 0.12 | 14.4 |
| Bandung Raya | 12–17 | False | 6276 | 68.91 | 1.72 | 22.4 |
| Bandung Raya | 12–17 | True | 2496 | 69.83 | 2.44 | 27.9 |
| Bandung Raya | 18–23 | False | 6276 | 43.13 | 0.14 | 17.3 |
| Bandung Raya | 18–23 | True | 2496 | 40.75 | 0.00 | 8.7 |
| Bodebek | 00–05 | False | 9414 | 23.18 | 0.03 | 12.5 |
| Bodebek | 00–05 | True | 3744 | 22.04 | 0.03 | 12.9 |

Di Bandung Raya saat akhir pekan, frekuensi hujan pukul 12.00–17.00 mencapai 69,83%, dibanding 19,91% pada 06.00–11.00. Perbedaan 49,92 poin persentase ini mendukung penjadwalan kegiatan pada pagi hari.
