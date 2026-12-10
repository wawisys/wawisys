import path from "node:path";
import type { NextConfig } from "next";
import {
  TRACKED_PATHS,
  trackingActive,
  trackingCsp,
  trackingSettings,
} from "./src/lib/tracking-env";

/*
 * Content-Security-Policy (ENTWICKLERREGELN.md Abschnitt 5). Alles kommt vom eigenen Origin, auch
 * Schriften und Bilder. Skripte brauchen 'unsafe-inline' (Next.js schreibt die RSC-Daten inline);
 * die Policy schützt deshalb vor allem davor, dass eingeschleuster Code Daten an fremde Hosts
 * schickt (connect-src, img-src) oder Plugins und fremde <base> lädt. Nur im Betrieb: der
 * Entwicklungsserver braucht eval und WebSockets.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");
const production = process.env.NODE_ENV === "production";
const HSTS_ADMIN = "max-age=31536000; includeSubDomains";

// Tracking nur auf Login und Registrieren (K4, ENTSCHEIDUNGEN 70) – ohne Kennungen beim Bauen aus
const tracking = trackingSettings();
const trackingHosts = trackingCsp(tracking);
const TRACKING_CSP = trackingActive(tracking)
  ? CSP.replace(
      "script-src 'self' 'unsafe-inline'",
      `script-src 'self' 'unsafe-inline' ${trackingHosts.script.join(" ")}`,
    )
      .replace(
        "img-src 'self' data: blob:",
        `img-src 'self' data: blob: ${trackingHosts.img.join(" ")}`,
      )
      .replace("connect-src 'self'", `connect-src 'self' ${trackingHosts.connect.join(" ")}`)
  : null;

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  transpilePackages: ["@wawisys/ui", "@wawisys/apps", "@wawisys/legal", "@wawisys/consent"],
  // Native Bildbibliothek nicht bündeln (Plattform-Binärdatei im Image, siehe packages/media)
  serverExternalPackages: ["sharp"],
  experimental: {
    // Logo-Upload im Firmenprofil (Grenze in src/lib/storage.ts, hier etwas Luft für das Formular)
    serverActions: { bodySizeLimit: "3mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // HTTPS erzwingen (TLS macht mittwald); app.wawisys.com hat keine eigenen Subdomains
          ...(production ? [{ key: "Strict-Transport-Security", value: HSTS_ADMIN }] : []),
          ...(production ? [{ key: "Content-Security-Policy", value: CSP }] : []),
          // Die Verwaltung gehört nie in Suchmaschinen
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      // Login und Registrieren: Hosts der eingeschalteten Dienste (spätere Einträge gewinnen)
      ...(production && TRACKING_CSP
        ? TRACKED_PATHS.map((source) => ({
            source,
            headers: [{ key: "Content-Security-Policy", value: TRACKING_CSP }],
          }))
        : []),
      // Seiten-Editor (Phase W): bettet den Shop als iframe ein. Die Adressen der Shops stehen
      // beim Bauen nicht fest (selbst gehostete Images), darum hier jede https-Adresse; Daten
      // nach außen sperrt weiter connect-src
      ...(production
        ? [
            {
              source: "/einstellungen/shop/seiten",
              headers: [
                {
                  key: "Content-Security-Policy",
                  value: CSP.replace(
                    "default-src 'self'",
                    "default-src 'self'; frame-src 'self' https:",
                  ),
                },
              ],
            },
          ]
        : []),
      {
        // Vorschau des Cookie-Banners (K2): nur im Admin selbst einbettbar – spätere Einträge
        // überschreiben gleichnamige Kopfzeilen
        source: "/vorschau/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          ...(production
            ? [
                {
                  key: "Content-Security-Policy",
                  value: CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
