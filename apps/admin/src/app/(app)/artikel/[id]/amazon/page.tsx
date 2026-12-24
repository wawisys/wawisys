import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  formatPrice,
  formatPriceInput,
  getMarketplaceConnection,
  getProduct,
  listListings,
  variantLabel,
  withTenant,
  type AmazonProduct,
} from "@wawisys/db";
import { Alert, Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { amazonMessage, amazonProductsFor } from "@/lib/amazon";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ListingForm } from "./listing-form";

export const metadata: Metadata = { title: "Bei Amazon verkaufen" };

const STATUS = {
  draft: { label: "Entwurf", tone: "neutral" },
  active: { label: "An Amazon übertragen", tone: "brand" },
  ended: { label: "Gelöscht", tone: "neutral" },
  error: { label: "Fehler", tone: "danger" },
} as const;

/** Höchstens so viele EAN-Abfragen je Seitenaufruf (Katalog: 2 Abfragen je Sekunde) */
const LOOKUPS = 8;

export default async function ProductAmazonPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { product, connection, listings } = await withTenant(db, tenant.tenantId, async (tx) => {
    const product = await getProduct(tx, id.data);
    return {
      product,
      connection: await getMarketplaceConnection(tx, "amazon"),
      listings: product ? await listListings(tx, "amazon", { productId: product.id }) : [],
    };
  });
  if (!product) notFound();

  // Vorschläge: Amazon-Produkte zur EAN der Varianten, die noch kein Angebot haben
  const matches = new Map<string, AmazonProduct[]>();
  let lookupError: string | null = null;
  if (connection) {
    const open = product.variants
      .filter((v) => v.ean && !listings.some((l) => l.variantId === v.id))
      .slice(0, LOOKUPS);
    for (const v of open) {
      try {
        matches.set(v.id, await amazonProductsFor(tenant.tenantId, v.ean!));
      } catch (error) {
        lookupError = amazonMessage(error);
        break;
      }
    }
  }

  return (
    <>
      <PageHeader title={`${product.title} bei Amazon`} />
      <div className="space-y-6">
        {!connection ? (
          <Alert tone="info">
            Verbinde zuerst dein Amazon-Konto unter{" "}
            <Link href="/einstellungen/marktplaetze" className="font-medium text-brand underline">
              Einstellungen → Marktplätze
            </Link>
            .
          </Alert>
        ) : (
          <>
            {lookupError ? (
              <Alert tone="danger">Suche bei Amazon nicht möglich: {lookupError}</Alert>
            ) : null}
            <p className="text-sm text-muted">
              Dein Angebot hängt sich an ein Produkt, das es bei Amazon.de schon gibt – Texte und
              Bilder kommen von Amazon. wawisys sucht es über die EAN. Bestand und Preis gleicht
              wawisys danach alle fünf Minuten ab.
            </p>
            {product.variants.map((v) => {
              const listing = listings.find((l) => l.variantId === v.id);
              const label = variantLabel(v.optionValues, product.options);
              const found = matches.get(v.id) ?? [];
              const status = STATUS[listing?.status ?? "draft"];
              return (
                <Card key={v.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-medium">{label || product.title}</h2>
                      <p className="font-mono text-xs text-muted">
                        {v.sku}
                        {v.ean ? ` · EAN ${v.ean}` : ""}
                      </p>
                    </div>
                    {listing ? (
                      <Badge tone={status.tone}>{status.label}</Badge>
                    ) : (
                      <Badge>Nicht eingestellt</Badge>
                    )}
                  </div>
                  {listing?.error ? <Alert tone="danger">{listing.error}</Alert> : null}
                  {listing ? (
                    <p className="text-sm">
                      <a
                        href={`https://www.amazon.de/dp/${listing.categoryId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-brand underline"
                      >
                        {listing.categoryName || listing.categoryId}
                      </a>
                      {listing.status === "active"
                        ? ` · übertragen: ${listing.pushedQuantity ?? 0} Stück zu ${formatPrice(listing.pushedPrice ?? v.priceGross)}`
                        : ""}
                    </p>
                  ) : found.length > 0 ? (
                    <div className="text-sm">
                      <p className="text-muted">Bei Amazon zur EAN gefunden:</p>
                      <ul className="list-disc pl-5">
                        {found.map((p) => (
                          <li key={p.asin}>
                            <span className="font-mono">{p.asin}</span> – {p.title}
                            {p.brand ? ` (${p.brand})` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-sm text-muted">
                      {v.ean
                        ? "Zu dieser EAN kennt Amazon.de kein Produkt. Trage die ASIN selbst ein, wenn es das Produkt dort gibt."
                        : "Ohne EAN findet wawisys das Produkt nicht – trage die ASIN selbst ein."}
                    </p>
                  )}
                  <ListingForm
                    productId={product.id}
                    variantId={v.id}
                    asin={listing?.categoryId ?? (found.length === 1 ? found[0]!.asin : "")}
                    price={listing?.price ? formatPriceInput(listing.price) : ""}
                    active={listing?.status === "active"}
                    shopPrice={formatPrice(v.priceGross)}
                  />
                </Card>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}
