import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { listAutomationLog, listRuns, withTenant } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { RunBadge } from "../run-badge";
import { AutomatTabs } from "../tabs";

/* KI Automat (Sprint 3) – Protokoll: jeder Lauf und jede Änderung, wer und wann */

export const metadata: Metadata = { title: "Protokoll – KI Automat" };

const time = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

export default async function ProtocolPage({
  searchParams,
}: {
  searchParams: Promise<{ lauf?: string }>;
}) {
  const context = await requirePermission("automations:approve");
  const runId = z.uuid().safeParse((await searchParams).lauf);
  const { runs, entries } = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    runs: await listRuns(tx, 20),
    entries: await listAutomationLog(tx, {
      limit: 200,
      runId: runId.success ? runId.data : undefined,
    }),
  }));
  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="protokoll" />
      <div className="space-y-4">
        <Card className="space-y-2">
          <h2 className="font-semibold">Läufe</h2>
          {runs.length === 0 ? (
            <p className="text-sm text-muted">Noch kein Lauf.</p>
          ) : (
            <ul className="divide-y divide-border">
              {runs.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/automat/protokoll?lauf=${r.id}`}
                    className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
                  >
                    <span className="font-mono">{r.periodKey}</span>
                    <span className="min-w-0 flex-1">
                      {r.decision?.productTitle ?? "kein Angebot"}
                    </span>
                    <RunBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{runId.success ? "Protokoll des Laufs" : "Protokoll"}</h2>
            {runId.success ? (
              <Link href="/automat/protokoll" className="min-h-11 content-center text-sm underline">
                Alles zeigen
              </Link>
            ) : null}
          </div>
          {entries.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Einträge.</p>
          ) : (
            <ol className="divide-y divide-border">
              {entries.map((e) => (
                <li key={e.id} className="py-2 text-sm">
                  <p>{e.message}</p>
                  <p className="text-xs text-muted">
                    {time(e.createdAt)} · {e.userName ?? "Automat"}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
