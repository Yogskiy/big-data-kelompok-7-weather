# Cuaca Jawa Barat · ETL dan ELT

Proyek Big Data Kelompok 7 mengolah data cuaca per jam di 12 kota dan kabupaten Jawa Barat untuk kajian hujan lebat dan kondisi pertanian. Kedua jalur membaca sumber yang sama dan menyimpan hasil secara terpisah.

## Urutan proses dan alat yang digunakan

```mermaid
flowchart LR
    subgraph elt["ELT"]
        direction LR
        D["Extract<br/>SQL SELECT"] --> E["Load<br/>SQL INSERT … SELECT"]
        E --> F["Transform<br/>SQL (SQLite/PostgreSQL)"]
    end
    subgraph etl["ETL"]
        direction LR
        A["Extract<br/>SQL SELECT + pandas"] --> B["Transform<br/>pandas + NumPy"]
        B --> C["Load<br/>sqlite3 atau psycopg2"]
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

**ETL (Extract, Transform, Load)** membaca data ke Python, membersihkan dan meringkasnya dengan pandas dan NumPy, lalu menyimpan hasil melalui `sqlite3` atau `psycopg2`.

**ELT (Extract, Load, Transform)** memilih data dengan SQL, memuatnya ke tabel mentah ELT, lalu menjalankan SQL di dalam database untuk menghasilkan data bersih per jam dan ringkasan per kota.

## Sumber data

[CSV historis](data/raw/weather_jabar_historical.csv) memuat **210.528 baris** dari 1 Januari 2024 sampai 31 Desember 2025 WIB. Setiap lokasi memiliki 17.544 jam. Pembaruan API menambahkan hingga 288 pasangan `(city, time)` setiap hari ke tabel sumber. CSV historis tetap sama agar hasil awal bisa direproduksi.

## Menjalankan kedua jalur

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

Gunakan database khusus proyek. Setel `WEATHER_DATABASE_URL` di lingkungan proses sesuai format [.env.example](.env.example), lalu jalankan `python main.py --postgres`. Program hanya membaca variabel ini jika `--postgres` diberikan. Program tidak memuat berkas `.env` secara otomatis. Pengguna database memerlukan izin membuat skema dan tabel proyek.

[Pengujian GitHub Actions](.github/workflows/tests.yml) menggunakan SQLite dan layanan PostgreSQL sementara. [Sinkronisasi](.github/workflows/sync-weather.yml) memakai secret terpisah `WEATHER_DATABASE_URL` dan hanya berjalan jika variabel repositori `WEATHER_PROJECT_SYNC_ENABLED` bernilai `true`. Jadwal 07.17 WIB berlaku saat workflow tersedia di branch default. Push kode tidak menjalankan sinkronisasi.

## Dokumentasi

- [Langkah ETL dan ELT, contoh data, dan cara mengulang pemrosesan](docs/architecture.md)
- [Kamus data dan satuan](docs/data_dictionary.md)
- [Aturan pembersihan dan validasi](docs/data_quality.md)

Data berasal dari [Open-Meteo Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api) dengan atribusi [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Data merupakan keluaran model cuaca. Proyek ini belum memvalidasi hasil terhadap kejadian banjir atau hasil panen.

**Kelompok 7** · Hilarius Yoga Baskoro dan Wildan Janitra Ramadhan
