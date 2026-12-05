import { cache } from "react";
import { findShopByHostname, findShopBySlug, type ResolvedShop } from "@wawisys/db";
import { db } from "./db";
import { targetFromKey } from "./host";

/** Shop zum internen Schlüssel (Slug oder Domain); einmal pro Anfrage, Layout und Seite teilen ihn. */
export const getShop = cache(async (key: string): Promise<ResolvedShop | null> => {
  const target = targetFromKey(decodeURIComponent(key));
  return target.type === "slug"
    ? findShopBySlug(db, target.slug)
    : findShopByHostname(db, target.hostname);
});
