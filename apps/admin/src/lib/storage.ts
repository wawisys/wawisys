import path from "node:path";
import { env } from "./env";

/*
 * Wurzel des Speichers (STORAGE_DIR, auf mittwald das Volume `storage`, das Admin und Storefront
 * teilen). Speichern, Umwandeln und Lesen übernimmt @wawisys/media; Pfade sind relativ dazu.
 */
export const STORAGE_ROOT = path.resolve(env.STORAGE_DIR);

export function productImageDir(tenantId: string, productId: string): string {
  return path.posix.join("tenants", tenantId, "products", productId);
}

export function tenantDir(tenantId: string): string {
  return path.posix.join("tenants", tenantId);
}
