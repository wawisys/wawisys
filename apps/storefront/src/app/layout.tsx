import type { Viewport } from "next";
import {
  Archivo,
  Bricolage_Grotesque,
  DM_Sans,
  EB_Garamond,
  Fraunces,
  Geist,
  Inter,
  Josefin_Sans,
  Lora,
  Manrope,
  Nunito,
  Outfit,
  Playfair_Display,
  Sora,
  Source_Serif_4,
  Space_Grotesk,
  Syne,
  Work_Sans,
} from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

/*
 * Alle Schriften der Schriftpaare und der Auswahl aus Theme v3 (packages/db/src/theme.ts: FONTS) –
 * selbst ausgeliefert per
 * next/font. preload: false, weil next/font sonst jede Schrift vorab lädt – auch die der
 * Paare, die der Shop nicht nutzt. Der Browser holt nur die verwendeten; bis dahin steht der
 * Text in der Ersatzschrift (display: swap), das Banner-Bild konkurriert nicht um Bandbreite.
 */
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  display: "swap",
  preload: false,
});
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  preload: false,
});
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
  preload: false,
});
const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
  preload: false,
});
const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
  preload: false,
});
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
  preload: false,
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
  preload: false,
});
const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
  preload: false,
});
const workSans = Work_Sans({
  subsets: ["latin"],
  variable: "--font-work-sans",
  display: "swap",
  preload: false,
});
const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
  preload: false,
});
const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
  preload: false,
});
const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  display: "swap",
  preload: false,
});
const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
  display: "swap",
  preload: false,
});
const josefin = Josefin_Sans({
  subsets: ["latin"],
  variable: "--font-josefin",
  display: "swap",
  preload: false,
});
const lora = Lora({
  subsets: ["latin"],
  variable: "--font-lora",
  display: "swap",
  preload: false,
});
const garamond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-garamond",
  display: "swap",
  preload: false,
});
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "white",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="de"
      className={[
        bricolage,
        fraunces,
        inter,
        geist,
        playfair,
        nunito,
        spaceGrotesk,
        dmSans,
        manrope,
        workSans,
        outfit,
        archivo,
        sora,
        syne,
        josefin,
        lora,
        garamond,
        sourceSerif,
      ]
        .map((font) => font.variable)
        .join(" ")}
    >
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
