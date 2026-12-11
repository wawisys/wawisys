import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import {
  CAMPAIGN_STATUS,
  listNewsletterCampaigns,
  newsletterCounts,
  withTenant,
  type CampaignStatus,
} from "@wawisys/db";
import { Badge, Button, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { createCampaignAction } from "./actions";
import { CAMPAIGN_TONE } from "./labels";

export const metadata: Metadata = { title: "Newsletter versenden" };

const date = (d: Date | null) =>
  d
    ? d.toLocaleString("de-DE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Berlin",
      })
    : "";

/** Newsletter-Aussendungen (W4, Schritt 2) */
export default async function CampaignsPage() {
  const { tenant } = await requirePermission("newsletter:send");
  const [campaigns, counts] = await withTenant(db, tenant.tenantId, async (tx) => [
    await listNewsletterCampaigns(tx),
    await newsletterCounts(tx),
  ]);
  return (
    <>
      <SectionTabs section="kunden" current="newsletter" />
      <PageHeader title="Newsletter versenden">
        <form action={createCampaignAction}>
          <Button type="submit">
            <Plus aria-hidden className="size-4" />
            Neuer Newsletter
          </Button>
        </form>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        {counts.subscribed === 1
          ? "Eine Adresse ist angemeldet."
          : `${counts.subscribed} Adressen sind angemeldet.`}{" "}
        <Link href="/kunden/newsletter" className="inline-flex min-h-11 items-center underline">
          Abonnenten ansehen
        </Link>
      </p>
      {campaigns.length === 0 ? (
        <Card className="space-y-2 text-center">
          <p className="font-medium">Noch kein Newsletter</p>
          <p className="text-sm text-muted">
            Schreib einen Newsletter, schick dir eine Testmail und versende ihn dann an alle
            Angemeldeten.
          </p>
        </Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-border">
            {campaigns.map((c) => {
              const s = c.status as CampaignStatus;
              const total = c.stats.sent + c.stats.failed + c.stats.skipped + c.stats.queued;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/kunden/newsletter/versand/${c.id}`}
                        className="inline-flex min-h-11 items-center font-medium hover:underline"
                      >
                        {c.subject || "Ohne Betreff"}
                      </Link>
                      <Badge tone={CAMPAIGN_TONE[s]}>{CAMPAIGN_STATUS[s]}</Badge>
                    </div>
                    <p className="text-sm text-muted">
                      {c.startedAt
                        ? `Gestartet ${date(c.startedAt)} · ${c.stats.sent} von ${total} gesendet`
                        : `Angelegt ${date(c.createdAt)}`}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
