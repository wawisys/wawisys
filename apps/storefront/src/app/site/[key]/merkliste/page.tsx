import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listStorefrontProducts, withTenant } from "@wawisys/db";
import { ProductGrid } from "@/components/product-card";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { withGroupPrices } from "@/lib/group-prices";
import { accountSession, shopMember } from "@/lib/portal";
import { savedProductIds } from "@/lib/wishlist";

/*
 * Merkliste (Sprint C13): gemerkte Artikel, neueste zuerst. Nicht mehr erhältliche Artikel
 * (inaktiv, nur für Mitglieder) fallen still heraus. Gäste sehen den Hinweis aufs Konto.
 */

export const metadata: Metadata = {
  title: "Merkliste",
  robots: { index: false, follow: false },
};

export default async function WishlistPage({ params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  const ids = await savedProductIds(front);
  const member = Boolean(await shopMember(front));
  const products = await withGroupPrices(
    front,
    await withTenant(db, front.shop.tenantId, (tx) =>
      listStorefrontProducts(tx, { ids, member, limit: ids.length || 1 }),
    ),
  );
  const loggedIn = Boolean(await accountSession(front));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Merkliste</h1>
      {loggedIn ? null : (
        <p className="rounded-card border border-border p-4 text-sm">
          Deine Merkliste liegt in diesem Browser.{" "}
          <Link
            href={`${base}/konto?weiter=/merkliste`}
            className="inline-flex min-h-11 items-center font-medium underline"
          >
            Melde dich an
          </Link>
          , dann ist sie auf allen Geräten da.
        </p>
      )}
      {products.length === 0 ? (
        <div className="space-y-4">
          <p className="text-muted">
            Noch nichts gemerkt. Tippe bei einem Artikel auf das Herz, dann findest du ihn hier
            wieder.
          </p>
          <Link
            href={`${base}/alle`}
            className="shop-button inline-flex min-h-12 items-center rounded-button px-6 font-medium"
          >
            Alle Artikel ansehen
          </Link>
        </div>
      ) : (
        <ProductGrid products={products} base={base} />
      )}
    </div>
  );
}
