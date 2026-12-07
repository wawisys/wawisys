import { NextResponse, type NextRequest } from "next/server";
import { homeRedirectTarget } from "./lib/home-redirect";
import { SITE_URL } from "./lib/site";

/**
 * Startseite → HOME_REDIRECT_URL, falls gesetzt (307, damit es sich zurücknehmen lässt);
 * sonst www.wawisys.com → wawisys.com (308, Pfad und Query bleiben)
 */
export function proxy(request: NextRequest) {
  const home = homeRedirectTarget(request.nextUrl.pathname);
  if (home) return NextResponse.redirect(home, 307);
  const host = request.headers.get("host")?.toLowerCase() ?? "";
  if (!host.startsWith("www.")) return NextResponse.next();
  return NextResponse.redirect(
    `${SITE_URL}${request.nextUrl.pathname}${request.nextUrl.search}`,
    308,
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|health$).*)"],
};
