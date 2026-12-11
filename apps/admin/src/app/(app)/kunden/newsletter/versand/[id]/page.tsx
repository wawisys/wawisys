import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CAMPAIGN_STATUS,
  getNewsletterCampaign,
  NEWSLETTER_LIMITS,
  newsletterCounts,
  schema,
  withTenant,
  type CampaignStatus,
} from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { renderNewsletterMail } from "@/lib/newsletter-render";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { cancelCampaignAction, deleteCampaignAction } from "../actions";
import { CAMPAIGN_TONE } from "../labels";
import { CampaignForm } from "./campaign-form";
import { StartForm } from "./start-form";

export const metadata: Metadata = { title: "Newsletter" };

/** Ein Newsletter: Entwurf bearbeiten, testen, senden – oder Verlauf des Versands */
export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("newsletter:send");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(db, tenant.tenantId, async (tx) => ({
    campaign: await getNewsletterCampaign(tx, id),
    counts: await newsletterCounts(tx),
    shop: (await tx.select().from(schema.shops).limit(1))[0]!,
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
  }));
  const { campaign, counts, shop, company } = data;
  if (!campaign) notFound();
  const status = campaign.status as CampaignStatus;
  const preview = renderNewsletterMail({
    shop: { name: shop.name, url: shopUrl(shop.slug) },
    company,
    campaign,
    unsubscribeUrl: null,
  });
  const { stats } = campaign;
  const total = stats.sent + stats.failed + stats.skipped + stats.queued;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link
          href="/kunden/newsletter/versand"
          className="inline-flex min-h-11 items-center underline"
        >
          ← Alle Newsletter
        </Link>
      </p>
      <PageHeader title={campaign.subject || "Neuer Newsletter"}>
        <Badge tone={CAMPAIGN_TONE[status]}>{CAMPAIGN_STATUS[status]}</Badge>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          {status === "draft" ? (
            <>
              <Card>
                <CampaignForm campaign={campaign} limits={NEWSLETTER_LIMITS} />
              </Card>
              <Card className="space-y-3">
                <h2 className="font-semibold">Senden</h2>
                <p className="text-sm text-muted">
                  Geht an alle, die in diesem Moment angemeldet sind. Der Versand läuft im
                  Hintergrund und kann bei vielen Adressen eine Weile dauern. Erst speichern, dann
                  senden – gesendet wird der gespeicherte Stand.
                </p>
                <StartForm id={campaign.id} recipients={counts.subscribed} />
              </Card>
              <form action={deleteCampaignAction}>
                <input type="hidden" name="id" value={campaign.id} />
                <ConfirmButton variant="ghost" question="Diesen Entwurf löschen?">
                  Entwurf löschen
                </ConfirmButton>
              </form>
            </>
          ) : (
            <Card className="space-y-3">
              {status === "sending" ? <AutoRefresh intervalMs={5000} /> : null}
              <h2 className="font-semibold">Versand</h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted">Empfänger</dt>
                <dd className="tabular-nums">{total}</dd>
                <dt className="text-muted">Gesendet</dt>
                <dd className="tabular-nums">{stats.sent}</dd>
                <dt className="text-muted">Offen</dt>
                <dd className="tabular-nums">{stats.queued}</dd>
                <dt className="text-muted">Fehlgeschlagen</dt>
                <dd className="tabular-nums">{stats.failed}</dd>
                <dt className="text-muted">Übersprungen</dt>
                <dd className="tabular-nums">{stats.skipped}</dd>
              </dl>
              {total > 0 ? (
                <progress
                  className="h-2 w-full"
                  max={total}
                  value={total - stats.queued}
                  aria-label="Fortschritt des Versands"
                />
              ) : null}
              <p className="text-xs text-muted">
                Übersprungen: inzwischen abgemeldet oder gestoppt. Öffnungen und Klicks zählen wir
                nicht.
              </p>
              {status === "sending" ? (
                <form action={cancelCampaignAction}>
                  <input type="hidden" name="id" value={campaign.id} />
                  <ConfirmButton
                    variant="secondary"
                    question="Versand stoppen? Wer die Mail noch nicht hat, bekommt sie nicht mehr."
                  >
                    Versand stoppen
                  </ConfirmButton>
                </form>
              ) : null}
            </Card>
          )}
        </div>
        <section aria-labelledby="vorschau" className="space-y-2">
          <h2 id="vorschau" className="font-semibold">
            Vorschau
          </h2>
          <p className="text-sm text-muted">
            So sieht die Mail aus (gespeicherter Stand). Bilder zeigt erst die Testmail.
          </p>
          <iframe
            title="Vorschau des Newsletters"
            srcDoc={preview.html}
            sandbox=""
            className="h-[640px] w-full rounded-card border border-border bg-surface"
          />
        </section>
      </div>
    </>
  );
}
