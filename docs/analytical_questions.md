# Pola hujan untuk penjadwalan kegiatan luar ruang

Pengelola kegiatan luar ruang di Jawa Barat perlu memilih lokasi dan jam pelaksanaan, menyiapkan tempat berteduh, dan memperkirakan kapan kegiatan dapat dilanjutkan setelah hujan. Riwayat cuaca membantu mereka membandingkan jam dengan frekuensi hujan rendah dan mengenali kejadian hujan lebat yang mungkin memerlukan rencana cadangan.

Analisis memakai satu titik model per lokasi untuk 12 kota dan kabupaten. Satu observasi mewakili satu lokasi selama satu jam WIB. Periode acuan adalah 1 Januari 2024 sampai 31 Desember 2025. Pembaruan sejak Januari 2026 mengikuti tanggal terakhir yang lengkap pada keluaran terpilih. Tampilkan batas waktu data pada dashboard. Pilih **satu** keluaran bersih ETL atau ELT per analisis agar setiap observasi hanya dihitung satu kali.

## Pertanyaan dan indikator

Gunakan `p = precipitation` dalam mm per jam setelah [rekonsiliasi komponen hujan](data_quality.md). Penyebut persentase hanya mencakup observasi yang memenuhi filter dan memiliki nilai valid. Tampilkan “data tidak tersedia” saat penyebut nol.

| Pertanyaan analitik | KPI dan rumus | Perbandingan dan tampilan |
|---|---|---|
| 1. Di lokasi dan jam WIB mana kegiatan paling jarang terganggu hujan? | Frekuensi hujan = 100 × jumlah observasi dengan p ≥ 0,1 ÷ jumlah observasi valid | Bandingkan jam yang sama antarbulan, dalam poin persentase. Tampilkan pola jam per lokasi. |
| 2. Di mana dan pada bulan apa hujan lebat paling sering terjadi? | Frekuensi hujan lebat = 100 × jumlah observasi dengan p > 10 ÷ jumlah observasi valid | Urutkan lokasi dan bandingkan dengan bulan sebelumnya, dalam poin persentase. |
| 3. Seberapa tinggi intensitas hujan tertinggi yang pernah tercatat di setiap lokasi? | Maksimum per jam = nilai p terbesar dalam periode terpilih | Bandingkan selisih maksimum terhadap bulan sebelumnya dalam mm. Tampilkan lokasi, waktu kejadian dan distribusi intensitas. |
| 4. Jika saat ini hujan, seberapa sering hujan masih berlangsung satu jam kemudian? | Persentase hujan berlanjut = 100 × jumlah pasangan dengan p(t) ≥ 0,1 dan p(t+1) ≥ 0,1 ÷ jumlah pasangan valid dengan p(t) ≥ 0,1 | Bandingkan jam awal dan lokasi yang sama terhadap bulan sebelumnya, dalam poin persentase. Tampilkan juga jumlah pasangan. |

Hitung pasangan pada lokasi yang sama dengan selisih tepat satu jam sebelum menerapkan filter pada waktu awal. Jam terakhir tanpa pasangan dikeluarkan dari penyebut KPI 4. Untuk bulan berjalan, bandingkan hanya hari dan jam lengkap yang sama pada bulan sebelumnya. Pada agregasi beberapa lokasi, jumlahkan pembilang dan penyebut sebelum membagi. Terapkan filter tanggal, wilayah dan lokasi secara konsisten.

## Acuan perhitungan historis

| Indikator | Nilai untuk 12 lokasi selama 2024–2025 |
|---|---:|
| Frekuensi hujan | 84.322 / 210.528 = 40,05% |
| Frekuensi hujan lebat | 1.157 / 210.528 = 0,55% |
| Maksimum per jam | 29,3 mm di Cirebon pada 19 Januari 2024 pukul 15.00 WIB |
| Persentase hujan berlanjut | 69.715 / 84.312 = 82,69% |

Angka acuan menggunakan CSV historis saja. Ada 12 jam terakhir tanpa pasangan, termasuk 10 jam hujan. Angka 82,69% menggambarkan frekuensi bersyarat pada data model. Untuk [prediksi satu jam ke depan](rain_prediction.md), nilai pada t+1 hanya boleh digunakan sebagai label saat evaluasi. Ketepatan terhadap kondisi lapangan memerlukan pengukuran stasiun dan waktu penerbitan data. Hindari penggunaan hasil ini sebagai peringatan cuaca langsung.
