import path from "node:path";
import type { NextConfig } from "next";
import { RENAMED_POSTS } from "./src/lib/blog/redirects";

// Die Content-Security-Policy setzt src/proxy.ts zur Laufzeit (sie hängt an den Tracking-Kennungen
// aus der Umgebung, lib/tracking-env.ts)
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
  async redirects() {
    return Object.entries(RENAMED_POSTS).map(([from, to]) => ({
      source: `/blog/${from}`,
      destination: `/blog/${to}`,
      permanent: true,
    }));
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
        ],
      },
    ];
  },
};

export default nextConfig;
