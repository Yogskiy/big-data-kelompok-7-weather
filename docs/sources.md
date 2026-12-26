# Sumber data dan bukti ekstraksi

Seri cuaca berasal dari Open-Meteo. CSV historis dan pembaruan API mencakup periode berurutan dari penyedia yang sama. Referensi administrasi Wilayah.id memberi sumber independen yang dapat dicocokkan dengan lokasi cuaca.

| Masukan | Waktu dan cakupan | Bentuk asli dan fungsi |
|---|---|---|
| [Open-Meteo Historical Forecast](https://open-meteo.com/en/docs/historical-forecast-api) | Diunduh 29 September 2026 menurut catatan tim. Observasi 1 Januari 2024 hingga 31 Desember 2025 WIB | [CSV proyek](../data/raw/weather_jabar_historical.csv), 210.528 baris × 23 kolom. Kunci cuaca adalah `(city, time)`. |
| [Wilayah.id untuk Jawa Barat](https://wilayah.id/api/regencies/32.json) | Diambil 26 Desember 2026. Metadata sumber mencatat pembaruan 4 Juli 2025 | [JSON lengkap](../data/raw/wilayah_jabar.json) berisi 27 objek dengan `code` dan `name` pada `data`, beserta `meta`. |
| [Open-Meteo, pembaruan](https://historical-forecast-api.open-meteo.com/v1/forecast) | Sejak 1 Januari 2026 hingga batas pengambilan, biasanya H−2 WIB. Waktu unduhan tiap respons tercatat dalam UTC | Satu JSON per lokasi dan rentang hingga 31 hari. Setiap objek `hourly` memuat waktu dan 18 variabel cuaca. |

### Asal dan penggunaan data

- CSV yang diterima pipeline adalah seri historis gabungan. [Versi pengumpulan](https://github.com/Yogskiy/big-data-kelompok-7-weather/tree/f3875d7/cuaca-jabar/02_dataset_final) memuat pula status, wilayah dan provinsi. Semua nilai pada 23 kolom yang dipertahankan sesuai dengan versi tersebut. Tanggal kerja notebook dan tanggal commit berbeda dari tanggal unduhan. Arsip respons JSON berlaku untuk permintaan baru sejak pencatatan diterapkan.
- Data cuaca berupa keluaran model. Gunakan atribusi Open-Meteo, tautkan [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) dan sebutkan [perubahan nilai](data_quality.md). Ikuti [syarat penggunaan API](https://open-meteo.com/en/terms). [Kode WMO](../config/weather_codes.csv) mengacu pada [dokumentasi Open-Meteo](https://open-meteo.com/en/docs). [Median tetap](../config/precipitation_medians.csv) dihitung dari CSV, sehingga tidak dihitung sebagai sumber terpisah.
- [Wilayah.id](https://wilayah.id/) menyebut Kepmendagri No. 300.2.2-2138 Tahun 2025 dan [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) sebagai rujukan. Kode diambil melalui layanan publik tersebut. Repositori rujukan mencantumkan [lisensi MIT milik Cahya DSN](LICENSE-wilayah.txt). Halaman API tidak mencantumkan lisensi terpisah untuk respons JSON.
- [Daftar lokasi proyek](../config/cities.csv) memuat koordinat permintaan dan klasifikasi dari pengumpulan awal. `region` merupakan pengelompokan analitik tim. Koordinat grid dan elevasi yang dikembalikan API dapat berbeda dari titik permintaan. Simpan nama dan kode sebagai teks agar identitas seperti `32.03` tetap utuh.

## Mereproduksi pemeriksaan sumber tanpa jaringan

Setelah [instalasi](../README.md#menjalankan-kedua-jalur-secara-lokal), jalankan perintah berikut dari akar proyek.

```powershell
python -m src.etl.extract
```

1. [`extract_etl_source1()` dan `extract_etl_source2()`](../src/etl/extract.py) mengembalikan path CSV dan JSON asli di `data/raw/`. Setiap pemanggilan menulis satu baris log. Berkas yang sudah tersimpan dibaca tanpa ditimpa, dibersihkan, disaring atau diubah tipenya.
2. Setelah kedua ekstraksi selesai, [pencocokan lokasi](../src/ingestion/geography.py) membentuk nama lengkap dari `status_administratif` dan `city`, kemudian melakukan left join satu-ke-satu dengan `name`. Kota Bogor memakai `32.71` dan Kabupaten Bogor memakai `32.01`. Nama tanpa status dapat menyebabkan kecocokan ganda.
3. Pencocokan menghubungkan 12 dari 12 lokasi ke kode unik. Sebanyak 15 wilayah lain berada di luar cakupan proyek dan tetap ada di JSON. Program menolak kode atau nama ganda dan lokasi yang tidak cocok.
4. Left join banyak-ke-satu dari cuaca ke lokasi melalui `city` mempertahankan **210.528 → 210.528** observasi, dengan nol baris tanpa pasangan. Setiap lokasi mencakup 17.544 jam. Hasil tersimpan di `data/output/locations.csv`. Bandingkan dengan [hasil acuan](locations.csv) dan [log dua sumber](../logs/examples/sources.jsonl).

Kode wilayah digunakan untuk memeriksa cakupan, mengidentifikasi berkas dan mencatat permintaan API. Kedua tabel bersih tetap memiliki 26 kolom. Kode belum menjadi foreign key di Supabase.

## Mengambil dan memeriksa JSON cuaca

Contoh berikut menggunakan SQLite lokal dan menghubungi Open-Meteo untuk satu hari. Gunakan database baru untuk mengulang contoh dari awal.

```powershell
python main.py --sqlite data/local/contoh.db --sync --from-date 2026-01-01 --through 2026-01-01
Get-ChildItem logs/extract/*.jsonl | Sort-Object LastWriteTime -Descending | Select-Object -First 2
```

Setiap [permintaan](../src/ingestion/openmeteo.py) mencakup satu lokasi dan rentang tanggal. Endpoint ini mengembalikan deret per jam sekaligus. Program membagi rentang panjang menjadi beberapa batch dan mengulangi permintaan untuk HTTP 429 atau gangguan server tertentu dengan jeda yang meningkat. Nilai asli `response.content` disimpan di `data/raw/openmeteo/<run_id>/` sebelum pembacaan JSON. Setiap pengulangan memakai direktori baru. Setelah itu, program membentuk 23 kolom dari `hourly`, nama lokasi, koordinat dan elevasi grid.

Contoh [log API](../logs/examples/openmeteo.jsonl) dan [12 respons asli](../data/raw/openmeteo/20261226T052155Z-637a4ecc1709) diambil pada 26 Desember 2026 untuk 1 Januari 2026. Hasilnya 288 jam-lokasi. Respons baru bisa berubah. Untuk memeriksa contoh tersimpan tanpa jaringan, jalankan `python -m unittest tests.test_extraction -v`.

### Membaca log

Setiap batch memiliki satu [log JSON Lines](../src/ingestion/raw.py) di `logs/extract/<run_id>.jsonl`. Satu baris mewakili satu berkas atau satu respons. Baca dengan `pandas.read_json(path, lines=True)`.

| Kolom | Makna |
|---|---|
| `timestamp`, `run_id`, `pipeline`, `stage` | Awal ekstraksi dalam UTC, ID batch, ETL, ELT atau SHARED untuk pengambilan bersama, dan tahap extract |
| `source`, `format`, `file`, `sha256` | Sumber, format, path relatif dan pemeriksaan integritas berkas |
| `rows`, `cols`, `size_bytes`, `size_mb` | Data CSV tanpa header, objek `data` wilayah atau isi `hourly` API. Ukuran mencakup seluruh berkas. Satu MB = 1.000.000 byte. |
| `duration_s`, `status`, `message` | Durasi ekstraksi dalam detik, SUCCESS atau FAILED, serta jenis kesalahan tanpa isi kredensial. Nilai yang belum diketahui saat gagal diisi null. |
| `city`, `kode_wilayah`, `endpoint`, `params`, `http_status` | Konteks permintaan Open-Meteo dan status HTTP saat tersedia |

Keberhasilan ekstraksi hanya menjelaskan pembacaan sumber. Validasi jam, pemilihan tanggal, transformasi dan penulisan database berlangsung sesudahnya. Riwayat yang sudah lengkap dilewati saat sinkronisasi biasa. Waktu pembacaan CSV lokal berbeda dari durasi unduhan awal. Arsip dan log baru disimpan di mesin atau runtime tempat perintah dijalankan. Salin bukti sebelum menutup Colab. Git hanya menyimpan contoh terpilih.
