import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { QueryProvider } from "@/components/providers/query-provider";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Sunda Intelligence — Pola hujan Jawa Barat",
    template: "Sunda Intelligence — %s",
  },
  description:
    "Sunda Intelligence — Dashboard analitik pola cuaca dan curah hujan per jam di 12 kota/kabupaten Jawa Barat (Kelompok 7 Big Data).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${newsreader.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-surface text-on-surface font-body selection:bg-primary selection:text-on-primary">
        <QueryProvider>
          <AppShell>{children}</AppShell>
        </QueryProvider>
      </body>
    </html>
  );
}
