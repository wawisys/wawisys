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
  // Schriften und Farbprofil für die E-Rechnung (PDF/A-3, src/lib/pdfa.ts) ins Image
  // und die EU-Mitteilung zur Gewährleistung (Anhang der Bestellbestätigung)
  outputFileTracingIncludes: { "/**": ["./assets/pdf/**", "./assets/recht/**"] },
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
          // Kamera nur für den eigenen Origin: Scanner im Lager und beim Packen
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          // HTTPS erzwingen (TLS macht mittwald); app.wawisys.com hat keine eigenen Subdomains
          ...(production ? [{ key: "Strict-Transport-Security", value: HSTS_ADMIN }] : []),
          ...(production ? [{ key: "Content-Security-Policy", value: CSP }] : []),
          // Die Verwaltung gehört nie in Suchmaschinen
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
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
