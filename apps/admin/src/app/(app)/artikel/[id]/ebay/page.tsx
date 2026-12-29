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
import { ConvertForm, GroupForm } from "./group-form";
import { ListingForm } from "./listing-form";

export const metadata: Metadata = { title: "Bei eBay verkaufen" };

const STATUS = {
  draft: { label: "Entwurf", tone: "neutral" },
  active: { label: "Aktiv bei eBay", tone: "brand" },
  ended: { label: "Beendet", tone: "neutral" },
  error: { label: "Fehler", tone: "danger" },
} as const;

export default async function ProductEbayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ umgestellt?: string }>;
}) {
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
  const converted = (await searchParams).umgestellt;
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
  // Ab zwei Varianten: ein Angebot mit Auswahl (Variantengruppe); laufende Einzelangebote
  // bleiben, bis der Händler umstellt
  const grouped = product.variants.length >= 2;
  const legacy = listings.some((l) => !l.details.groupKey && l.status === "active");
  const members = listings.filter((l) => l.details.groupKey === product.id);
  const first = members[0] ?? listings[0];
  const groupStatus = members.some((l) => l.status === "error")
    ? "error"
    : members.some((l) => l.status === "active")
      ? "active"
      : (members[0]?.status ?? "draft");
  const groupError = members.find((l) => l.error)?.error ?? null;
  const groupListingId = members.find((l) => l.status === "active")?.listingId ?? null;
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
        {converted === "1" ? (
          <Alert tone="success">
            Einzelangebote beendet und als Variantengruppe neu eingestellt.
          </Alert>
        ) : null}
        {converted === "0" ? (
          <Alert tone="danger">
            Die Einzelangebote sind beendet, die Variantengruppe ist noch nicht bei eBay. Grund
            siehe unten – danach „Bei eBay einstellen“ tippen.
          </Alert>
        ) : null}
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
            {grouped && legacy ? (
              <Card className="space-y-3">
                <p className="text-sm">
                  Diese Varianten laufen bei eBay noch als Einzelangebote. Als Gruppe stehen sie in
                  einem Angebot mit Auswahl ({product.options.map((o) => o.name).join(", ")}).
                </p>
                <ConvertForm productId={product.id} />
              </Card>
            ) : null}
            {grouped && !legacy ? (
              <Card className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-medium">Ein Angebot mit Auswahl</h2>
                    <p className="text-sm text-muted">
                      {product.options.map((o) => o.name).join(", ")} wählt der Käufer bei eBay.
                    </p>
                  </div>
                  {members.length > 0 ? (
                    <Badge tone={STATUS[groupStatus].tone}>{STATUS[groupStatus].label}</Badge>
                  ) : (
                    <Badge>Nicht eingestellt</Badge>
                  )}
                </div>
                {groupError ? <Alert tone="danger">{groupError}</Alert> : null}
                {groupStatus === "active" && groupListingId ? (
                  <p className="text-sm">
                    <a
                      href={`${ebayHost}/itm/${groupListingId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-brand underline"
                    >
                      Angebot bei eBay ansehen
                    </a>
                  </p>
                ) : null}
                <GroupForm
                  productId={product.id}
                  categories={[
                    ...(first && !categories.some((c) => c.id === first.categoryId)
                      ? [{ id: first.categoryId, path: first.categoryName || first.categoryId }]
                      : []),
                    ...categories.map((c) => ({ id: c.id, path: c.path })),
                  ]}
                  categoryId={first?.categoryId ?? ""}
                  aspects={first ? formatAspects(first.aspects) : ""}
                  active={groupStatus === "active"}
                  variants={product.variants.map((v) => {
                    const listing = listings.find((l) => l.variantId === v.id);
                    return {
                      id: v.id,
                      label: variantLabel(v.optionValues, product.options) || v.sku,
                      sku: v.sku,
                      checked: members.length === 0 || Boolean(listing?.details.groupKey),
                      price: listing?.price ? formatPriceInput(listing.price) : "",
                      shopPrice: formatPrice(v.priceGross),
                      onHand: listing ? listing.onHand : null,
                    };
                  })}
                />
              </Card>
            ) : null}
            {(grouped && !legacy ? [] : product.variants).map((v) => {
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
