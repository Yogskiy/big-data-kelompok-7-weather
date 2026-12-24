# Cuaca Jawa Barat · ETL dan ELT

Proyek Big Data Kelompok 7 mengolah data cuaca per jam di 12 kota dan kabupaten Jawa Barat sebagai persiapan untuk prediksi hujan. Kedua jalur membaca sumber yang sama dan menyimpan hasil secara terpisah.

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

## ELT di Google Colab

[Buka notebook ELT di Colab](https://colab.research.google.com/github/Yogskiy/big-data-kelompok-7-weather/blob/wildan/notebooks/ELT_Pipeline.ipynb) · [Lihat kode notebook](notebooks/ELT_Pipeline.ipynb)

1. Simpan URL PostgreSQL Supabase di Colab Secrets dengan nama `WEATHER_DATABASE_URL`. Izinkan akses hanya untuk notebook ini. Gunakan koneksi yang dapat membaca referensi dan menulis kedua tabel ELT.
2. Jalankan semua sel. Notebook memuat modul proyek dari branch `wildan`, menampilkan cakupan data, lalu menjalankan SQL dan memeriksa hasil. Tabel mentah yang sudah lengkap tidak perlu diisi ulang dari CSV.
3. Biarkan `AMBIL_API = False` untuk mengolah data yang tersedia. Ubah menjadi `True` bila ingin mengambil hingga 31 hari dari Open-Meteo. Tahap Load menyimpan hasil API sebelum Transform.

Notebook menulis ke database yang dipilih. Untuk latihan tanpa Supabase, gunakan SQLite lokal sesuai langkah di bawah.

## Sumber data

[CSV historis](data/raw/weather_jabar_historical.csv) memuat **210.528 baris** dari 1 Januari 2024 sampai 31 Desember 2025 WIB. Setiap lokasi memiliki 17.544 jam. Pembaruan API menambahkan hingga 288 pasangan `(city, time)` setiap hari ke data mentah ELT. CSV historis tetap sama agar hasil awal bisa direproduksi.

## Menjalankan kedua jalur secara lokal

Gunakan Python 3.12. Dari direktori proyek, jalankan perintah berikut di PowerShell.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python main.py --export
```

Secara bawaan, program memakai SQLite lokal di `data/local/weather.db`. Pemrosesan historis berjalan tanpa koneksi API maupun kredensial. Opsi `--export` menghasilkan empat CSV di `data/output/`.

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

Jalankan `--rebuild` setelah mengubah aturan transformasi atau referensi. Untuk menguji dengan berkas SQLite terpisah, gunakan `--sqlite data/local/test.db`. Ekspor mencerminkan isi database yang dipilih saat perintah dijalankan.

## PostgreSQL dan otomatisasi

Setel `WEATHER_DATABASE_URL` di lingkungan proses sesuai [.env.example](.env.example). Program tidak memuat berkas `.env` secara otomatis. Gunakan PostgreSQL 15 atau lebih baru.

| Perintah | Dampak pada database |
|---|---|
| `python main.py --postgres` | Hanya ELT. Periksa referensi, isi riwayat bila tabel kosong, lalu jalankan Transform |
| `python main.py --postgres --sync` | ELT dengan pembaruan dari API, termasuk pengambilan ulang tiga hari terakhir dalam rentang |
| `python main.py --postgres --pipeline etl` | Kirim data bersih dari pemrosesan lokal ke tabel ETL |
| `python main.py --postgres --pipeline both --sync` | Ambil satu batch yang sama untuk kedua jalur dan tulis kedua hasil |
| `python main.py --postgres --init` | Buat tabel, referensi, dan view pada database baru, lalu jalankan ELT |

Pada server lokal dengan database kosong, CLI membuat tabel saat pertama dijalankan. Proyek Supabase yang sudah dimigrasikan tidak memerlukan `--init`. [Migrasi satu kali](sql/migrations/001_transition.sql) hanya untuk skema lama yang sudah diaudit.

[Pengujian GitHub Actions](.github/workflows/tests.yml) menggunakan SQLite dan PostgreSQL sementara. Sinkronisasi harian dijeda selama penyesuaian skema. Workflow lama di `main` masih memakai nama tabel sebelumnya. Jangan jalankan secara manual atau aktifkan kembali sebelum disesuaikan. Push ke `wildan` hanya memicu pengujian.

## Dokumentasi

- [Langkah ETL dan ELT, contoh data, dan cara mengulang pemrosesan](docs/architecture.md)
- [Kamus data dan satuan](docs/data_dictionary.md)
- [Aturan pembersihan, perubahan pola presipitasi dan validasi](docs/data_quality.md)
- [Data untuk prediksi hujan dan risiko kebocoran target](docs/rain_prediction.md) · [Contoh SQL satu jam ke depan](sql/examples/rain_next_hour.sql)

Data berasal dari [Open-Meteo Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api) dengan atribusi [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Data merupakan keluaran model cuaca. Proyek ini belum memvalidasi hasil terhadap kejadian banjir atau hasil panen.

**Kelompok 7** · Hilarius Yoga Baskoro dan Wildan Janitra Ramadhan
