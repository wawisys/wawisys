import path from "node:path";
import type { NextConfig } from "next";
import { CSP } from "./src/lib/tracking-env";

// Content-Security-Policy: siehe src/lib/tracking-env.ts. Nur im Betrieb: der Entwicklungsserver
// braucht eval und WebSockets. Login und Registrieren bekommen sie in src/proxy.ts zur Laufzeit.
const production = process.env.NODE_ENV === "production";
const HSTS_ADMIN = "max-age=31536000; includeSubDomains";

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
