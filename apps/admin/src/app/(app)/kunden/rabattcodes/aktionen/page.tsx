import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import {
  automatOverview,
  formatRunResult,
  getAutomation,
  runResult,
  withTenant,
  type OverviewRun,
} from "@wawisys/db";
import { Alert, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { PROMOTIONS } from "../../../automat/links";
import { RunTile } from "../../../automat/run-tile";
import { DiscountTabs } from "../tabs";

/* Rabattaktionen (Len, 01.01.): befristete Rabatte auf einen oder mehrere Artikel */

export const metadata: Metadata = { title: "Rabattaktionen" };

export default async function PromotionsPage() {
  const context = await requirePermission("automations:approve");
  const write = allowed(context, "automations:write");
  const { paused, overview, results } = await withTenant(
    db,
    context.tenant.tenantId,
    async (tx) => {
      const overview = await automatOverview(tx, { kind: "sale", recentLimit: 20 });
      const results = new Map<string, string>();
      for (const { run } of overview.live)
        results.set(run.id, `Bisher: ${formatRunResult(await runResult(tx, run.id))}`);
      const automation = await getAutomation(tx, context.tenant.tenantId);
      return { paused: Boolean(automation.pausedAt), overview, results };
    },
  );
  const detail = ({ run }: OverviewRun) =>
    results.get(run.id) ?? (run.result ? formatRunResult(run.result) : (run.error ?? null));
  const columns = [
    { title: "Jetzt live", items: overview.live, empty: "Gerade läuft keine Rabattaktion." },
    { title: "Geplant", items: overview.planned, empty: "Keine Rabattaktion geplant." },
    { title: "Zuletzt", items: overview.recent, empty: "Noch keine Rabattaktion beendet." },
  ];
  return (
    <>
      <PageHeader title="Rabattaktionen">
        {write ? (
          <Link href={`${PROMOTIONS}/neu`} className={buttonClass("primary")}>
            <Plus aria-hidden className="size-4" />
            Neue Rabattaktion
          </Link>
        ) : null}
      </PageHeader>
      <DiscountTabs context={context} current="aktionen" />
      <div className="space-y-4">
        {paused ? <PausedAlert /> : null}
        <p className="text-sm text-muted">
          Artikel für eine Zeit günstiger, ohne Code: ein einzelner Artikel, eine Auswahl, eine
          Kategorie oder eine Marke – mit Banner und Angebotsmail. Danach gelten von selbst wieder
          die normalen Preise.
        </p>
        <div className="grid gap-4 lg:grid-cols-3">
          {columns.map(({ title, items, empty }) => (
            <Card key={title} className="space-y-3">
              <h2 className="font-semibold">{title}</h2>
              {items.length === 0 ? <p className="text-sm text-muted">{empty}</p> : null}
              {items.map((item) => (
                <RunTile key={item.run.id} item={item} detail={detail(item)} />
              ))}
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}

function PausedAlert() {
  return (
    <Alert tone="danger">
      Der KI Automat ist angehalten – so lange startet keine Rabattaktion. Fortsetzen geht in der{" "}
      <Link href="/automat" className="underline">
        Übersicht des KI Automat
      </Link>
      .
    </Alert>
  );
}
