import type { Metadata, Viewport } from "next";
import { Archivo, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], weight: ["400", "600", "700", "800"], variable: "--font-deva", display: "swap" });

export const metadata: Metadata = {
  title: "Press This · Every machine. Explained.",
  description: "Scan a machine. Ask in your language. See exactly what to press.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#f5f2eb", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${deva.variable}`}>
      <body>{children}</body>
    </html>
  );
}
