import { notFound, permanentRedirect } from "next/navigation";
import { findRedirect, withTenant } from "@wawisys/db";
import { db } from "./db";
import { getFront, shopBase } from "./front";

/**
 * Statt 404: gibt es für diesen Pfad eine Weiterleitung aus einem Umzug (z. B. alte
 * WooCommerce-Adresse /produkt/salz → /produkt/salz-2), dauerhaft dorthin; sonst 404.
 */
export async function redirectOrNotFound(key: string, path: string): Promise<never> {
  const front = await getFront(key);
  if (front) {
    const target = await withTenant(db, front.shop.tenantId, (tx) => findRedirect(tx, path));
    if (target && target !== path) permanentRedirect(`${await shopBase()}${target}`);
  }
  notFound();
}
