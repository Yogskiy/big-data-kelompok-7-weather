# Analisis harian di Supabase

Gunakan **satu** keluaran per analisis. Kedua jalur mencakup lokasi dan jam yang sama. Menggabungkan keduanya dengan `UNION ALL` akan menggandakan observasi.

| Objek privat | Peran | Kunci |
|---|---|---|
| `dw.weather_hourly` | View ETL dengan [36 kolom](warehouse_dictionary.md) | city, time |
| `dw.fact_weather_hourly` | View fakta ETL untuk [delapan kueri](../sql/analytics_queries.sql) | kode_wilayah, date_wib, hour_wib |
| `dw.fact_hourly_features` | Tabel fisik untuk kunci dan hasil perhitungan Python | kode_wilayah, date_wib, hour_wib |
| `dw.dim_date`, `dw.dim_hour`, `dw.dim_location`, `dw.dim_weather`, `dw.dim_rain` | Lima dimensi ETL | Lihat [ERD](warehouse.md#erd) |
| `mart.elt_weather_features` | View ELT dengan 36 kolom hasil SQL | city, time |
| `mart.elt_weather_monthly` | [Empat KPI hujan](analytical_questions.md) per lokasi dan bulan | city, month_wib |
| `meta.etl_load_log` | Jumlah dan durasi untuk lima dimensi dan fakta | load_id, table_name |
| `meta.analytical_publications` | Waktu selesai, batas WIB, jumlah observasi dan baris bulanan, perubahan, revisi Git dan versi skema | load_id |

## Mengapa menggunakan view

Dua tabel bersih di skema `public` telah menyimpan 26 kolom per jam. Di Supabase, kedua jalur menggunakan kembali data tersebut. [Instalasi](../sql/migrations/002_compact_analytics.sql) menempatkan dimensi, fitur dan log di skema privat. Semua view memakai hak akses pemanggil. Proses tidak membuka akses ke skema tersebut bagi peran API `anon` atau `authenticated`. Gunakan koneksi PostgreSQL berizin dan akun baca khusus ketika menyiapkan dashboard.

- **ETL** sudah membersihkan data di Python sebelum menulis tabel operasional. [Penerbit analisis](../src/analytics/publish.py) membaca kolom yang diperlukan dari `public.cuaca_jabar_etl_clean`. [pandas](../src/etl/features.py) menghitung fitur sebelum Load ke tabel fitur. Kunci dan nilai tambahan disimpan sekali. Kolom bersih berasal dari tabel ETL ketika view dibaca.
- **ELT** membersihkan data di PostgreSQL setelah Load data mentah. View [analisis SQL](../src/analytics/elt.sql) membaca `public.cuaca_jabar_elt_clean` beserta referensi lokasi. [Batas IQR](../src/elt/sql/fences.sql) dan [fitur per jam](../src/elt/sql/candidate.sql) menggunakan rumus SQL yang sama dengan analisis mandiri. Perhitungan bulanan memasangkan jam berurutan sebelum mengelompokkan bulan menurut waktu awal WIB.

Kedua jalur menghitung ulang fitur dari seluruh riwayat agar koreksi jam lama ikut memengaruhi fitur tiga jam. Python mengirim bagian fitur dalam batch 10.000 baris melalui tabel sementara. Hanya baris baru atau berubah yang ditulis. Contohnya, jika tekanan pada jam 09.00 dikoreksi, selisih tekanan jam 12.00 juga dihitung ulang.

## Jadwal dan pemulihan

[GitHub Actions](../.github/workflows/sinkronisasi-cuaca.yml) berjalan dari `main` pada jadwal 07.17 WIB dengan batas H−2. Ketika `WEATHER_SYNC_ENABLED` bernilai `true`, langkah harian memperbarui data operasional lalu membandingkan cakupan, nilai per jam, dan ringkasan kota. Hanya hasil operasional yang cocok dan memiliki tanggal akhir sama yang diteruskan ke tahap analisis.

| Pilihan manual | API | Tabel operasional | Analisis |
|---|---|---|---|
| Keduanya kosong | Tidak | Baca | Verifikasi saja |
| `analytics_only` | Tidak | Baca | Pasang bila belum ada, lalu perbarui dan verifikasi |
| `sync_now` | Ya | Perbarui kedua jalur | Perbarui dan verifikasi |
| Keduanya dicentang | Tidak | Tidak ada | Dihentikan sebelum menulis |

Pada tahap analisis, transaksi PostgreSQL memasang objek bila diperlukan, memuat fitur dan memeriksa seluruh periode. Pemeriksaan mencakup urutan 36 kolom, jumlah baris, pasangan kunci dua arah, tiap nilai termasuk posisi kosong, jumlah kelompok bulanan, dan total jam. Setiap kegagalan membatalkan transaksi analisis dan membuat job gagal. Perubahan operasional yang sudah selesai tetap tersimpan. Karena view membaca tabel bersih terkini, periksa keselarasan sebelum menggunakan hasil setelah kegagalan.

Periksa log GitHub Actions, perbaiki penyebab kegagalan, lalu pilih `analytics_only` jika kedua tabel bersih sudah sesuai. Gunakan `sync_now` dengan rentang tanggal jika perlu mengambil kembali data sumber. Perintah berikut menampilkan riwayat publikasi yang berhasil.

```sql
SELECT completed_at AT TIME ZONE 'Asia/Jakarta' AS selesai_wib,
       through_wib, city_hours, monthly_rows, changed_features, revision
FROM meta.analytical_publications
ORDER BY completed_at DESC
LIMIT 5;
```

`time` pada view analisis bertipe `timestamptz`. Untuk tampilan per jam, gunakan `time AT TIME ZONE 'Asia/Jakarta'` atau kolom `hour_wib`. Contoh berikut menampilkan bulan terakhir per lokasi. Bulan berjalan dapat berisi sebagian tanggal.

```sql
SELECT city, month_wib, city_hours, wet_pct, heavy_pct, peak_mm,
       wet_pairs, continuing_pairs, persistence_pct
FROM mart.elt_weather_monthly
WHERE month_wib = (SELECT max(month_wib) FROM mart.elt_weather_monthly)
ORDER BY city;
```

## Pengujian pada PostgreSQL lokal

Gunakan database PostgreSQL 15+ kosong khusus pengujian, Python 3.12 dan URL lokal Anda. Perintah pertama yang memakai PostgreSQL membuat skema operasional hanya pada database lokal kosong. Dua perintah publikasi memperagakan pemuatan awal dan pengulangan tanpa duplikasi. Pemeriksaan terakhir bersifat baca saja.

```powershell
python -m pip install -r requirements.txt
$env:WEATHER_DATABASE_URL = "postgresql://user:password@127.0.0.1:5432/weather_compact"
python main.py --postgres --pipeline both
python compare.py --read-only --sync-status
python -m src.analytics --publish
python -m src.analytics --publish
python -m src.analytics --verify
```

Gunakan `python -m src.analytics.audit` untuk memeriksa ukuran dan cakupan tanpa perubahan. Perintah publikasi memeriksa skema yang sudah ada dan menolak benturan dengan skema mandiri. [Warehouse ETL mandiri](warehouse.md) dan [analisis ELT mandiri](elt_transform.md) tetap memakai `WEATHER_ANALYSIS_DATABASE_URL` di database eksperimen lain. Kedua notebook mempertahankan revisi eksperimen masing-masing. Jangan arahkan koneksi analisis notebook itu ke Supabase operasional.
