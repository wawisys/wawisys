import type { Metadata } from "next";
import Link from "next/link";
import {
  asc,
  describeDiscountCode,
  eq,
  getReviewSettings,
  listDiscountCodes,
  schema,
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
  const { settings, codes, shop, products } = await withTenant(db, tenant.tenantId, async (tx) => ({
    settings: await getReviewSettings(tx),
    codes: (await listDiscountCodes(tx)).filter((c) => c.active),
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    products: await tx
      .select({ slug: schema.products.slug, title: schema.products.title })
      .from(schema.products)
      .where(eq(schema.products.active, true))
      .orderBy(asc(schema.products.title))
      .limit(500),
  }));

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
      </div>
    </>
  );
}
