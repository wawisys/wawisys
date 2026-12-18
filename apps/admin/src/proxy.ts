import { NextResponse } from "next/server";
import { trackingPageCsp, trackingSettings } from "./lib/tracking-env";

/**
 * Login und Registrieren (K4, ENTSCHEIDUNGEN 70): Die Content-Security-Policy öffnet die Hosts der
 * eingeschalteten Tracking-Dienste. Zur Laufzeit, weil die Kennungen aus der Umgebung des
 * Containers kommen – die öffentlichen Images bleiben ohne. Alle anderen Seiten bekommen die
 * Policy aus next.config.ts.
 */
export function proxy() {
  const response = NextResponse.next();
  if (process.env.NODE_ENV === "production")
    response.headers.set("Content-Security-Policy", trackingPageCsp(trackingSettings()));
  return response;
}

// Muss TRACKED_PATHS in lib/tracking-env.ts entsprechen (Next.js verlangt hier feste Werte)
export const config = {
  matcher: ["/login", "/registrieren", "/registrieren/:path*"],
};
