import type { Metadata } from "next";
import { APP_META, KOTA_JABAR } from "@/lib/constants";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";

export const metadata: Metadata = {
  title: "Tentang data & metodologi",
};

const VARIABLE_GLOSSARY = [
  {
    name: "precipitation",
    unit: "mm/jam",
    desc: "Curah hujan bersih hasil rekonsiliasi fisika rain + showers per jam.",
  },
  {
    name: "rain & showers",
    unit: "mm/jam",
    desc: "Komponen hujan stratiform (rain) dan hujan konvektif lokal (showers).",
  },
  {
    name: "precipitation_probability",
    unit: "%",
    desc: "Probabilitas presipitasi; nilai hilang di Bronze diimputasi median terstratifikasi (weather_code × is_raining) di Silver.",
  },
  {
    name: "temperature_2m & dew_point_2m",
    unit: "°C",
    desc: "Suhu udara & titik embun pada ketinggian 2 meter (dengan koreksi fisika dew_point ≤ temperature).",
  },
  {
    name: "relative_humidity_2m",
    unit: "%",
    desc: "Kelembapan relatif udara pada ketinggian 2 meter.",
  },
  {
    name: "vapour_pressure_deficit",
    unit: "kPa",
    desc: "Defisit tekanan uap air (VPD) untuk indikator kelembapan atmosfer dan stres transpirasi.",
  },
  {
    name: "weather_code & weather_label",
    unit: "WMO",
    desc: "Kode kondisi cuaca standar Organisasi Meteorologi Dunia (WMO) beserta label Bahasa Indonesia.",
  },
] as const;

export default function TentangDataPage() {
  return (
    <div className="flex flex-col gap-6 pb-10">
      <EditorialPageHeader
        title="Tentang data & metodologi"
        subtitle={APP_META.defaultSubtitle}
      />

      {/* Top 3 Methodology Pillars (Stitch Screen 10) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 py-4 border-y border-outline">
        <div className="flex flex-col gap-2">
          <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
            Sumber &amp; resolusi data
          </h2>
          <p className="font-body text-[14px] leading-[1.5] text-on-surface-muted">
            Data diambil dari{" "}
            <strong className="font-semibold text-on-surface">
              Open-Meteo Historical Forecast API
            </strong>{" "}
            pada 12 titik kota dan kabupaten di Jawa Barat dengan resolusi
            per jam dalam zona waktu{" "}
            <strong className="font-semibold text-on-surface">
              Asia/Jakarta (WIB)
            </strong>
            . Periode dasar mencakup 1 Jan 2024 – 31 Des 2025 (210.528 baris)
            serta pembaruan inkremental harian melalui GitHub Actions.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t lg:border-t-0 lg:border-l border-outline pt-4 lg:pt-0 lg:pl-7">
          <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
            Ambang batas curah hujan
          </h2>
          <ul className="flex flex-col gap-1.5 font-body text-[14px] text-on-surface-muted tabular-nums">
            <li className="flex justify-between gap-4">
              <span>Jam hujan (tercatat)</span>
              <strong className="font-semibold text-on-surface">
                ≥ 0,1 mm/jam
              </strong>
            </li>
            <li className="flex justify-between gap-4">
              <span>Hujan ringan</span>
              <strong className="font-semibold text-on-surface">
                0,1 – 5,0 mm/jam
              </strong>
            </li>
            <li className="flex justify-between gap-4">
              <span>Hujan sedang</span>
              <strong className="font-semibold text-on-surface">
                5,1 – 10,0 mm/jam
              </strong>
            </li>
            <li className="flex justify-between gap-4">
              <span>Hujan lebat</span>
              <strong className="font-semibold text-accent">
                &gt; 10,0 mm/jam
              </strong>
            </li>
            <li className="flex justify-between gap-4">
              <span>Hujan sangat lebat</span>
              <strong className="font-semibold text-accent">
                &gt; 20,0 mm/jam
              </strong>
            </li>
          </ul>
        </div>

        <div className="flex flex-col gap-2 border-t lg:border-t-0 lg:border-l border-outline pt-4 lg:pt-0 lg:pl-7">
          <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
            Rumus persistensi satu jam
          </h2>
          <p className="font-body text-[14px] leading-[1.5] text-on-surface-muted tabular-nums">
            Mengukur probabilitas hujan tetap berlangsung satu jam berikutnya
            hanya dari pasangan jam yang tepat berjarak 1 jam pada wilayah yang
            sama:
            <span className="block mt-2 px-3 py-2 bg-surface-tinted/70 border border-outline font-mono text-[12.5px] text-on-surface">
              P(t+1 &gt; 0 | t &gt; 0) = 69.715 / 84.312 = 82,69%
            </span>
          </p>
        </div>
      </section>

      {/* Architecture Flow: ETL vs ELT Medallion */}
      <section className="flex flex-col gap-3 pb-5 border-b border-outline">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
            Arsitektur alur data: Medallion ELT di Supabase PostgreSQL
          </h2>
          <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
            23 kolom mentah → 26 kolom bersih → 12 agregat kota
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
          {[
            {
              step: "01 · Extract",
              title: "Open-Meteo API",
              desc: "Mengambil 23 kolom cuaca per jam untuk 12 kota Jawa Barat via GitHub Actions harian (H−2).",
            },
            {
              step: "02 · ELT Raw",
              title: "cuaca_jabar_elt_raw",
              desc: "Memuat seluruh baris mentah apa adanya ke Supabase PostgreSQL tanpa mengubah nilai NaN asli.",
            },
            {
              step: "03 · ELT & ETL Clean",
              title: "cuaca_jabar_elt_clean",
              desc: "Transformasi in-database via SQL Window Functions (setara dengan cuaca_jabar_etl_clean): rekonsiliasi hujan, koreksi dew point, imputasi median, & label WMO.",
            },
            {
              step: "04 · Summary & Dashboard",
              title: "City Summary View + Next.js",
              desc: "View agregat cuaca_jabar_elt_city_summary dan REST API server-side Next.js untuk visualisasi ECharts, MapLibre, dan integrasi ML Wildan.",
            },
          ].map((stage) => (
            <div
              key={stage.step}
              className="border border-outline bg-surface-tinted/35 p-4 flex flex-col gap-1.5"
            >
              <span className="font-caption text-[12px] font-semibold text-accent tabular-nums">
                {stage.step}
              </span>
              <h3 className="font-headline text-[17.5px] font-medium text-on-surface">
                {stage.title}
              </h3>
              <p className="font-body text-[13px] leading-[1.45] text-on-surface-muted">
                {stage.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Split: Variable Glossary + 12 Cities & Team */}
      <section className="grid grid-cols-1 xl:grid-cols-[55fr_45fr] gap-8 items-start">
        <div className="flex flex-col gap-3">
          <h2 className="font-headline text-[19px] md:text-[20.5px] font-medium text-on-surface border-b border-outline pb-2">
            Kamus variabel utama
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-outline text-on-surface-muted text-[12px]">
                  <th className="py-2 pr-3">Variabel</th>
                  <th className="py-2 pr-3">Satuan</th>
                  <th className="py-2">Deskripsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {VARIABLE_GLOSSARY.map((v) => (
                  <tr key={v.name}>
                    <td className="py-2.5 pr-3 font-mono text-[12px] text-on-surface whitespace-nowrap align-top">
                      {v.name}
                    </td>
                    <td className="py-2.5 pr-3 font-caption text-[12px] text-on-surface-muted whitespace-nowrap align-top">
                      {v.unit}
                    </td>
                    <td className="py-2.5 text-on-surface-muted align-top">
                      {v.desc}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col gap-5 border-t xl:border-t-0 xl:border-l border-outline pt-5 xl:pt-0 xl:pl-7">
          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-[19px] md:text-[20.5px] font-medium text-on-surface border-b border-outline pb-2">
              12 titik pengamatan Jawa Barat
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
              {KOTA_JABAR.map((k) => (
                <div
                  key={k.city}
                  className="flex items-baseline justify-between py-1 border-b border-outline/60"
                >
                  <span className="font-medium text-on-surface">
                    {k.city}{" "}
                    <span className="font-normal text-on-surface-muted text-[12px]">
                      ({k.region})
                    </span>
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                    {k.latitude.toFixed(2)}, {k.longitude.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-outline bg-surface-tinted/40 p-4 flex flex-col gap-1.5">
            <span className="font-caption text-[12px] font-semibold text-on-surface-muted">
              Tim Pengembang · Big Data Kelompok 7
            </span>
            <p className="font-body text-[13.5px] text-on-surface">
              <strong>Hilarius Yoga Baskoro</strong> — Arsitektur &amp;
              Pengembangan Full-Stack Dashboard (Next.js, ECharts, MapLibre)
            </p>
            <p className="font-body text-[13.5px] text-on-surface">
              <strong>Wildan Janitra Ramadhan</strong> — Data Engineering (ETL /
              ELT Medallion Supabase) &amp; Pemodelan Machine Learning
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
