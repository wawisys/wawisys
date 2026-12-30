import type { Metadata } from "next";
import Link from "next/link";
import { buildGoogleFeed, GOOGLE_SHOPPING_APP_ID } from "@wawisys/apps/google-shopping";
import {
  chatgptAdsShop,
  getReviewSettings,
  isAppInstalled,
  listFeedProducts,
  withTenant,
} from "@wawisys/db";
import { Alert, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";

export const metadata: Metadata = { title: "Google Shopping" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** App „Google Shopping“: Feed-Adresse, Prüfung und Vorschau (settings:write) */
export default async function GoogleShoppingPage() {
  const { tenant } = await requirePermission("settings:write");
  const data = await withTenant(db, tenant.tenantId, async (tx) => ({
    installed: await isAppInstalled(tx, GOOGLE_SHOPPING_APP_ID),
    shop: await chatgptAdsShop(tx),
    products: await listFeedProducts(tx),
    reviews: (await getReviewSettings(tx)).enabled,
  }));
  const { shop } = data;
  const origin = shop?.primaryDomain
    ? `https://${shop.primaryDomain}`
    : shopUrl(shop?.slug ?? "shop");
  const mediaOrigin = shop?.primaryDomain ? origin : new URL(origin).origin;
  const feedUrl = `${origin}/google-shopping.xml`;
  const feed = buildGoogleFeed(data.products, {
    shopOrigin: origin,
    mediaOrigin,
    shopName: shop?.name ?? "",
  });
  const withoutGtin = feed.items.filter((i) => i.identifier_exists === "no").length;

  return (
    <>
      <PageHeader title="Google Shopping" />
      <div className="space-y-6">
        {!data.installed ? (
          <Alert tone="info">
            Die App ist nicht installiert – der Feed ist aus.{" "}
            <Link href="/apps/google-shopping" className="font-medium underline">
              Unter Apps installieren
            </Link>
          </Alert>
        ) : null}
        {shop?.status !== "live" ? (
          <Alert tone="info">
            Der Shop ist noch nicht eröffnet: Die Feed-Adresse antwortet erst danach.
          </Alert>
        ) : null}

        <Card className="space-y-4" data-google-feed>
          <div>
            <h2 className="text-lg font-semibold">Feed-URL</h2>
            <p className="text-sm text-muted">
              In{" "}
              <strong>
                Google Merchant Center → Produkte → Datenquellen → Produktquelle hinzufügen → Datei
                hinzufügen → URL
              </strong>{" "}
              als geplanten Abruf eintragen (täglich). Dieselbe Adresse nehmen Meta (Commerce
              Manager → Katalog → Datenquellen), Pinterest und Microsoft Merchant Center. Der Feed
              entsteht bei jedem Abruf aus den aktuellen Artikeln.
            </p>
          </div>
          <input
            readOnly
            value={feedUrl}
            aria-label="Feed-URL"
            className="block min-h-11 w-full rounded-control border border-border bg-bg px-3 font-mono text-sm"
          />
          <a href={feedUrl} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
            XML öffnen
          </a>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">Einträge im Feed</dt>
            <dd className="font-semibold tabular-nums">{feed.items.length}</dd>
            <dt className="text-muted">Gefundene Artikel</dt>
            <dd className="tabular-nums">{feed.products} aktiv</dd>
            <dt className="text-muted">Ohne Marke</dt>
            <dd className={feed.withoutBrand > 0 ? "text-warning-text" : "tabular-nums"}>
              {feed.withoutBrand}
              {feed.withoutBrand > 0
                ? " – Marke im Artikel eintragen, Google meldet sonst einen Hinweis"
                : ""}
            </dd>
            <dt className="text-muted">Ohne EAN (GTIN)</dt>
            <dd className="tabular-nums">
              {withoutGtin}
              {withoutGtin > 0
                ? " – als „ohne Kennzeichnung“ gemeldet; Markenware mit EAN wird besser angezeigt"
                : ""}
            </dd>
            <dt className="text-muted">Bewusst ausgeschlossen</dt>
            <dd className="tabular-nums">
              {feed.excluded.length}
              {feed.excluded.length > 0
                ? ` (${feed.excluded.map((e) => `${e.title}: ${e.reason}`).join("; ")})`
                : ""}
            </dd>
            <dt className="text-muted">Übersprungen (Fehler)</dt>
            <dd className={feed.skipped.length > 0 ? "text-danger" : "tabular-nums"}>
              {feed.skipped.length}
              {feed.skipped.length > 0
                ? ` (${feed.skipped.map((e) => `${e.title}: ${e.reason}`).join("; ")})`
                : ""}
            </dd>
          </dl>
        </Card>

        <Card className="space-y-2">
          <h2 className="text-lg font-semibold">Versand und Bewertungen</h2>
          <p className="text-sm text-muted">
            Versandkosten stehen nicht im Feed: Trage sie einmal im Merchant Center unter{" "}
            <strong>Einstellungen → Versand und Rückgabe</strong> ein – dieselben Preise, Länder und
            die Grenze für kostenlosen Versand wie unter{" "}
            <Link href="/einstellungen/versand" className="underline">
              Einstellungen → Versand
            </Link>
            . Das Versandgewicht steht im Feed, wenn es an der Variante eingetragen ist.
          </p>
          {data.reviews ? (
            <p className="text-sm text-muted">
              Sterne in Google Shopping: zusätzlich den Bewertungsfeed{" "}
              <code className="font-mono text-xs break-all">{origin}/google-bewertungen.xml</code>{" "}
              im Merchant Center unter Produktbewertungen eintragen.
            </p>
          ) : null}
        </Card>

        {feed.items.length > 0 ? (
          <Card className="space-y-3 p-0 sm:p-0">
            <h2 className="px-4 pt-4 text-lg font-semibold">Vorschau (erste 15 Einträge)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Bild</th>
                    {["id", "title", "price", "availability", "brand", "gtin"].map((c) => (
                      <th key={c} className="px-4 py-2 font-mono text-xs font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {feed.items.slice(0, 15).map((item) => (
                    <tr key={one(item.id)}>
                      <td className="px-4 py-2">
                        {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem Shop-Speicher */}
                        <img
                          src={one(item.image_link)}
                          alt=""
                          width={40}
                          height={40}
                          className="size-10 rounded-control object-cover"
                        />
                      </td>
                      {["id", "title", "price", "availability", "brand", "gtin"].map((c) => (
                        <td key={c} className="px-4 py-2 align-top whitespace-nowrap">
                          {one(item[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : null}
      </div>
    </>
  );
}
