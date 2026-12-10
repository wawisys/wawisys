import { cache } from "react";
import { listStorefrontCategories, listStorefrontProducts, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";

/*
 * Daten für Abschnitte (Phase W). Jeder Abschnitt lädt selbst; cache() legt gleiche Abfragen
 * einer Seite zusammen (zweimal „Neuheiten“ = eine Abfrage).
 */

export const shopCategories = cache((tenantId: string, member: boolean) =>
  withTenant(db, tenantId, (tx) => listStorefrontCategories(tx, member)),
);

export const newestProducts = cache((tenantId: string, member: boolean, limit: number) =>
  withTenant(db, tenantId, (tx) => listStorefrontProducts(tx, { sort: "neu", limit, member })),
);

/** Eigener Pfad bekommt die Basis des Shops, fremde Ziele bleiben */
export const shopHref = (base: string, href: string) =>
  href.startsWith("/") ? `${base}${href}` : href;

/** Von Hand gewählte Artikel in der gewählten Reihenfolge; unsichtbare fallen weg */
export async function pickedProducts(tenantId: string, member: boolean, ids: string[]) {
  if (ids.length === 0) return [];
  return withTenant(db, tenantId, (tx) =>
    listStorefrontProducts(tx, { ids, member, limit: ids.length }),
  );
}
