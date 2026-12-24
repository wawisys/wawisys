import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  formatAspects,
  formatPrice,
  formatPriceInput,
  getMarketplaceConnection,
  getProduct,
  listListings,
  variantLabel,
  withTenant,
  type EbayCategory,
} from "@wawisys/db";
import { Alert, Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { ebayCategoriesFor, ebayMessage } from "@/lib/ebay";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { ListingForm } from "./listing-form";

export const metadata: Metadata = { title: "Bei eBay verkaufen" };

const STATUS = {
  draft: { label: "Entwurf", tone: "neutral" },
  active: { label: "Aktiv bei eBay", tone: "brand" },
  ended: { label: "Beendet", tone: "neutral" },
  error: { label: "Fehler", tone: "danger" },
} as const;

export default async function ProductEbayPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const product = await getProduct(tx, id.data);
    return {
      product,
      connection: await getMarketplaceConnection(tx, "ebay"),
      listings: product ? await listListings(tx, "ebay", { productId: product.id }) : [],
    };
  });
  const { product, connection, listings } = data;
  if (!product) notFound();

  let categories: EbayCategory[] = [];
  let categoryError: string | null = null;
  if (connection) {
    try {
      categories = await ebayCategoriesFor(tenant.tenantId, product.title);
    } catch (error) {
      categoryError = ebayMessage(error);
    }
  }
  const ebayHost =
    env.EBAY_ENVIRONMENT === "sandbox" ? "https://sandbox.ebay.de" : "https://www.ebay.de";
  const settings = connection?.settings ?? {};
  const ready = Boolean(
    settings.merchantLocationKey &&
    settings.fulfillmentPolicyId &&
    settings.paymentPolicyId &&
    settings.returnPolicyId,
  );

  return (
    <>
      <PageHeader title={`${product.title} bei eBay`} />
      <div className="space-y-6">
        {!connection ? (
          <Alert tone="info">
            Verbinde zuerst dein eBay-Konto unter{" "}
            <Link href="/einstellungen/marktplaetze" className="font-medium text-brand underline">
              Einstellungen → Marktplätze
            </Link>
            .
          </Alert>
        ) : (
          <>
            {!ready ? (
              <Alert tone="info">
                Wähle unter{" "}
                <Link
                  href="/einstellungen/marktplaetze"
                  className="font-medium text-brand underline"
                >
                  Einstellungen → Marktplätze
                </Link>{" "}
                noch Versandort und Richtlinien – vorher nimmt eBay keine Angebote an.
              </Alert>
            ) : null}
            {categoryError ? (
              <Alert tone="danger">Kategorie-Vorschläge nicht abrufbar: {categoryError}</Alert>
            ) : null}
            <p className="text-sm text-muted">
              Titel, Beschreibung, Bilder, EAN und Bestand kommen aus dem Artikel. Bestand und Preis
              gleicht wawisys danach alle fünf Minuten ab; ändern sich Texte oder Bilder, tippe auf
              „Bei eBay aktualisieren“.
            </p>
            {product.variants.map((v) => {
              const listing = listings.find((l) => l.variantId === v.id);
              const label = variantLabel(v.optionValues, product.options);
              const options = [
                ...(listing && !categories.some((c) => c.id === listing.categoryId)
                  ? [{ id: listing.categoryId, path: listing.categoryName || listing.categoryId }]
                  : []),
                ...categories.map((c) => ({ id: c.id, path: c.path })),
              ];
              const status = STATUS[listing?.status ?? "draft"];
              return (
                <Card key={v.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-medium">{label || product.title}</h2>
                      <p className="font-mono text-xs text-muted">{v.sku}</p>
                    </div>
                    {listing ? (
                      <Badge tone={status.tone}>{status.label}</Badge>
                    ) : (
                      <Badge>Nicht eingestellt</Badge>
                    )}
                  </div>
                  {listing?.error ? <Alert tone="danger">{listing.error}</Alert> : null}
                  {listing?.status === "active" && listing.listingId ? (
                    <p className="text-sm">
                      <a
                        href={`${ebayHost}/itm/${listing.listingId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-brand underline"
                      >
                        Angebot bei eBay ansehen
                      </a>{" "}
                      · übertragen: {listing.pushedQuantity ?? 0} Stück zu{" "}
                      {formatPrice(listing.pushedPrice ?? v.priceGross)}
                    </p>
                  ) : null}
                  {!v.ean ? (
                    <p className="text-sm text-muted">
                      Ohne EAN verlangt eBay in vielen Kategorien „Marke“ und „Herstellernummer“ als
                      Merkmal.
                    </p>
                  ) : null}
                  <ListingForm
                    productId={product.id}
                    variantId={v.id}
                    categories={options}
                    categoryId={listing?.categoryId ?? ""}
                    price={listing?.price ? formatPriceInput(listing.price) : ""}
                    aspects={listing ? formatAspects(listing.aspects) : ""}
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
