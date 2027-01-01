import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  bannerColors,
  campaignForRun,
  getAutomation,
  getRun,
  listMediaAssets,
  mhdWeeklyConfig,
  offerMailRecipients,
  runResult,
  schema,
  withTenant,
} from "@wawisys/db";
import { Alert } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { campaignKey } from "@/lib/automat/banner-image";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { bannerMedia, CampaignBlock } from "../../../../automat/campaign-block";
import { recipients, RunCard } from "../../../../automat/run-card";
import { DiscountTabs } from "../../tabs";

/* Eine Rabattaktion: Stand, Termin, Beenden und Banner auf einer Seite */

export const metadata: Metadata = { title: "Rabattaktion" };

const OPEN = ["prepared", "awaiting_approval", "approved", "live"];

export default async function PromotionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ neu?: string }>;
}) {
  const context = await requirePermission("automations:approve");
  const write = allowed(context, "automations:write");
  const { tenantId } = context.tenant;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const created = (await searchParams).neu === "1";
  const data = await withTenant(db, tenantId, async (tx) => {
    const run = await getRun(tx, id.data);
    if (run?.kind !== "sale") return null;
    const open = OPEN.includes(run.status);
    return {
      run,
      config: mhdWeeklyConfig((await getAutomation(tx, tenantId)).config),
      recipients: await offerMailRecipients(tx),
      result: run.result ?? (run.status === "live" ? await runResult(tx, run.id) : null),
      // Banner nur, solange es noch gebraucht wird
      campaign: open ? await campaignForRun(tx, run.id) : null,
      colors: await bannerColors(tx),
      shop: (await tx.select({ slug: schema.shops.slug }).from(schema.shops))[0] ?? null,
      assets: open && write ? await listMediaAssets(tx) : [],
    };
  });
  if (!data) notFound();
  const { run, campaign } = data;
  return (
    <>
      <PageHeader title="Rabattaktion" />
      <DiscountTabs context={context} current="aktionen" />
      <div className="space-y-4">
        {created && campaign ? (
          <Alert tone="success">
            Angelegt und freigegeben. Wenn du magst, lade unten ein fertiges Banner hoch – sonst
            zeigt die Startseite das Banner aus der Vorlage.
          </Alert>
        ) : null}
        <RunCard
          run={run}
          result={data.result}
          recipients={recipients(data.recipients, data.config.autoMail)}
          weekEnd={null}
        />
        {campaign ? (
          <CampaignBlock
            campaign={campaign}
            fresh={campaignKey(campaign, data.colors) === campaign.renderKey}
            shopSlug={data.shop?.slug ?? null}
            write={write}
            media={bannerMedia(data.assets, tenantId)}
          />
        ) : null}
      </div>
    </>
  );
}
