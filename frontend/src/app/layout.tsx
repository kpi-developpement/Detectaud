import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Polices embarquées dans le projet : le build ne dépend pas de Google Fonts (serveur sans internet)
const instrument = localFont({
  variable: "--font-instrument",
  display: "swap",
  src: [
    { path: "./fonts/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
});

export const metadata: Metadata = {
  title: "Detectaud — Audit anti-fraude des appels",
  description:
    "Audit quotidien des enregistrements du NAS Kyntus : transcription locale et détection de fraude par mots-clés et analyse contextuelle.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${GeistSans.variable} ${GeistMono.variable} ${instrument.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
