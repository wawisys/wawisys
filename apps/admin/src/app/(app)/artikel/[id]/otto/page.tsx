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
  type OttoBrand,
  type OttoCategory,
  type OttoCategoryName,
} from "@wawisys/db";
import { Alert, Badge, Button, Card, Field, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { ottoBrandSearch, ottoCategoryFor, ottoCategorySearch, ottoMessage } from "@/lib/otto";
import { requirePermission } from "@/lib/session";
import { OttoForm, ToggleForm } from "./otto-forms";

export const metadata: Metadata = { title: "Bei OTTO verkaufen" };

const STATUS = {
  draft: { label: "Entwurf", tone: "neutral" },
  active: { label: "Online bei OTTO", tone: "brand" },
  ended: { label: "Abgeschaltet", tone: "neutral" },
  error: { label: "Fehler", tone: "danger" },
} as const;

const text = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async function ProductOttoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const query = await searchParams;
  const { product, connection, listings } = await withTenant(db, tenant.tenantId, async (tx) => {
    const product = await getProduct(tx, id.data);
    return {
      product,
      connection: await getMarketplaceConnection(tx, "otto"),
      listings: product ? await listListings(tx, "otto", { productId: product.id }) : [],
    };
  });
  if (!product) notFound();
  const page = `/artikel/${product.id}/otto`;

  // Gewählt (Adresse) vor gespeichert: Kategorie und Marke gelten für alle Varianten
  const saved = listings[0];
  const category = text(query.k) || saved?.categoryId || "";
  const brandId = text(query.b, 60) || saved?.details.brandId || "";
  const brandName =
    text(query.bn) || (brandId === saved?.details.brandId ? (saved?.details.brandName ?? "") : "");
  const categoryQuery = text(query.kategorie, 60);
  const brandQuery = text(query.marke, 60);

  let error: string | null = null;
  let categoryHits: OttoCategoryName[] = [];
  let brandHits: OttoBrand[] = [];
  let details: OttoCategory | null = null;
  if (connection) {
    try {
      if (categoryQuery) categoryHits = await ottoCategorySearch(tenant.tenantId, categoryQuery);
      if (brandQuery) brandHits = await ottoBrandSearch(tenant.tenantId, brandQuery);
      if (category) details = await ottoCategoryFor(tenant.tenantId, category);
    } catch (e) {
      error = ottoMessage(e);
    }
  }
  const link = (patch: Record<string, string>) => {
    const next = new URLSearchParams({
      ...(category ? { k: category } : {}),
      ...(brandId ? { b: brandId, bn: brandName } : {}),
      ...patch,
    });
    return `${page}?${next}`;
  };
  // Optionen der Varianten (z. B. Farbe) gehen je Variante mit – kein eigenes Feld
  const optionNames = new Set(product.options.map((o) => o.name.toLowerCase()));
  const attributes = (details?.attributes ?? []).filter(
    (a) => !optionNames.has(a.name.toLowerCase()),
  );
  const published = listings.some((l) => l.offerId);

  return (
    <>
      <PageHeader title={`${product.title} bei OTTO`} />
      <div className="space-y-6">
        {!connection ? (
          <Alert tone="info">
            Verbinde zuerst dein OTTO-Konto unter{" "}
            <Link href="/einstellungen/marktplaetze" className="font-medium text-brand underline">
              Einstellungen → Marktplätze
            </Link>
            .
          </Alert>
        ) : (
          <>
            {error ? <Alert tone="danger">OTTO nicht erreichbar: {error}</Alert> : null}
            {!connection.settings.shippingProfileId ? (
              <Alert tone="info">
                Wähle unter{" "}
                <Link
                  href="/einstellungen/marktplaetze"
                  className="font-medium text-brand underline"
                >
                  Einstellungen → Marktplätze
                </Link>{" "}
                zuerst das OTTO-Versandprofil.
              </Alert>
            ) : null}
            <p className="text-sm text-muted">
              OTTO baut die Produktseite aus deinen Daten: Titel, Beschreibung und Bilder kommen aus
              dem Artikel, Kategorie, Marke und Merkmale wählst du hier. Jede Variante braucht eine
              EAN. Bestand und Preis gleicht wawisys danach alle fünf Minuten ab.
            </p>

            <Card className="space-y-4">
              <h2 className="font-medium">Kategorie und Marke</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <form method="get" action={page} className="flex gap-2">
                    {brandId ? (
                      <>
                        <input type="hidden" name="b" value={brandId} />
                        <input type="hidden" name="bn" value={brandName} />
                      </>
                    ) : null}
                    {category ? <input type="hidden" name="k" value={category} /> : null}
                    <Field label="OTTO-Kategorie suchen" htmlFor="kategorie">
                      <Input
                        id="kategorie"
                        name="kategorie"
                        defaultValue={categoryQuery}
                        placeholder="z. B. Kaffee"
                      />
                    </Field>
                    <Button type="submit" variant="secondary" className="self-end">
                      Suchen
                    </Button>
                  </form>
                  <p className="text-sm">
                    Gewählt: <b>{category || "noch keine"}</b>
                    {details ? ` (${details.group})` : ""}
                  </p>
                  {categoryQuery && categoryHits.length === 0 && !error ? (
                    <p className="text-sm text-muted">Keine Kategorie gefunden.</p>
                  ) : null}
                  {categoryHits.length > 0 ? (
                    <ul className="divide-y divide-border rounded-control border border-border text-sm">
                      {categoryHits.map((c) => (
                        <li key={c.category}>
                          <Link
                            href={link({ k: c.category })}
                            className="flex min-h-11 items-center justify-between gap-2 px-3"
                          >
                            <span>{c.category}</span>
                            <span className="text-xs text-muted">{c.group}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <form method="get" action={page} className="flex gap-2">
                    {category ? <input type="hidden" name="k" value={category} /> : null}
                    <Field label="Marke suchen" htmlFor="marke">
                      <Input
                        id="marke"
                        name="marke"
                        defaultValue={brandQuery}
                        placeholder="Name der Marke"
                      />
                    </Field>
                    <Button type="submit" variant="secondary" className="self-end">
                      Suchen
                    </Button>
                  </form>
                  <p className="text-sm">
                    Gewählt: <b>{brandName || (brandId ? brandId : "noch keine")}</b>
                  </p>
                  {brandQuery && brandHits.length === 0 && !error ? (
                    <p className="text-sm text-muted">
                      Keine Marke gefunden. Neue Marken meldest du in OTTO Partner Connect an.
                    </p>
                  ) : null}
                  {brandHits.length > 0 ? (
                    <ul className="divide-y divide-border rounded-control border border-border text-sm">
                      {brandHits.map((b) => (
                        <li key={b.id}>
                          <Link
                            href={link({ b: b.id, bn: b.name })}
                            className="flex min-h-11 items-center px-3"
                          >
                            {b.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </Card>

            {category && brandId && details ? (
              <Card className="space-y-4">
                <h2 className="font-medium">Merkmale und Preis</h2>
                {details.food ? (
                  <p className="text-sm text-muted">
                    Lebensmittel: OTTO nennt deine Firma als Lebensmittelunternehmer.
                  </p>
                ) : null}
                <OttoForm
                  // Neu aufbauen, wenn eine andere Kategorie gewählt ist
                  key={`${category}|${brandId}`}
                  productId={product.id}
                  category={category}
                  brandId={brandId}
                  brandName={brandName}
                  attributes={attributes}
                  values={saved?.categoryId === category ? saved.aspects : {}}
                  maker={saved?.details.safety ?? null}
                  variants={product.variants.map((v) => {
                    const listing = listings.find((l) => l.variantId === v.id);
                    return {
                      id: v.id,
                      label: variantLabel(v.optionValues, product.options) || product.title,
                      price: listing?.price ? formatPriceInput(listing.price) : "",
                      shopPrice: formatPrice(v.priceGross),
                    };
                  })}
                  published={published}
                />
              </Card>
            ) : category && !details && !error ? (
              <Alert tone="danger">OTTO kennt die Kategorie „{category}“ nicht.</Alert>
            ) : null}

            {listings.length > 0 ? (
              <div className="space-y-3">
                <h2 className="font-medium">Varianten bei OTTO</h2>
                {product.variants.map((v) => {
                  const listing = listings.find((l) => l.variantId === v.id);
                  if (!listing) return null;
                  const status = listing.details.taskId
                    ? { label: "Wird von OTTO geprüft", tone: "info" as const }
                    : STATUS[listing.status];
                  return (
                    <Card key={v.id} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {variantLabel(v.optionValues, product.options) || product.title}
                          </p>
                          <p className="font-mono text-xs text-muted">
                            {v.sku}
                            {v.ean ? ` · EAN ${v.ean}` : " · ohne EAN"}
                          </p>
                        </div>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </div>
                      {listing.error ? <Alert tone="danger">{listing.error}</Alert> : null}
                      {listing.status === "active" ? (
                        <p className="text-sm">
                          {listing.pushedQuantity === null
                            ? "Bestand folgt beim nächsten Abgleich."
                            : `Übertragen: ${listing.pushedQuantity} Stück zu ${formatPrice(listing.pushedPrice ?? v.priceGross)}`}
                        </p>
                      ) : null}
                      {listing.offerId &&
                      (listing.status === "active" || listing.status === "ended") ? (
                        <ToggleForm
                          productId={product.id}
                          variantId={v.id}
                          active={listing.status === "active"}
                        />
                      ) : null}
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
