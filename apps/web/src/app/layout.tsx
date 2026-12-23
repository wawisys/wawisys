import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { toPublicConfig } from "@wawisys/consent";
import { ConsentHead, ConsentProvider, ConsentScript, ConsentUI } from "@wawisys/consent/react";
import "@wawisys/consent/styles.css";
import { SITE_URL } from "@/lib/site";
import { matomoSnippet, trackingConsent, trackingSettings } from "@/lib/tracking";
import "./globals.css";

// Selbst ausgeliefert per next/font – keine Anfragen an Google
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
  preload: false,
});

const DESCRIPTION =
  "Warenwirtschaft und Online-Shop für kleine Händler: Artikel, Bestand und Bestellungen in einer App, am Schreibtisch oder am Handy. Open Source, gehostet in Deutschland.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "wawisys – Lager, Shop und Bestellungen in einer App",
    template: "%s · wawisys",
  },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "de_DE",
    siteName: "wawisys",
    url: "/",
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "white" },
    { media: "(prefers-color-scheme: dark)", color: "black" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Tracking nur mit Kennungen zur Laufzeit (lib/tracking.ts) – sonst kein Banner, nichts von
  // Dritten. Darum wird jede Seite beim Aufruf gerendert statt beim Bauen.
  await connection();
  const tracking = trackingSettings();
  const consent = trackingConsent(tracking);
  return (
    <html lang="de" className={`${geist.variable} ${geistMono.variable}`}>
      <body className="bg-surface text-text">
        {consent ? (
          <>
            <ConsentHead config={consent} />
            <ConsentProvider config={toPublicConfig(consent)} logUrl={null}>
              {children}
              {tracking.matomo ? (
                <ConsentScript
                  id="wws-matomo"
                  category="statistics"
                  inline={matomoSnippet(tracking.matomo)}
                />
              ) : null}
              <ConsentUI shopName="wawisys" />
            </ConsentProvider>
          </>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
