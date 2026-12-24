import type { Metadata } from "next";
import Link from "next/link";
import {
  asc,
  chatgptAdsShop,
  describeDiscountCode,
  GOOGLE_MIN_REVIEWS,
  eq,
  getReviewSettings,
  listDiscountCodes,
  schema,
  shopReviewSummary,
  withTenant,
} from "@wawisys/db";
import { buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { InsertLink, ReviewSettingsForm } from "../../bewertungen/review-controls";

export const metadata: Metadata = { title: "Bewertungen – Einstellungen" };

/**
 * Einstellungen der Bewertungen (Len, 02.11.): An/Aus, wer bewerten darf, Prüfung, Bitte per Mail,
 * Dankeschön-Code und Hinweise; dazu eigene Fragen, Mail-Texte und der Beileger-Link. Bearbeitet
 * werden die Bewertungen selbst unter „Bewertungen“ im Menü.
 */
export default async function ReviewSettingsPage() {
  const { tenant } = await requirePermission("reviews:write");
  const { settings, codes, shop, products, summary, domain } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      settings: await getReviewSettings(tx),
      summary: await shopReviewSummary(tx),
      domain: (await chatgptAdsShop(tx))?.primaryDomain ?? null,
      codes: (await listDiscountCodes(tx)).filter((c) => c.active),
      shop: (await tx.select().from(schema.shops).limit(1))[0],
      products: await tx
        .select({ slug: schema.products.slug, title: schema.products.title })
        .from(schema.products)
        .where(eq(schema.products.active, true))
        .orderBy(asc(schema.products.title))
        .limit(500),
    }),
  );
  // Feed für Google Merchant Center (R5): immer auf der Hauptadresse des Shops
  const origin = domain ? `https://${domain}` : shop ? shopUrl(shop.slug) : null;
  const feedUrl = origin ? `${origin}/google-bewertungen.xml` : null;

  return (
    <>
      <PageHeader title="Bewertungen">
        <Link href="/bewertungen/fragen" className={buttonClass("secondary")}>
          Eigene Fragen
        </Link>
        <Link href="/bewertungen/mails" className={buttonClass("secondary")}>
          Mails anpassen
        </Link>
      </PageHeader>
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Freigeben, antworten und löschen kannst du unter{" "}
          <Link href="/bewertungen" className="font-medium text-text underline underline-offset-2">
            Bewertungen
          </Link>
          .
        </p>
        <Card className="space-y-3">
          <ReviewSettingsForm
            settings={settings}
            codes={codes.map((c) => ({ id: c.id, code: c.code, label: describeDiscountCode(c) }))}
          />
        </Card>
        {settings.enabled && shop ? (
          <Card className="space-y-3">
            <h2 className="font-medium">Link für Beileger im Paket</h2>
            <p className="text-sm text-muted">
              Öffnet die Produktseite mit dem Bewertungsformular – als Link oder QR-Code zum
              Drucken.
            </p>
            <InsertLink shopUrl={shopUrl(shop.slug)} products={products} />
          </Card>
        ) : null}
        {settings.enabled && feedUrl ? (
          <Card className="space-y-3">
            <h2 className="font-medium">Sterne in Google Shopping</h2>
            <p className="text-sm text-muted">
              Alle veröffentlichten Bewertungen als Feed für Google (Produktbewertungen, Schema
              2.5). In Google Merchant Center unter Produktbewertungen als Datenquelle mit geplantem
              Abruf (täglich) eintragen. Google zeigt Sterne erst ab {GOOGLE_MIN_REVIEWS}{" "}
              Bewertungen – du hast gerade {summary.count}. Bewertungen mit Dankeschön-Rabatt sind
              im Feed gekennzeichnet, wie Google es verlangt.
            </p>
            <input
              readOnly
              value={feedUrl}
              aria-label="Feed-Adresse für Google"
              className="block min-h-11 w-full rounded-control border border-border bg-bg px-3 font-mono text-sm"
            />
            {shop?.status === "live" ? (
              <a
                href={feedUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonClass("secondary")}
              >
                Feed öffnen
              </a>
            ) : (
              <p className="text-sm text-muted">
                Die Adresse antwortet, sobald der Shop eröffnet ist.
              </p>
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}
