# Cuaca Jawa Barat · ETL dan ELT

Proyek Big Data Kelompok 7 mengolah data cuaca per jam di 12 kota dan kabupaten Jawa Barat sebagai persiapan untuk prediksi hujan. Kedua jalur membaca sumber yang sama dan menyimpan hasil secara terpisah.

Analisis membantu pengelola kegiatan luar ruang memilih waktu dan lokasi berdasarkan frekuensi hujan, hujan lebat, intensitas maksimum, dan peluang hujan berlanjut satu jam kemudian. Lihat [empat pertanyaan analitik, rumus KPI dan pembanding](docs/analytical_questions.md).

## Urutan proses dan alat yang digunakan

```mermaid
flowchart LR
    subgraph elt["ELT"]
        direction LR
        D["Extract<br/>Python · pandas · requests"] --> E["Load<br/>psycopg2 · Supabase"]
        E --> F["Transform<br/>SQL · PostgreSQL"]
    end
    subgraph etl["ETL"]
        direction LR
        A["Extract<br/>Python · pandas · requests"] --> B["Transform<br/>pandas + NumPy"]
        B --> C["Load<br/>psycopg2 · Supabase"]
    end
    classDef extract fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    classDef transform fill:#f3e8ff,stroke:#9333ea,color:#581c87
    classDef load fill:#dcfce7,stroke:#16a34a,color:#14532d
    class A,D extract
    class B,F transform
    class C,E load
    style etl fill:#f8fafc,stroke:#94a3b8,color:#0f172a
    style elt fill:#f8fafc,stroke:#94a3b8,color:#0f172a
```

**ELT (Extract, Load, Transform)** mengambil CSV dan pembaruan API di Python. Supabase menyimpan baris asli di `cuaca_jabar_elt_raw`. SQL di PostgreSQL membersihkan data ke `cuaca_jabar_elt_clean` dan menghitung ringkasan kota melalui view.

**ETL (Extract, Transform, Load)** memakai CSV dan API yang sama. Python membersihkan data secara lokal dengan pandas dan NumPy sebelum mengirim hasil ke `cuaca_jabar_etl_clean`.

## Keluaran analisis di Supabase

[Analisis harian](docs/supabase_analytics.md) menyediakan hasil ETL melalui `dw.weather_hourly` dan hasil ELT melalui `mart.elt_weather_features`. Keduanya memuat **36 kolom** untuk lokasi dan jam yang sama. Ringkasan bulanan tersedia di `mart.elt_weather_monthly`. Pilih satu jalur per analisis. Kedua tabel bersih operasional tetap berisi 26 kolom.

Supabase menggunakan view privat dan menyimpan fitur tambahan ETL secara terpisah untuk menghemat ruang. Bagian notebook dan percobaan mandiri berikut memakai **database eksperimen tersendiri** untuk Load analitik dengan `WEATHER_ANALYSIS_DATABASE_URL`. Jangan gunakan URL Supabase operasional sebagai URL eksperimen.

## Google Colab

| Notebook | Alur | Hasil |
|---|---|---|
| [Buka ETL di Colab](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/ETL_Pipeline.ipynb) · [Lihat notebook](notebooks/ETL_Pipeline.ipynb) | CSV dan API → pandas dan NumPy → PostgreSQL | `cuaca_jabar_etl_clean` |
| [Buka ELT di Colab](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/ELT_Pipeline.ipynb) · [Lihat notebook](notebooks/ELT_Pipeline.ipynb) | CSV dan API → PostgreSQL → SQL | `cuaca_jabar_elt_raw` dan `cuaca_jabar_elt_clean` |

1. Gunakan runtime CPU baru untuk tiap notebook. Simpan URL PostgreSQL di Colab Secrets sebagai `WEATHER_DATABASE_URL`. Izinkan akses untuk notebook yang dipilih. Keduanya memakai skema proyek yang sudah tersedia dan memuat modul Python dari commit di sel pertama.
2. Jalankan semua sel. **Notebook dapat menulis ke database pilihan**. ETL hanya membutuhkan akses baca dan tulis ke tabel bersih ETL serta akses baca ke view ringkasannya. ELT perlu membaca tabel referensi, mengakses kedua tabel ELT dan membaca view ringkasan ELT.
3. Secara bawaan, `AMBIL_API = False`. ETL mengisi hari historis yang belum lengkap. Jika riwayat lengkap, notebook memperagakan Transform pada sampel CSV tanpa mengirim data. ELT memeriksa hasil SQL terhadap seluruh data mentah yang sudah dimuat.
4. Aktifkan `AMBIL_API` untuk mengambil **satu batch hingga 31 hari** per eksekusi. Tiap jalur memeriksa cakupannya sendiri. Bila tabel ETL baru berisi 2024–2025, batch pertama dimulai pada 1 Januari 2026 meskipun tabel ELT sudah lebih baru. Ulangi dari Extract atau gunakan CLI untuk mengejar seluruh periode.

### Transform ETL untuk analisis hujan

Jalankan [Transform ETL](docs/etl_transform.md) tanpa akses Supabase untuk menghasilkan **210.528 baris dan 36 kolom** dari riwayat 2024–2025. Keluaran `data/output/etl/features.csv` menambahkan ID wilayah, penanda pencilan, normalisasi, kode intensitas dan lima fitur. Tabel bersih ETL dan ELT tetap memiliki 26 kolom.

Di [notebook ETL](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/ETL_Pipeline.ipynb), jalankan sel persiapan dan dua sel **Analisis historis tanpa database**. Berhenti sebelum **Koneksi PostgreSQL** jika hanya ingin melihat Transform. Aktifkan `DEMO_DUPLIKAT` untuk percobaan terpisah. Untuk menjalankan dari komputer, gunakan perintah berikut.

```powershell
python -m pip install -r requirements-eda.txt
python -m src.etl.analysis
python -m src.etl.analysis --demo-duplicates
```

Perintah terakhir menguji 2.105 duplikat dalam salinan terpisah. Lihat [log setiap langkah](logs/examples/transform/steps.csv), [enam pemeriksaan](logs/examples/transform/validation.csv) dan [boxplot](logs/examples/transform/boxplots.png).

### Load ETL ke data warehouse

[Warehouse PostgreSQL](docs/warehouse.md) menghubungkan satu fakta per lokasi dan jam dengan lima dimensi. Hasil untuk 2024–2025 memuat **210.528 observasi**, tanpa kunci asing yang kehilangan pasangan. [Pembacaan ulang](logs/examples/warehouse/roundtrip.json) menghasilkan 36 kolom yang sama dengan Transform Python. Di notebook ETL, bagian **Load ETL · Data warehouse** dapat menampilkan contoh tanpa akses database.

Untuk menjalankan dari awal, siapkan database analisis PostgreSQL 15+ dan ganti URL contoh. Perintah ini menjalankan Transform, Load, verifikasi dan delapan kueri.

```powershell
python -m pip install -r requirements-eda.txt
$env:WEATHER_ANALYSIS_DATABASE_URL = "postgresql://user:password@127.0.0.1:5432/weather_analysis"
python -m src.etl.warehouse
```

[ERD](docs/warehouse.md#erd) · [DDL](sql/ddl_etl.sql) · [Kamus data](docs/warehouse_dictionary.md) · [SQL](sql/analytics_queries.sql) · [Hasil dan interpretasi](docs/warehouse_queries.md) · [Log Load](logs/examples/warehouse/load_log.csv)

### Transform ELT untuk analisis hujan

[Analisis ELT](docs/elt_transform.md) memuat CSV dan dokumen JSON asli ke PostgreSQL terpisah. Enam skrip SQL menghasilkan **36 kolom per jam** dan ringkasan bulanan. Dua tabel bersih di Supabase tetap memiliki 26 kolom. Untuk melihat contoh tanpa kredensial, jalankan sel persiapan dan bagian **Analisis ELT** di [notebook ELT](notebooks/ELT_Pipeline.ipynb). Berhenti sebelum **Koneksi operasional**.

Untuk menghitung ulang hasil, siapkan database PostgreSQL 15+ khusus analisis dan gunakan URL milik database tersebut. Contoh PowerShell berikut memakai alamat lokal.

```powershell
python -m pip install -r requirements.txt
$env:WEATHER_ANALYSIS_DATABASE_URL = "postgresql://user:password@127.0.0.1:5432/weather_analysis"
python -m src.elt.analysis --compare
python -m src.elt.analysis --api-log logs/examples/openmeteo.jsonl --compare
```

Perintah pertama membandingkan [210.528 baris historis](logs/examples/elt/comparison.json) dengan perhitungan ETL independen. Perintah kedua menambahkan 1 Januari 2026 dari arsip tanpa menghubungi API. Hasilnya [210.816 baris](logs/examples/elt/api_comparison.json). Seluruh kunci dan nilai sama pada kedua percobaan. Lihat [metadata Load](logs/examples/elt/load_log.csv), [waktu setiap skrip SQL](logs/examples/elt/transform_log.csv) dan [enam validasi](logs/examples/elt/validation.csv).

### Membandingkan ETL dan ELT

[Buka notebook perbandingan di Colab](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/Perbandingan_ETL_ELT.ipynb) · [Lihat notebook](notebooks/Perbandingan_ETL_ELT.ipynb) · [Laporan dan metode](docs/comparison.md)

Notebook perbandingan dan `python compare.py --read-only` hanya membaca kedua hasil pada periode yang sama. Jika satu jalur lebih baru, program membatasi perbandingan hingga tanggal terakhir yang tersedia di kedua tabel dan menghitung ulang ringkasan untuk periode tersebut. Tidak ada perubahan data atau panggilan API.

Pada dua pengujian PostgreSQL lokal, seluruh **219.456 observasi dan 12 ringkasan kota** hingga 31 Januari 2026 sama. Pembaruan Januari memerlukan rata-rata 3,36 detik untuk ETL dan 7,01 detik untuk ELT. Pengulangan tiga hari tanpa koreksi menghasilkan nol perubahan di kedua jalur.

![Perbandingan waktu dan memori ETL dan ELT pada PostgreSQL lokal](docs/benchmark.svg)

### Membaca hasil notebook

[Eksekusi ETL di Colab](https://github.com/Yogskiy/big-data-kelompok-7-weather/blob/872766388915ef86c0eeea79703d6c7258b93ac2/notebooks/ETL_Pipeline.ipynb) menambahkan 8.928 observasi Januari 2026 sehingga totalnya 219.456. Proses ini memperbaiki empat nilai titik embun yang melebihi suhu udara. Untuk melanjutkan pembaruan, aktifkan kembali `AMBIL_API`.

[Eksekusi ELT di Colab](https://github.com/Yogskiy/big-data-kelompok-7-weather/blob/a1253539667b2cfd5e01f1b39a939001d6345df5/notebooks/ELT_Pipeline.ipynb) mencakup 312.480 observasi hingga 20 Desember 2026. API dilewati. Jumlah data mentah dan bersih tetap sama karena hasil SQL sudah sesuai. Ada 34.128 probabilitas kosong pada sumber dan nol setelah Transform.

[Demonstrasi ETL lokal](https://github.com/Yogskiy/big-data-kelompok-7-weather/blob/0e723884d390dcb50d3c2a523e63dd324c04e269/notebooks/ETL_Pipeline.ipynb) dan [demonstrasi ELT lokal](https://github.com/Yogskiy/big-data-kelompok-7-weather/blob/f432937cb4bd84eb3385fb03ef2ae412cf481c75/notebooks/ELT_Pipeline.ipynb) menunjukkan perubahan setelah satu hari API. Bandingkan jumlah baris kedua jalur pada rentang waktu yang sama.

| Tahap demonstrasi | ETL bersih | ELT mentah | ELT bersih |
|---|---:|---:|---:|
| Setelah CSV 2024–2025 diproses | 210.528 | 210.528 | 210.528 |
| Setelah tahap Load masing-masing jalur untuk 1 Januari 2026 | 210.816 | 210.816 | 210.528 |
| Setelah ELT selesai menjalankan Transform | 210.816 | 210.816 | 210.816 |
| Setelah batch API yang sama diproses kembali | 210.816 | 210.816 | 210.816 |

Untuk mengulang demonstrasi, pasang dependensi proyek, lalu setel `WEATHER_DATABASE_URL` ke PostgreSQL lokal kosong khusus latihan di `127.0.0.1`. Perintah `python main.py --postgres` mengisi riwayat ELT dan membiarkan tabel ETL kosong. Jalankan semua sel di setiap notebook pada kernel terpisah. Demo memanggil API untuk satu hari. Gunakan sesi baru tanpa `WEATHER_DEMO` untuk kembali ke mode biasa.

```powershell
python -m pip install -r requirements-eda.txt jupyterlab ipykernel
python main.py --postgres
$env:WEATHER_DEMO = "1"
python -m jupyter lab notebooks/ETL_Pipeline.ipynb notebooks/ELT_Pipeline.ipynb
```

## Sumber data

[CSV historis](data/raw/weather_jabar_historical.csv) memuat **210.528 baris** dari 1 Januari 2024 sampai 31 Desember 2025 WIB. Setiap lokasi memiliki 17.544 jam. Pembaruan API menambahkan hingga 288 pasangan `(city, time)` per hari untuk setiap jalur. CSV historis tetap sama agar hasil awal bisa direproduksi.

Open-Meteo memasok seri cuaca. [Wilayah.id](https://wilayah.id/) menyediakan [referensi terpisah untuk 27 kabupaten dan kota](data/raw/wilayah_jabar.json). Pencocokan memakai nama lengkap termasuk Kota atau Kabupaten. Hasilnya mencakup [12 kode lokasi](docs/locations.csv) tanpa mengubah kedua tabel bersih. Lihat [asal data, tanggal pengambilan, lisensi dan log Extract](docs/sources.md).

## Menjalankan kedua jalur secara lokal

Gunakan Python 3.12. Dari direktori proyek, jalankan perintah berikut di PowerShell.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m src.etl.extract
python main.py --export
```

Perintah `python -m src.etl.extract` memeriksa dua berkas mentah tanpa database atau internet, menulis log ke `logs/extract/` dan menghasilkan `data/output/locations.csv`. Pada riwayat lengkap, jumlah baris sebelum dan sesudah join sama, dengan nol baris tidak cocok. Pemeriksaan ini bisa dijalankan ulang walaupun database sudah lengkap.

Secara bawaan, `main.py` memakai SQLite lokal di `data/local/weather.db`. Pemrosesan historis berjalan tanpa koneksi API maupun kredensial. Opsi `--export` menghasilkan empat CSV di `data/output/`.

| Jalur | Data per jam | Ringkasan per kota |
|---|---|---|
| ETL | `etl/weather_hourly.csv` | `etl/city_summary.csv` |
| ELT | `elt/weather_hourly.csv` | `elt/city_summary.csv` |

Masing-masing keluaran per jam memiliki 26 kolom. Setiap ringkasan memiliki 12 baris dan 10 kolom. Keluaran lokal dan database tidak ikut masuk Git.

## Pembaruan dan pengujian

| Perintah | Fungsi |
|---|---|
| `python main.py` | Memuat riwayat jika perlu, memproses antrean kedua jalur, lalu memeriksa kesamaan hasil |
| `python main.py --pipeline etl` | Menjalankan ETL saja |
| `python main.py --pipeline elt` | Menjalankan ELT saja |
| `python main.py --sync` | Mengisi tanggal yang belum lengkap mulai 2026 sampai dua hari sebelum hari ini dalam WIB, lalu memproses kedua jalur |
| `python main.py --sync --from-date 2026-01-01 --through 2026-01-01` | Mengambil ulang satu tanggal dari API, termasuk tanggal awal dan akhir |
| `python main.py --rebuild` | Memuat ulang CSV dan memproses ulang seluruh riwayat, termasuk data API yang tersimpan |
| `python -m unittest discover -v` | Menguji data historis, pembaruan, pengulangan, kegagalan, dan kesamaan hasil secara lokal |

Uji integrasi PostgreSQL bersifat opsional. Untuk menyertakannya dalam `python -m unittest discover -v`, setel `WEATHER_TEST_DATABASE_URL` ke database lokal kosong khusus pengujian. Tes ini membuat tabel, menguji pembaruan dan rollback, lalu meninggalkan data uji di database tersebut. Jangan gunakan database demonstrasi atau Supabase untuk tes ini.

Jalankan `--rebuild` setelah mengubah aturan transformasi atau referensi. Untuk menguji dengan berkas SQLite terpisah, gunakan `--sqlite data/local/test.db`. Ekspor mencerminkan isi database yang dipilih saat perintah dijalankan.

## PostgreSQL dan otomatisasi

Setel `WEATHER_DATABASE_URL` di lingkungan proses sesuai [.env.example](.env.example). Program tidak memuat berkas `.env` secara otomatis. Gunakan PostgreSQL 15 atau lebih baru.

| Perintah | Dampak pada database |
|---|---|
| `python main.py --postgres` | Hanya ELT. Periksa referensi, isi riwayat bila tabel kosong, lalu jalankan Transform |
| `python main.py --postgres --sync` | ELT dengan pembaruan dari API, termasuk pengambilan ulang tiga hari terakhir dalam rentang |
| `python main.py --postgres --pipeline etl` | Periksa tabel bersih ETL dan isi hari historis yang belum lengkap dari CSV |
| `python main.py --postgres --pipeline etl --sync` | Lengkapi riwayat ETL dan proses seluruh batch API yang diperlukan hingga H−2 WIB |
| `python main.py --postgres --pipeline etl --sync --from-date 2026-01-01 --through 2026-01-01` | Ambil ulang satu hari ETL dan simpan hanya perubahan |
| `python main.py --postgres --pipeline both --sync` | Gabungkan tanggal yang diperlukan kedua jalur, lalu bagi respons API sesuai kebutuhan masing-masing |
| `python main.py --postgres --init` | Buat tabel, referensi, dan view pada database baru, lalu jalankan ELT |

Pada server lokal dengan database kosong, CLI membuat tabel saat pertama dijalankan. Proyek Supabase yang sudah dimigrasikan tidak memerlukan `--init`. [Migrasi satu kali](sql/migrations/001_transition.sql) hanya untuk skema lama yang sudah diaudit.

### Sinkronisasi harian di GitHub Actions

[Workflow sinkronisasi](.github/workflows/sinkronisasi-cuaca.yml) dijadwalkan pada **07.17 WIB** dari `main` jika variabel repositori `WEATHER_SYNC_ENABLED` bernilai `true`. Waktu mulai aktual bergantung pada antrean GitHub. Workflow memakai secret repositori `SUPABASE_DB_URL` sebagai `WEATHER_DATABASE_URL` selama langkah pemrosesan.

1. Program menentukan satu batas tanggal H−2 WIB untuk kedua jalur. Perintah `python main.py --postgres --pipeline both --sync` melengkapi tanggal yang hilang dan mengambil ulang tiga hari terakhir untuk koreksi. Kedua jalur berbagi respons Open-Meteo pada tanggal yang sama.
2. ETL membersihkan data di runner Python dan menulis ke `cuaca_jabar_etl_clean`. ELT menyimpan data mentah di `cuaca_jabar_elt_raw` lalu menjalankan SQL untuk memperbarui `cuaca_jabar_elt_clean`.
3. Pemeriksaan `python compare.py --read-only --require-through YYYY-MM-DD` menggunakan tanggal batas yang sama. Ketiga tabel harus memiliki jumlah baris dan tanggal terakhir yang sama, minimal mencapai batas tersebut. Kedua tabel bersih dan kedua ringkasan kota harus cocok. Lihat jumlah baris, tanggal terakhir, dan status di ringkasan eksekusi.

4. Setelah data operasional cocok, `python -m src.analytics --publish` memperbarui dimensi dan fitur ETL, memeriksa hasil ELT dan membandingkan seluruh 36 kolom sebelum commit. Lihat [langkah, log, dan pemulihan](docs/supabase_analytics.md).

Untuk memeriksa Supabase tanpa menulis data, buka [Actions → Sync West Java weather](https://github.com/Yogskiy/big-data-kelompok-7-weather/actions/workflows/sinkronisasi-cuaca.yml), pilih **Run workflow** pada `main` dan kosongkan kedua kotak. Mode ini memeriksa cakupan ketiga tabel, kesamaan hasil operasional dan kedua keluaran analisis. Gunakan `analytics_only` untuk memperbarui analisis dari tabel bersih yang sudah sesuai tanpa permintaan API.

Centang `sync_now` untuk memperbarui kedua jalur secara manual. Biarkan kedua tanggal kosong untuk melanjutkan dari data terakhir. Jika ada perbedaan di luar tiga hari terakhir, isi `from_date` dan `through` untuk mengambil ulang rentang API tersebut pada kedua jalur. Jika proses terputus, batch yang selesai tetap tersimpan. Periksa log dan ulangi setelah penyebabnya teratasi.

Setel `WEATHER_SYNC_ENABLED` ke `false` untuk menjeda jadwal. Eksekusi manual tetap tersedia di `main` dan `wildan`. Push dan pull request menjalankan [pengujian terpisah](.github/workflows/tests.yml) dengan SQLite dan PostgreSQL sementara tanpa akses Supabase.

## Dokumentasi

[Buka EDA prediksi hujan di Colab](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/EDA_Prediksi_Hujan.ipynb). Notebook CPU ini memakai CSV 2024–2025 dan dapat berjalan tanpa kredensial. Analisis 2024 mencakup pola hujan per lokasi, musim dan jam serta hubungan fitur dengan hujan satu jam ke depan. Evaluasi 2025 membandingkan kelas mayoritas dan persistensi. Untuk menjalankan secara lokal, pasang dependensi dengan `python -m pip install -r requirements-eda.txt` lalu buka [notebook EDA](notebooks/EDA_Prediksi_Hujan.ipynb) di Jupyter.

- [Langkah ETL dan ELT, contoh data, dan cara mengulang pemrosesan](docs/architecture.md)
- [Analisis ETL dengan pandas](docs/etl_transform.md) · [Analisis ELT dengan PostgreSQL](docs/elt_transform.md)
- [Kamus data dan satuan](docs/data_dictionary.md)
- [Aturan pembersihan, perubahan pola presipitasi dan validasi](docs/data_quality.md)
- [Data untuk prediksi hujan dan risiko kebocoran target](docs/rain_prediction.md) · [Contoh SQL satu jam ke depan](sql/examples/rain_next_hour.sql)

Data cuaca berasal dari [Open-Meteo Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api) dengan atribusi [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Data merupakan keluaran model cuaca. Label hujan dari model belum divalidasi terhadap pengamatan stasiun.

**Kelompok 7** · Hilarius Yoga Baskoro dan Wildan Janitra Ramadhan
