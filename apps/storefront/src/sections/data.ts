import { cache } from "react";
import {
  featuredReviews,
  getReviewSettings,
  listStorefrontCategories,
  listStorefrontProducts,
  mediaAlts,
  shopReviewSummary,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";

/*
 * Daten für Abschnitte (Phase W). Jeder Abschnitt lädt selbst; cache() legt gleiche Abfragen
 * einer Seite zusammen (zweimal „Neuheiten“ = eine Abfrage).
 */

export const shopCategories = cache((tenantId: string, member: boolean) =>
  withTenant(db, tenantId, (tx) => listStorefrontCategories(tx, member)),
);

export const newestProducts = cache(
  (tenantId: string, member: boolean, limit: number, inStockOnly = false) =>
    withTenant(db, tenantId, (tx) =>
      listStorefrontProducts(tx, { sort: "neu", limit, member, inStockOnly }),
    ),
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

/**
 * Bewertungen des ganzen Shops (R5) für Abschnitt und Siegel – null, wenn Bewertungen aus sind.
 * Einmal je Seite, auch wenn Abschnitt und Siegel beide danach fragen.
 */
export const shopReviews = cache((tenantId: string) =>
  withTenant(db, tenantId, async (tx) => {
    const settings = await getReviewSettings(tx);
    if (!settings.enabled) return null;
    return { settings, summary: await shopReviewSummary(tx) };
  }),
);

export const shownReviews = cache(
  (tenantId: string, minStars: number, limit: number, withPhoto: boolean) =>
    withTenant(db, tenantId, (tx) => featuredReviews(tx, { minStars, limit, withPhoto })),
);

/** Alt-Texte aus der Medienbibliothek – Bilder ohne bleiben schmückend (alt="") */
export const imageAlts = cache((tenantId: string) =>
  withTenant(db, tenantId, (tx) => mediaAlts(tx)),
);

export async function altOf(
  tenantId: string,
  image: { basePath: string } | null | undefined,
): Promise<string> {
  if (!image) return "";
  return (await imageAlts(tenantId)).get(image.basePath) ?? "";
}
