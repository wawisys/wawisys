import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  activeSales,
  availableStock,
  formatBestBefore,
  boxCandidates,
  boxMonth,
  describeMonth,
  listBoxPlan,
  describeDiscount,
  describeSchedule,
  formatPriceInput,
  getProduct,
  getSubscriptionSettings,
  formatDeliveryDate,
  listCategories,
  listProductFiles,
  listProductImages,
  listProductVideos,
  MAX_IMAGES_PER_PRODUCT,
  MAX_VIDEOS_PER_PRODUCT,
  MAX_SET_COMPONENTS,
  plansForProduct,
  setCandidates,
  setComponentsByVariant,
  setsContaining,
  schema,
  stockForVariants,
  listWarehouses,
  warehouseStockFor,
  getMarketplaceConnection,
  listListings,
  restockWaiting,
  wishlistCounts,
  withTenant,
  listCustomerGroups,
  listFixedTiers,
  listPriceTiers,
  type SetComponentView,
} from "@wawisys/db";
import { discounted, netPrice } from "@wawisys/db/groups";
import { formatContent, formatPrice, variantContent, variantLabel } from "@wawisys/db/catalog";
import { Alert, Button, buttonClass, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { PreviewButton } from "@/components/preview-button";
import { previewLinkFor } from "@/lib/content-preview";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { deleteProductAction, toggleProductActiveAction } from "../actions";
import { ProductForm } from "../product-form";
import { BoxForm } from "./box-form";
import { SetForm } from "./set-form";
import { CheckoutLink } from "./checkout-link";
import { DeliveryForm } from "./delivery-form";
import { RemnantForm } from "./remnant-form";
import { removeFixedTierAction, removePriceTierAction } from "./price-tier-actions";
import { PriceTierForm } from "./price-tier-form";
import { ProductFaqForm } from "./faq-form";
import { FilesSection } from "./files-section";
import { ImageManager } from "./image-manager";
import Link from "next/link";
import { StockButton } from "@/components/stock-sheet";
import { stocksFor } from "@/lib/warehouses";

export const metadata: Metadata = { title: "Artikel bearbeiten" };

/** Set (J) geht mit Versand und nicht als Abo-Box; seit J3 auch mit Varianten */
function canBecomeSet(product: { box: unknown; delivery: string }) {
  return !product.box && product.delivery === "ship";
}

/** Sets, in denen der Artikel steckt (für den Hinweis nach gescheitertem Löschen) */
async function setsWith(tenantId: string, product: { variants: { id: string }[] }) {
  return withTenant(db, tenantId, (tx) =>
    setsContaining(
      tx,
      product.variants.map((v) => v.id),
    ),
  );
}

/** Vorschlag für die Box-Planung: der kommende Monat */
function nextBoxMonth() {
  return boxMonth(new Date(Date.now() + 31 * 24 * 60 * 60 * 1000));
}

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ neu?: string; gespeichert?: string; loeschen?: string }>;
}) {
  const context = await requirePermission("products:read");
  const { tenant } = context;
  const mayWrite = allowed(context, "products:write");
  // Befristeter Rabatt (Sprint M19) legt man im KI Automat an
  const maySale = allowed(context, "automations:write");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const product = await getProduct(tx, id.data);
    const images = product ? await listProductImages(tx, product.id) : [];
    const videos = product ? await listProductVideos(tx, product.id) : [];
    const variantIds = product?.variants.map((v) => v.id) ?? [];
    const stock = await stockForVariants(tx, variantIds);
    const perWarehouse = await warehouseStockFor(tx, variantIds);
    const warehouses = await listWarehouses(tx, tenant.tenantId);
    const [row] = await tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants);
    // Abschnitt „Abo“ nur, wenn der Händler Abos anbietet
    const subscriptions = (await getSubscriptionSettings(tx)).enabled;
    return {
      plans: product && subscriptions ? await plansForProduct(tx, product.id) : null,
      product,
      images,
      videos,
      stock,
      perWarehouse,
      warehouses,
      categories: await listCategories(tx),
      // Downloads (S8 Schritt 3)
      files: product ? await listProductFiles(tx, product.id) : [],
      // Abo-Box (S7): Kandidaten und Monatsplan nur bei kuratierten Boxen
      boxPlan: product?.box?.kind === "curated" ? await listBoxPlan(tx, product.id) : [],
      // Set (J): Inhalt je Variante (J3) mit Bestand, lieferbare Menge und wählbare Artikel
      setItems:
        product?.isSet || product?.assembled
          ? await setComponentsByVariant(tx, variantIds)
          : new Map<string, SetComponentView[]>(),
      setStock: product?.isSet ? await availableStock(tx, variantIds) : null,
      setCandidates:
        product && mayWrite && (product.isSet || canBecomeSet(product))
          ? await setCandidates(tx, product.id)
          : [],
      candidates: product?.box?.kind === "curated" ? await boxCandidates(tx) : [],
      smallBusiness: row?.taxMode === "small_business",
      // eBay (Phase N): nur mit Verbindung
      ebayListings:
        product && (await getMarketplaceConnection(tx, "ebay"))
          ? await listListings(tx, "ebay", { productId: product.id })
          : null,
      amazonListings:
        product && (await getMarketplaceConnection(tx, "amazon"))
          ? await listListings(tx, "amazon", { productId: product.id })
          : null,
      ottoListings:
        product && (await getMarketplaceConnection(tx, "otto"))
          ? await listListings(tx, "otto", { productId: product.id })
          : null,
      shopSlug: (await tx.select({ slug: schema.shops.slug }).from(schema.shops))[0]?.slug ?? null,
      preview: product ? ((await previewLinkFor(tx))?.(`/produkt/${product.slug}`) ?? null) : null,
      // Merkliste (C13): wie oft im Shop gemerkt, nur die Anzahl
      saved: product ? ((await wishlistCounts(tx, [product.id])).get(product.id) ?? 0) : 0,
      // Mail „Wieder da“ (C15): wie viele je Variante warten, nur die Anzahl
      waiting: product
        ? await restockWaiting(
            tx,
            product.variants.map((v) => v.id),
          )
        : new Map<string, number>(),
      // Staffelpreise (C14)
      tiers: product ? await listPriceTiers(tx, product.id) : [],
      // Feste Staffelpreise je Variante (C16)
      fixedTiers: product ? await listFixedTiers(tx, product.id) : [],
      groups: product && mayWrite ? await listCustomerGroups(tx) : [],
      sale: product ? ((await activeSales(tx, [product.id])).get(product.id) ?? null) : null,
    };
  });
  const {
    product,
    images,
    videos,
    stock,
    perWarehouse,
    warehouses,
    categories,
    smallBusiness,
    plans,
    boxPlan,
    candidates,
    setItems,
    setStock,
    setCandidates: setOptions,
    files,
    shopSlug,
    preview,
    saved,
    waiting,
    tiers,
    fixedTiers,
    groups,
  } = data;
  const mayEditPlans = allowed(context, "subscriptions:write");
  if (!product) notFound();
  const flags = await searchParams;
  const notice =
    flags.neu === "1" ? "Artikel angelegt." : flags.gespeichert === "1" ? "Gespeichert." : null;
  // Löschen scheiterte: der Artikel steckt in einem Set (J)
  const inSets = flags.loeschen === "set" ? await setsWith(tenant.tenantId, product) : [];

  return (
    <>
      <PageHeader title={product.title}>
        {preview ? (
          <PreviewButton href={preview} label={product.active ? "Im Shop ansehen" : "Vorschau"} />
        ) : null}
      </PageHeader>
      {notice ? (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      ) : null}
      {inSets.length > 0 ? (
        <Alert tone="danger" className="mb-4">
          Löschen geht nicht: Der Artikel steckt in {inSets.length === 1 ? "dem Set" : "den Sets"}{" "}
          {inSets.map((t) => `„${t}“`).join(", ")}. Erst dort herausnehmen – oder deaktivieren.
        </Alert>
      ) : null}
      {saved > 0 ? (
        <p className="mb-4 text-sm text-muted">
          Im Shop {saved === 1 ? "einmal" : `${saved}-mal`} auf die Merkliste gesetzt.
        </p>
      ) : null}
      {product && waiting.size > 0 ? (
        <div className="mb-4 text-sm text-muted" data-wieder-da="">
          <p>Warten auf die Mail „Wieder da“:</p>
          <ul className="list-inside list-disc">
            {product.variants
              .filter((v) => waiting.has(v.id))
              .map((v) => (
                <li key={v.id}>
                  {variantLabel(v.optionValues, product.options) || product.title}:{" "}
                  {waiting.get(v.id)}
                </li>
              ))}
          </ul>
        </div>
      ) : null}
      {mayWrite ? null : (
        <Alert className="mb-4">Nur ansehen – Artikel bearbeiten darf deine Rolle nicht.</Alert>
      )}
      {/* Ohne Schreibrecht ist alles gesperrt; die Aktionen prüfen das Recht ohnehin selbst */}
      <fieldset disabled={!mayWrite} className="min-w-0">
        <ProductForm
          // Nach dem Speichern neu aufbauen, damit neue Varianten ihre IDs bekommen
          key={product.updatedAt.toISOString()}
          smallBusiness={smallBusiness}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          initial={{
            id: product.id,
            title: product.title,
            slug: product.slug,
            description: product.description,
            brand: product.brand,
            partNumbers: product.partNumbers.join("\n"),
            fitsModels: product.fitsModels.join("\n"),
            searchKeywords: product.searchKeywords,
            categoryId: product.categoryId ?? "",
            active: product.active,
            options: product.options,
            variants: product.variants.map((v) => ({
              id: v.id,
              optionValues: v.optionValues,
              sku: v.sku,
              ean: v.ean ?? "",
              price: formatPriceInput(v.priceGross),
              taxRate: v.taxRate,
              weight: v.weight === null ? "" : String(v.weight),
              content: (() => {
                const content = variantContent(v.contentAmount, v.contentUnit);
                return content ? formatContent(content) : "";
              })(),
            })),
          }}
        />

        <div className="mt-6">
          <ImageManager
            productId={product.id}
            maxImages={MAX_IMAGES_PER_PRODUCT}
            maxVideos={MAX_VIDEOS_PER_PRODUCT}
            images={images.map((i) => ({
              id: i.id,
              basePath: i.basePath,
              widths: i.widths,
              alt: i.alt,
              variantId: i.variantId,
              position: i.position,
            }))}
            videos={videos.map((v) => ({
              id: v.id,
              kind: v.kind,
              externalId: v.externalId,
              path: v.path,
              title: v.title,
              position: v.position,
            }))}
            variants={product.variants.map((v) => ({
              id: v.id,
              label: variantLabel(v.optionValues, product.options) || v.sku,
            }))}
          />
        </div>

        <div className="mt-6">
          <ProductFaqForm productId={product.id} initial={product.seoFaq} />
        </div>
      </fieldset>

      {!product.box && (mayWrite || tiers.length + fixedTiers.length > 0) ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Staffelpreise</h2>
          <p className="text-sm text-muted">
            Mengenrabatt beim Einmalkauf, z. B. ab 10 Stück 5 % oder ab 10 Stück 8,50 € für eine
            Variante. Alle Varianten des Artikels zählen zusammen. Hat eine Kundengruppe eigene
            Stufen, gelten für sie nur diese. Es gilt immer der beste Preis – Staffel, Gruppenpreis
            und Mitgliederrabatt addieren sich nicht.
          </p>
          {tiers.length > 0 ? (
            <ul className="divide-y divide-border text-sm">
              {tiers.map((t) => (
                <li key={t.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
                  <span>
                    <span className="font-medium">
                      {t.groupName ? `Gruppe „${t.groupName}“` : "Alle Kunden"}
                    </span>
                    {" · "}ab {t.minQuantity} Stück {t.percent} %
                    {product.variants[0] ? (
                      <span className="text-muted">
                        {" "}
                        (z. B. {formatPrice(
                          discounted(product.variants[0].priceGross, t.percent),
                        )}{" "}
                        statt {formatPrice(product.variants[0].priceGross)})
                      </span>
                    ) : null}
                  </span>
                  {mayWrite ? (
                    <form action={removePriceTierAction}>
                      <input type="hidden" name="productId" value={product.id} />
                      <input type="hidden" name="id" value={t.id} />
                      <Button
                        type="submit"
                        variant="secondary"
                        aria-label={`Stufe ab ${t.minQuantity} Stück entfernen`}
                      >
                        Entfernen
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {fixedTiers.length > 0 ? (
            <ul className="divide-y divide-border text-sm" data-feste-staffeln="">
              {fixedTiers.map((t) => {
                const v = product.variants.find((x) => x.id === t.variantId)!;
                const label = variantLabel(v.optionValues, product.options);
                const shown = t.showNet ? netPrice(t.priceGross, v.taxRate) : t.priceGross;
                return (
                  <li key={t.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
                    <span>
                      <span className="font-medium">
                        {t.groupName ? `Gruppe „${t.groupName}“` : "Alle Kunden"}
                      </span>
                      {label ? ` · ${label}` : ""}
                      {" · "}ab {t.minQuantity} Stück {formatPrice(shown)}
                      {t.showNet ? " netto" : ""} je Stück
                      {t.priceGross >= v.priceGross ? (
                        <span className="text-danger">
                          {" "}
                          – wirkt nicht, der normale Preis ist {formatPrice(v.priceGross)}
                        </span>
                      ) : null}
                    </span>
                    {mayWrite ? (
                      <form action={removeFixedTierAction}>
                        <input type="hidden" name="productId" value={product.id} />
                        <input type="hidden" name="id" value={t.id} />
                        <Button
                          type="submit"
                          variant="secondary"
                          aria-label={`Festen Preis ab ${t.minQuantity} Stück entfernen${label ? ` (${label})` : ""}`}
                        >
                          Entfernen
                        </Button>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {mayWrite ? (
            <PriceTierForm
              productId={product.id}
              groups={groups.map((g) => ({ id: g.id, name: g.name, showNet: g.showNet }))}
              variants={product.variants.map((v) => ({
                id: v.id,
                label: variantLabel(v.optionValues, product.options) || v.sku,
              }))}
            />
          ) : null}
        </Card>
      ) : null}

      {mayWrite ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Lieferung und Zugang</h2>
          <DeliveryForm
            productId={product.id}
            delivery={product.delivery}
            membersOnly={product.membersOnly}
            categoryMembersOnly={
              categories.find((c) => c.id === product.categoryId)?.membersOnly ?? false
            }
          />
        </Card>
      ) : null}

      {maySale || data.sale ? (
        <Card className="mt-6 space-y-3" data-befristeter-rabatt="">
          <h2 className="font-medium">Befristeter Rabatt</h2>
          {data.sale ? (
            <p className="text-sm">
              Läuft: −{data.sale.percent} % bis {formatBestBefore(data.sale.endsOn)}, danach wieder
              der normale Preis.{" "}
              <Link href="/kunden/rabattcodes/aktionen" className="underline">
                Unter „Rabattaktionen“ ansehen
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted">
              Für eine Zeit günstiger – mit Start, Ende, Banner und Angebotsmail. Danach gilt von
              selbst wieder der normale Preis.
            </p>
          )}
          {maySale && !data.sale && product.active ? (
            <Link
              href={`/kunden/rabattcodes/aktionen/neu?artikel=${product.id}#rabatt`}
              className={buttonClass("primary")}
            >
              Befristeten Rabatt anlegen
            </Link>
          ) : null}
        </Card>
      ) : null}

      {mayWrite && !product.isSet ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">KI Automat</h2>
          <RemnantForm
            productId={product.id}
            remnant={product.remnant}
            excluded={product.remnantExcluded}
            percent={product.remnantPercent}
            reducedAt={
              product.remnantReducedAt
                ? product.remnantReducedAt.toLocaleDateString("de-DE", {
                    timeZone: "Europe/Berlin",
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  })
                : null
            }
          />
        </Card>
      ) : null}

      {product.delivery === "none" || files.length > 0 ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Downloads</h2>
          <FilesSection
            productId={product.id}
            mayWrite={mayWrite}
            files={files.map((f) => ({
              id: f.id,
              name: f.name,
              fileName: f.fileName,
              size: f.size,
              releasedAt: f.releasedAt ? formatDeliveryDate(f.releasedAt) : null,
            }))}
          />
        </Card>
      ) : null}

      {product.assembled ? (
        <Card className="mt-6 space-y-3" data-vorproduziert="">
          <h2 className="font-medium">Fertigung</h2>
          <p className="text-sm text-muted">
            Vorproduziert: eigener Bestand, im Shop zählt nur Gefertigtes. Gefertigt und zerlegt
            wird im Lagerjournal der Variante.
          </p>
          <ul className="divide-y divide-border">
            {product.variants.map((v) => {
              const label =
                product.variants.length > 1 ? variantLabel(v.optionValues, product.options) : null;
              return (
                <li key={v.id}>
                  <Link
                    href={`/lager/${v.id}`}
                    className="flex min-h-11 items-center gap-3 py-2 text-brand hover:underline"
                  >
                    {label ? `${label} fertigen` : "Fertigen"}
                    <span className="font-mono text-xs text-muted">{v.sku}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {product.isSet ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Set-Inhalt</h2>
          {product.variants.map((v) => {
            const items = setItems.get(v.id) ?? [];
            const available = setStock?.get(v.id) ?? 0;
            const label =
              product.variants.length > 1 ? variantLabel(v.optionValues, product.options) : null;
            return (
              <section key={v.id} className="space-y-1" aria-label={label ?? "Set-Inhalt"}>
                <div className="flex items-baseline justify-between gap-3">
                  {label ? (
                    <h3 className="text-sm font-medium">
                      {label} <span className="font-mono text-xs text-muted">{v.sku}</span>
                    </h3>
                  ) : (
                    <span />
                  )}
                  <span className="text-sm text-muted">
                    lieferbar:{" "}
                    <span
                      className={`font-mono text-lg font-semibold ${available === 0 ? "text-danger" : "text-text"}`}
                    >
                      {available}
                    </span>
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="text-sm text-danger">
                    {label ? `${label}: noch kein Inhalt` : "Noch kein Inhalt"} – ohne Inhalt ist{" "}
                    {label ? "die Variante" : "das Set"} nicht bestellbar.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {items.map((item) => (
                      <li key={item.variantId} className="flex items-center gap-3 py-2">
                        <Link
                          href={`/artikel/${item.productId}`}
                          className="min-w-0 flex-1 hover:underline"
                        >
                          <span className="block truncate text-sm">
                            {item.quantity} × {item.title}
                          </span>
                          <span className="block truncate font-mono text-xs text-muted">
                            {item.sku}
                          </span>
                        </Link>
                        <span
                          className={`font-mono text-sm ${item.stock < item.quantity ? "text-danger" : "text-muted"}`}
                        >
                          {item.stock} auf Lager
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          <p className="text-sm text-muted">
            Ein Set hat keinen eigenen Bestand. Es ist so oft lieferbar, wie alle Inhalte reichen;
            beim Verkauf gehen die Inhalte vom Lager.
          </p>
        </Card>
      ) : product.delivery === "none" ? null : (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Bestand</h2>
          <ul className="divide-y divide-border">
            {product.variants.map((v) => {
              const label = variantLabel(v.optionValues, product.options);
              const onHand = stock.get(v.id) ?? 0;
              const low = v.minStock !== null && onHand <= v.minStock;
              return (
                <li key={v.id} className="flex items-center gap-3 py-2">
                  <Link href={`/lager/${v.id}`} className="min-w-0 flex-1 hover:underline">
                    <span className="block truncate text-sm">{label || "Bestand"}</span>
                    <span className="block truncate font-mono text-xs text-muted">{v.sku}</span>
                  </Link>
                  <span
                    className={`font-mono text-lg font-semibold ${onHand === 0 ? "text-danger" : low ? "text-warning" : ""}`}
                  >
                    {onHand}
                  </span>
                  <StockButton
                    className="min-h-9"
                    target={{
                      variantId: v.id,
                      title: product.title,
                      label,
                      sku: v.sku,
                      onHand,
                      stocks: stocksFor(warehouses, perWarehouse.get(v.id)),
                    }}
                  />
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted">
            Klick auf eine Variante zeigt das Journal und den Mindestbestand.
          </p>
        </Card>
      )}

      {data.ebayListings && mayWrite && !product.box && product.delivery !== "none" ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">eBay</h2>
          <p className="text-sm text-muted">
            {data.ebayListings.filter((l) => l.status === "active").length > 0
              ? `${data.ebayListings.filter((l) => l.status === "active").length} von ${product.variants.length} ${product.variants.length === 1 ? "Variante" : "Varianten"} bei eBay aktiv.`
              : "Noch nicht bei eBay eingestellt."}
            {data.ebayListings.some((l) => l.status === "error")
              ? " Ein Angebot hat einen Fehler."
              : ""}
          </p>
          <Link href={`/artikel/${product.id}/ebay`} className={buttonClass("primary")}>
            Bei eBay verkaufen
          </Link>
        </Card>
      ) : null}

      {data.amazonListings && mayWrite && !product.box && product.delivery !== "none" ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Amazon</h2>
          <p className="text-sm text-muted">
            {data.amazonListings.filter((l) => l.status === "active").length > 0
              ? `${data.amazonListings.filter((l) => l.status === "active").length} von ${product.variants.length} ${product.variants.length === 1 ? "Variante" : "Varianten"} bei Amazon eingestellt.`
              : "Noch nicht bei Amazon eingestellt."}
            {data.amazonListings.some((l) => l.status === "error")
              ? " Ein Angebot hat einen Fehler."
              : ""}
          </p>
          <Link href={`/artikel/${product.id}/amazon`} className={buttonClass("primary")}>
            Bei Amazon verkaufen
          </Link>
        </Card>
      ) : null}

      {data.ottoListings && mayWrite && !product.box && product.delivery !== "none" ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">OTTO</h2>
          <p className="text-sm text-muted">
            {data.ottoListings.filter((l) => l.status === "active").length > 0
              ? `${data.ottoListings.filter((l) => l.status === "active").length} von ${product.variants.length} ${product.variants.length === 1 ? "Variante" : "Varianten"} bei OTTO online.`
              : "Noch nicht bei OTTO eingestellt."}
            {data.ottoListings.some((l) => l.status === "error")
              ? " Ein Angebot hat einen Fehler."
              : ""}
          </p>
          <Link href={`/artikel/${product.id}/otto`} className={buttonClass("primary")}>
            Bei OTTO verkaufen
          </Link>
        </Card>
      ) : null}

      {shopSlug && product.active && !product.box ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Direktlink zur Kasse</h2>
          <CheckoutLink
            shop={shopUrl(shopSlug)}
            variants={product.variants.map((v) => ({
              id: v.id,
              sku: v.sku,
              label: variantLabel(v.optionValues, product.options),
            }))}
            plans={(plans ?? []).map(({ plan, variantIds }) => ({
              id: plan.id,
              name: plan.name,
              variantIds,
            }))}
            subscriptionOnly={product.subscriptionOnly}
          />
        </Card>
      ) : null}

      {plans ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Abo</h2>
          {plans.length === 0 ? (
            <p className="text-sm text-muted">
              Kein Abo-Plan gilt für diesen Artikel – im Shop ist er nur einmalig kaufbar.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {plans.map(({ plan, variantIds }) => {
                  const text = (
                    <>
                      <span className="block truncate text-sm font-medium">{plan.name}</span>
                      <span className="block text-xs text-muted">
                        {describeSchedule(plan)} · {describeDiscount(plan.discount)}
                        {variantIds === null
                          ? ""
                          : ` · ${variantIds.length} von ${product.variants.length} Varianten`}
                      </span>
                    </>
                  );
                  return (
                    <li key={plan.id}>
                      {mayEditPlans ? (
                        <Link
                          href={`/einstellungen/abos/${plan.id}`}
                          className="flex min-h-11 flex-col justify-center py-2 hover:underline"
                        >
                          {text}
                        </Link>
                      ) : (
                        <div className="py-2">{text}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-sm text-muted">
                {product.subscriptionOnly || product.box
                  ? "Nur im Abo – einzeln ist der Artikel nicht kaufbar."
                  : "Im Shop wählbar: einmalig oder im Abo."}
              </p>
            </>
          )}
          {mayEditPlans ? (
            <p className="text-sm text-muted">
              Zuordnen und „Nur im Abo“ unter{" "}
              <Link href="/einstellungen/abos" className="font-medium text-brand hover:underline">
                Einstellungen → Abos
              </Link>{" "}
              im jeweiligen Plan.
            </p>
          ) : null}
        </Card>
      ) : null}

      {mayWrite && (product.isSet || product.assembled || canBecomeSet(product)) ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Set (Stückliste)</h2>
          <SetForm
            productId={product.id}
            isSet={product.isSet || product.assembled}
            assembled={product.assembled}
            variants={product.variants.map((v) => ({
              id: v.id,
              label:
                product.variants.length > 1
                  ? `${variantLabel(v.optionValues, product.options)} · ${v.sku}`
                  : null,
              items: (setItems.get(v.id) ?? []).map((i) => ({
                variantId: i.variantId,
                quantity: i.quantity,
              })),
            }))}
            candidates={setOptions.map((c) => ({
              variantId: c.variantId,
              title: c.title,
              sku: c.sku,
            }))}
            maxRows={MAX_SET_COMPONENTS}
          />
        </Card>
      ) : null}

      {plans && mayWrite && product.delivery === "ship" && !product.isSet ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Abo-Box</h2>
          <BoxForm
            productId={product.id}
            kind={product.box?.kind ?? "none"}
            categoryId={product.box?.kind === "pick" ? product.box.categoryId : ""}
            count={product.box?.kind === "pick" ? product.box.count : 3}
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            candidates={candidates.map((c) => ({ variantId: c.variantId, title: c.title }))}
            months={boxPlan.map((m) => ({ ...m, label: describeMonth(m.month) }))}
            nextMonth={nextBoxMonth()}
          />
        </Card>
      ) : null}

      <Card className="mt-8 space-y-3">
        <h2 className="font-medium">Verwalten</h2>
        <div className="flex flex-wrap gap-2">
          <form action={toggleProductActiveAction}>
            <input type="hidden" name="id" value={product.id} />
            <input type="hidden" name="active" value={String(!product.active)} />
            <Button type="submit" variant={product.active ? "secondary" : "primary"}>
              {product.active ? "Deaktivieren" : "Aktivieren"}
            </Button>
          </form>
          <form action={deleteProductAction}>
            <input type="hidden" name="id" value={product.id} />
            <ConfirmButton
              variant="danger"
              question={`„${product.title}“ mit allen Varianten endgültig löschen?`}
            >
              Artikel löschen
            </ConfirmButton>
          </form>
        </div>
        <p className="text-sm text-muted">
          Löschen entfernt den Artikel mit allen Varianten endgültig. Später, mit Bestellungen,
          bleibt nur noch Deaktivieren.
        </p>
      </Card>
    </>
  );
}
