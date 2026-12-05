import { findShopByHostname, findShopBySlug } from "@wawisys/db";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { tlsAllowed } from "@/lib/tls-check";

/**
 * Für Caddy „on_demand_tls“ beim Selbsthosten (docs/SELBST-HOSTEN.md): 200 = Zertifikat holen,
 * 404 = nicht. Nur intern erreichbar machen (Caddy fragt über das Docker-Netz).
 */
export async function GET(request: Request) {
  const domain = new URL(request.url).searchParams.get("domain");
  const allowed = await tlsAllowed(domain, env.SHOPS_BASE_DOMAIN, (target) =>
    target.type === "slug"
      ? findShopBySlug(db, target.slug)
      : findShopByHostname(db, target.hostname),
  );
  return new Response(null, { status: allowed ? 200 : 404 });
}

export const dynamic = "force-dynamic";
