import path from "node:path";
import type { NextConfig } from "next";
import { trackingCsp, trackingSettings } from "./src/lib/tracking-env";

/*
 * Content-Security-Policy (ENTWICKLERREGELN.md Abschnitt 5). Alles kommt vom eigenen Origin, auch
 * Schriften und Bilder. Skripte brauchen 'unsafe-inline' (Next.js schreibt die RSC-Daten inline);
 * die Policy schützt deshalb vor allem davor, dass eingeschleuster Code Daten an fremde Hosts
 * schickt (connect-src, img-src) oder Plugins und fremde <base> lädt. Nur im Betrieb: der
 * Entwicklungsserver braucht eval und WebSockets.
 *
 * Tracking (lib/tracking.ts) öffnet nur die Hosts der eingeschalteten Dienste – ohne Kennungen
 * beim Bauen bleibt alles beim eigenen Origin.
 */
const hosts = trackingCsp(trackingSettings());
const extra = (list: string[]) => (list.length > 0 ? ` ${list.join(" ")}` : "");
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${extra(hosts.script)}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${extra(hosts.img)}`,
  "font-src 'self' data:",
  `connect-src 'self'${extra(hosts.connect)}`,
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join("; ");
const production = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  transpilePackages: ["@wawisys/ui", "@wawisys/apps", "@wawisys/legal", "@wawisys/consent"],
  experimental: {
    // CSS ins HTML einbetten: spart die blockierende CSS-Anfrage vor dem ersten Zeichnen
    inlineCss: true,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Ohne includeSubDomains: das gälte für alle <slug>.wawisys.com (SECURITY_AUDIT.md F-04)
          ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
          ...(production ? [{ key: "Content-Security-Policy", value: CSP }] : []),
        ],
      },
    ];
  },
};

export default nextConfig;
