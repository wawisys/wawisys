import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import {
  getAutomation,
  getRun,
  mhdWeeklyConfig,
  offerMailRecipients,
  runResult,
  weekOfferEnd,
  withTenant,
} from "@wawisys/db";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { runHref } from "../../links";
import { recipients, RunCard } from "../../run-card";
import { AutomatTabs } from "../../tabs";

/* KI Automat – ein Lauf (Sprint M16): Vorschlag, Termin, Freigabe, Prüfung und Ergebnis */

export const metadata: Metadata = { title: "Lauf – KI Automat" };

export default async function AutomatRunPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("automations:approve");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const run = await getRun(tx, id.data);
    if (!run) return null;
    const automation = await getAutomation(tx, context.tenant.tenantId);
    return {
      run,
      config: mhdWeeklyConfig(automation.config),
      recipients: await offerMailRecipients(tx),
      result: run.result ?? (run.status === "live" ? await runResult(tx, run.id) : null),
    };
  });
  if (!data) notFound();
  const { run, config } = data;
  if (run.kind === "sale") redirect(runHref(run));
  const liveDay = run.liveAt
    ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(run.liveAt)
    : null;
  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="uebersicht" />
      <div className="space-y-4">
        <RunCard
          run={run}
          result={data.result}
          recipients={recipients(data.recipients, config.autoMail)}
          weekEnd={liveDay ? weekOfferEnd(liveDay, config) : null}
        />
      </div>
    </>
  );
}
