# Sunda Intelligence (`sunda-intelligence`) — Dashboard

Aplikasi web analitik pola cuaca dan curah hujan per jam di **12 kota & kabupaten Jawa Barat** (Big Data Kelompok 7). Dibangun dengan gaya visual **Minimalist Editorial** (`DESIGN.md`) menggunakan **Next.js App Router**, **TypeScript**, **Tailwind CSS v4**, **Apache ECharts**, **MapLibre GL JS**, **TanStack Query**, **TanStack Table v9**, dan **Supabase PostgreSQL**.

---

## Cakupan Halaman (9 / 9 Selesai)

| Rute | Halaman | Fitur Utama |
|---|---|---|
| `/` | **Ringkasan** | 4 KPI utama, kurva diurnal 24 jam (ECharts), peta 12 wilayah (MapLibre), peringkat 6 kota, tren bulanan 2024 vs 2025, filter wilayah & tanggal |
| `/peta-cuaca` | **Peta cuaca** | Peta interaktif MapLibre GL JS + kontrol zoom (`+`, `−`, `Atur ulang`), peringkat lengkap 12 kota (3 metrik), kartu detail wilayah terpilih |
| `/pola-waktu` | **Pola waktu** | 4 KPI temporal, filter jendela jam (`00–23`, Pagi, Siang–Sore, Malam, Dini hari), siklus musiman, dan **Heatmap 24 jam × 12 bulan (WIB)** |
| `/analisis-hujan` | **Analisis hujan** | Distribusi 5 kategori curah hujan, grafik batang persistensi 1 jam per wilayah, dan tabel Top 12 kejadian ekstrem (`> 10 mm/jam`) |
| `/perbandingan` | **Perbandingan wilayah** | Pembanding 3 kota berkode warna, sorotan kontras, overlay siklus 24 jam, dan matriks statistik 12 wilayah (*sortable* TanStack Table v9) |
| `/prediksi-hujan` | **Prediksi hujan** | Status jujur jeda `H−2`, evaluasi *baseline* historis 2025 (Persistensi vs Klimatologi), dan kontrak skema integrasi ML Wildan (`public.ml_rain_predictions`) |
| `/eksplorasi-data` | **Eksplorasi data** | Pencarian, filter multi-kriteria, pengurutan kolom, *pagination server-side*, menu `Pilih kolom`, dan **Unduh CSV** mengikuti filter |
| `/tentang-data` | **Tentang data** | Sumber Open-Meteo, ambang batas hujan, rumus persistensi 1 jam, arsitektur Medallion ELT, kamus variabel, dan daftar 12 titik pengamatan |
| `/monitoring-pipeline` | **Monitoring pipeline** | Paritas baris Bronze / Silver / Gold, deteksi duplikat & null, grafik kelengkapan harian (`+288 baris/hari`), dan cakupan 12 wilayah |

---

## Menjalankan Secara Lokal

### 1. Instalasi Dependensi
```bash
cd dashboard
npm install
```

### 2. Konfigurasi Koneksi Supabase (Opsional — Default Berjalan dengan Snapshot Silver)
Tanpa `.env.local`, seluruh 9 halaman tetap berfungsi penuh menggunakan **snapshot terverifikasi lapisan Silver (210.528 baris, 2024–2025)**.

Untuk mengaktifkan **Supabase Live** (termasuk data *incremental backfill* 2026 dari GitHub Actions):
1. Salin `.env.local.example` menjadi `.env.local`:
   ```bash
   cp .env.local.example .env.local
   ```
2. Isi `DATABASE_URL` menggunakan **Connection Pooler** PostgreSQL dari **Supabase Dashboard → Settings → Database** (kredensial hanya dibaca di server, tidak pernah diekspos ke browser).
3. Verifikasi koneksi lewat `GET /api/health` atau halaman `/monitoring-pipeline`.

### 3. Jalankan Dev Server
```bash
npm run dev
```
Buka `http://localhost:3000`.

---

## Skrip Pengembangan & Pengujian

| Perintah | Keterangan |
|---|---|
| `npm run dev` | Menjalankan server pengembangan Turbopack (`localhost:3000`) |
| `npm run build` | Membangun bundle produksi Next.js + cek TypeScript |
| `npm run start` | Menjalankan hasil build produksi |
| `npm run lint` | Menjalankan ESLint (0 error, 0 warning) |
| `npm run test` | Menjalankan unit test analitik & utilitas dengan **Vitest** |

---

## Panduan Deployment ke Vercel (Phase 6)

1. Masuk ke [Vercel](https://vercel.com) → **Add New Project** → impor repository `Yogskiy/big-data-kelompok-7-weather`.
2. Atur **Root Directory** ke `dashboard`.
3. Pilih branch produksi (`main` setelah merge dari `dashboard`, atau preview langsung pada branch `dashboard`).
4. Tambahkan **Environment Variable** di *Project Settings → Environment Variables*:
   - `DATABASE_URL` = *Connection Pooler URI Supabase PostgreSQL* (`?sslmode=require`)
   - `DB_QUERY_TIMEOUT_MS` = `15000` *(opsional)*
5. Klik **Deploy**. Region fungsi serverless telah disetel ke `hnd1` (Tokyo) pada `vercel.json` agar seruang dengan database Supabase (`aws-1-ap-northeast-1`) sehingga latensi kueri ke `public.cuaca_jabar_elt_clean` tetap rendah.
