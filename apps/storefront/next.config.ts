import path from "node:path";
import type { NextConfig } from "next";

/*
 * Content-Security-Policy setzt der Proxy je Shop (src/lib/csp.ts, Sprint K1): Fremde Hosts sind
 * nur offen für die Dienste, die der Shop im Cookie-Banner eingetragen hat.
 */

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  transpilePackages: ["@wawisys/ui", "@wawisys/apps", "@wawisys/consent"],
  serverExternalPackages: ["sharp"],
  experimental: {
    // Kein inlineCss: Es bettete das ganze CSS samt aller 18 Schriften zweimal in jede Seite
    // (≈ 230 KB), ohne messbaren Lighthouse-Gewinn – kostete aber ein Fünftel des Durchsatzes
    // (Lasttest 29.10., ENTSCHEIDUNGEN.md Punkt 47).
    inlineCss: false,
  },
  async headers() {
    return [
      {
        // Texterkennung und Barcode-Leser der Kamera-Suche (public/ocr, beim Bauen kopiert)
        source: "/ocr/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
      {
        // Im Editor-Modus (Phase W) bettet der Admin den Shop ein – dann gilt nur frame-ancestors
        // der CSP (Proxy), sonst SAMEORIGIN
        source: "/:path*",
        missing: [{ type: "query", key: "wws_editor" }],
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Kamera nur für den eigenen Shop: Kamera-Suche nach Herstellernummer (Sprint Q9)
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          // Ohne includeSubDomains: auf Händler-Domains gälte es sonst für deren ganze Domain
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
