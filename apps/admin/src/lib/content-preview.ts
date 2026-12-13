import { schema, sealContentPreview, type Tx } from "@wawisys/db";
import { secretKeys } from "./secret-box";
import { shopUrl } from "./urls";

/**
 * Vorschau-Link für Artikel, Seiten, Beiträge und Kategorien (Len, 13.12.): öffnet die Seite im
 * Shop in einem neuen Tab – auch, wenn sie noch Entwurf oder der Artikel inaktiv ist. Der Schlüssel
 * gilt zwei Stunden und nur für diesen Shop (packages/db/src/content-preview.ts).
 */
export async function previewLinkFor(tx: Tx): Promise<((path: string) => string) | null> {
  const [shop] = await tx
    .select({ id: schema.shops.id, slug: schema.shops.slug })
    .from(schema.shops)
    .limit(1);
  if (!shop) return null;
  const token = sealContentPreview(shop.id, secretKeys());
  const base = `${shopUrl(shop.slug)}/vorschau/inhalt?t=${encodeURIComponent(token)}`;
  return (path: string) => `${base}&ziel=${encodeURIComponent(path)}`;
}
