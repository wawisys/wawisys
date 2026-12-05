import type { Metadata } from "next";
import Link from "next/link";
import { buildFeed, FEED_COLUMNS } from "@wawisys/apps/chatgpt-ads";
import { parseConsentConfig } from "@wawisys/consent";
import {
  activeConsentSettings,
  CHATGPT_ADS_APP_ID,
  chatgptAdsShop,
  ensureChatgptAdsSettings,
  listConversions,
  listFeedProducts,
  listInstalledApps,
  withTenant,
  type ConversionLogEntry,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Badge, Button, buttonClass, Card, type BadgeTone } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { newFeedUrlAction, resendConversionAction } from "./actions";
import { SettingsForm } from "./settings-form";
import { TestEventButton } from "./test-event";

export const metadata: Metadata = { title: "ChatGPT Ads" };

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(d);

const STATES: Record<string, { label: string; tone: BadgeTone }> = {
  waiting: { label: "wartet auf Status", tone: "neutral" },
  queued: { label: "geplant", tone: "info" },
  sent: { label: "gesendet", tone: "brand" },
  failed: { label: "Fehler", tone: "danger" },
  skipped: { label: "übersprungen", tone: "warning" },
};
const TRIGGERS: Record<string, string> = { new: "neu", paid: "bezahlt", shipped: "versendet" };

/** Spalten der Vorschau (wie im Plugin: Bild, ID, Titel, Preis, Verfügbarkeit, Metadaten) */
const PREVIEW: (typeof FEED_COLUMNS)[number][] = [
  "item_id",
  "title",
  "price",
  "availability",
  "gtin",
  "ads_metadata",
];

function LogRow({ entry }: { entry: ConversionLogEntry }) {
  const state = STATES[entry.status] ?? { label: entry.status, tone: "neutral" as const };
  return (
    <li className="space-y-1 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/bestellungen/${entry.orderId}`} className="font-medium underline">
          Bestellung {entry.number}
        </Link>
        <span className="tabular-nums text-muted">{formatPrice(entry.total)}</span>
        <Badge tone={state.tone}>{state.label}</Badge>
        {entry.validateOnly ? <Badge>Testmodus</Badge> : null}
        {entry.consent ? null : <Badge>ohne Einwilligung</Badge>}
      </div>
      <p className="text-xs text-muted">
        {when(entry.createdAt)}
        {entry.trigger ? ` · Auslöser: ${TRIGGERS[entry.trigger] ?? entry.trigger}` : ""}
        {entry.attempts > 0 ? ` · ${entry.attempts} Versuch(e)` : ""}
        {entry.httpStatus ? ` · HTTP ${entry.httpStatus}` : ""}
        {entry.oppref ? " · mit Klick-Referenz" : ""}
      </p>
      {entry.response ? (
        <code className="block font-mono text-xs break-all text-muted">{entry.response}</code>
      ) : null}
      {entry.status === "failed" || entry.status === "skipped" ? (
        <form action={resendConversionAction}>
          <input type="hidden" name="orderId" value={entry.orderId} />
          <Button type="submit" variant="secondary" className="min-h-9">
            Erneut senden
          </Button>
        </form>
      ) : null}
    </li>
  );
}

/** App „ChatGPT Ads“: Produktfeed und Conversions (settings:write) */
export default async function ChatgptAdsPage() {
  const { tenant } = await requirePermission("settings:write");
  const data = await withTenant(db, tenant.tenantId, async (tx) => ({
    settings: await ensureChatgptAdsSettings(tx, tenant.tenantId),
    installed: (await listInstalledApps(tx)).some((a) => a.appId === CHATGPT_ADS_APP_ID),
    consent: await activeConsentSettings(tx),
    shop: await chatgptAdsShop(tx),
    products: await listFeedProducts(tx),
    log: await listConversions(tx, { limit: 25 }),
  }));
  const { settings, shop } = data;

  const origin = shop?.primaryDomain
    ? `https://${shop.primaryDomain}`
    : shopUrl(shop?.slug ?? "shop");
  const mediaOrigin = shop?.primaryDomain ? origin : new URL(origin).origin;
  const feedUrl = `${origin}/chatgpt-feed/${settings.feedToken}.csv`;
  const feed = buildFeed(data.products, {
    shopOrigin: origin,
    mediaOrigin,
    brand: settings.feedBrand || shop?.name || "",
    sellerName: shop?.name ?? "",
  });
  const variants = data.products.reduce((n, p) => n + p.variants.length, 0);

  // Cookie-Leiste: installiert, eingeschaltet, Kategorie vorhanden?
  const consent = data.consent ? parseConsentConfig(data.consent) : null;
  const category = consent?.categories.find((c) => c.key === settings.consentCategory);
  const bannerNote = !consent ? (
    <>
      ⚠ Keine Cookie-Leiste aktiv – ohne sie lädt der Pixel nicht, und mit Consent-Pflicht wird
      nichts gesendet.{" "}
      <Link href="/apps/cookie-banner" className="font-medium underline">
        App „Cookie-Banner“ installieren
      </Link>
    </>
  ) : !consent.enabled ? (
    "⚠ Die Cookie-Leiste ist ausgeschaltet – der Pixel lädt nicht."
  ) : !category ? (
    `⚠ Die Kategorie „${settings.consentCategory}“ gibt es in der Cookie-Leiste nicht.`
  ) : (
    <>
      ✓ Cookie-Leiste „Cookie-Banner“ erkannt – die Einwilligung wird aus der Kategorie „
      {category.title}“ gelesen. Trage OpenAI dort als Dienst ein (
      <Link href="/einstellungen/cookie-banner" className="underline">
        Cookie-Banner
      </Link>
      ).
    </>
  );

  return (
    <>
      <PageHeader title="ChatGPT Ads" />
      <div className="space-y-6">
        {!data.installed ? (
          <Alert tone="info">
            Die App ist nicht installiert – Feed und Tracking sind aus.{" "}
            <Link href="/apps/chatgpt-ads" className="font-medium underline">
              Unter Apps installieren
            </Link>
          </Alert>
        ) : null}
        {shop?.status !== "live" ? (
          <Alert tone="info">
            Der Shop ist noch nicht eröffnet: Die Feed-Adresse antwortet erst danach, und
            Testbestellungen werden nicht gemessen.
          </Alert>
        ) : null}

        <Card className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Feed-URL</h2>
            <p className="text-sm text-muted">
              Im OpenAI-Produktschema für <strong>ChatGPT Ads → Tools → Feeds → Hosted URL</strong>.
              Wird bei jedem Abruf aus den aktuellen Artikeln erzeugt (5 Minuten
              zwischengespeichert) – kein Export nötig.
            </p>
          </div>
          <input
            readOnly
            value={feedUrl}
            aria-label="Feed-URL"
            className="block min-h-11 w-full rounded-control border border-border bg-bg px-3 font-mono text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <a href={feedUrl} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
              CSV öffnen
            </a>
            <form action={newFeedUrlAction}>
              <ConfirmButton
                variant="secondary"
                question="Neue Feed-Adresse erzeugen? Die alte funktioniert dann nicht mehr – trage die neue in ChatGPT Ads ein."
              >
                Neue URL erzeugen
              </ConfirmButton>
            </form>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">Zeilen im Feed</dt>
            <dd className="font-semibold tabular-nums">{feed.rows.length}</dd>
            <dt className="text-muted">Gefundene Artikel</dt>
            <dd className="tabular-nums">
              {feed.products} aktiv, {variants} Varianten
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

        {feed.rows.length > 0 ? (
          <Card className="space-y-3 p-0 sm:p-0">
            <h2 className="px-4 pt-4 text-lg font-semibold">Vorschau (erste 15 Zeilen)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Bild</th>
                    {PREVIEW.map((c) => (
                      <th key={c} className="px-4 py-2 font-mono text-xs font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {feed.rows.slice(0, 15).map((row) => (
                    <tr key={row.item_id}>
                      <td className="px-4 py-2">
                        {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem Shop-Speicher */}
                        <img
                          src={row.image_url}
                          alt=""
                          width={40}
                          height={40}
                          className="size-10 rounded-control object-cover"
                        />
                      </td>
                      {PREVIEW.map((c) => (
                        <td key={c} className="px-4 py-2 align-top whitespace-nowrap">
                          {row[c]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : null}

        <SettingsForm
          bannerNote={bannerNote}
          initial={{
            feedEnabled: settings.feedEnabled,
            feedBrand: settings.feedBrand,
            conversionsEnabled: settings.conversionsEnabled,
            pixelId: settings.pixelId,
            pixelOrder: settings.pixelOrder,
            serverEnabled: settings.serverEnabled,
            hasApiKey: Boolean(settings.apiKeyEncrypted),
            sendOn: settings.sendOn,
            validateOnly: settings.validateOnly,
            consentRequired: settings.consentRequired,
            consentCategory: settings.consentCategory,
          }}
        />

        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Prüfen</h2>
          <p className="text-sm text-muted">
            Das Test-Event wird immer mit{" "}
            <span className="rounded border border-border bg-bg px-1 font-mono text-xs">
              validate_only
            </span>{" "}
            gesendet und zählt nicht als Conversion.
          </p>
          <TestEventButton />
        </Card>

        <Card className="space-y-2 p-0 sm:p-0">
          <div className="px-4 pt-4">
            <h2 className="text-lg font-semibold">Protokoll</h2>
            <p className="text-sm text-muted">
              Die letzten 25 Bestellungen aus dem Checkout – geplante Übertragungen stehen als
              „wartet auf Status“ oder „geplant“.
            </p>
          </div>
          {data.log.length > 0 ? (
            <ul className="divide-y divide-border">
              {data.log.map((entry) => (
                <LogRow key={entry.orderId} entry={entry} />
              ))}
            </ul>
          ) : (
            <p className="px-4 pb-4 text-sm text-muted">
              Noch keine Bestellung erfasst. Erfasst wird, sobald Tracking, Server-Events, Pixel-ID
              und API-Schlüssel eingerichtet sind.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
