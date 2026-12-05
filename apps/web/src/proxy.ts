import { NextResponse, type NextRequest } from "next/server";
import { SITE_URL } from "./lib/site";

/** www.wawisys.com → wawisys.com (308, Pfad und Query bleiben) */
export function proxy(request: NextRequest) {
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
