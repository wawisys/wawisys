import type { Metadata } from "next";
import Link from "next/link";
import {
  excludedRemnants,
  getAutomation,
  mhdWeeklyConfig,
  remnantCandidates,
  withTenant,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { Badge, Button, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { AutomatTabs } from "../tabs";
import { excludeRemnantAction } from "./actions";

/*
 * Sprint M15 – Mögliche Restposten: was der Wochenlauf als Restposten nehmen würde, in dieser
 * Reihenfolge (Haken am Artikel zuerst, dann Ladenhüter nach gebundenem Warenwert), mit Grund.
 * „Nie als Restposten“ nimmt einen Artikel heraus.
 */

export const metadata: Metadata = { title: "Restposten – KI Automat" };

const SHOWN = 50;

export default async function RemnantsPage() {
  const context = await requirePermission("automations:approve");
  const canExclude = allowed(context, "products:write");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const config = mhdWeeklyConfig((await getAutomation(tx, context.tenant.tenantId)).config);
    return {
      config,
      list: await remnantCandidates(tx, new Date(), {
        auto: config.remnantAuto
          ? {
              days: config.remnantDays,
              months: config.remnantMonths,
              percent: config.remnantPercent,
            }
          : null,
      }),
      excluded: await excludedRemnants(tx),
    };
  });
  const { config, list, excluded } = data;
  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="restposten" />
      <div className="space-y-4">
        <Card className="space-y-2">
          <h2 className="font-semibold">Mögliche Restposten</h2>
          <p className="text-sm text-muted">
            Jede Woche nimmt der KI Automat neben dem MHD-Angebot den obersten Artikel dieser Liste
            als Restposten: Er senkt den Preis dauerhaft und bewirbt ihn eine Woche mit Banner und
            Mail. Zuerst kommen Artikel mit dem Haken „Restbestand für KI Automat“,{" "}
            {config.remnantAuto
              ? `danach Ladenhüter – ${config.remnantDays} Tage ohne Verkauf oder Bestand für mehr als ${config.remnantMonths} Monate –, die mit dem meisten gebundenen Geld zuerst.`
              : "Ladenhüter selbst finden ist in den Einstellungen aus."}{" "}
            Es zählen nur aktive Artikel mit Bild und Bestand.
          </p>
        </Card>

        {list.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">Gerade kommt kein Artikel als Restposten infrage.</p>
          </Card>
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-border" data-restposten-liste="">
              {list.slice(0, SHOWN).map((c, i) => (
                <li
                  key={c.productId}
                  className="flex flex-wrap items-center gap-3 p-4"
                  data-restposten={c.productTitle}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      {i === 0 ? <Badge tone="brand">Als Nächstes</Badge> : null}
                      <Link
                        href={`/artikel/${c.productId}`}
                        className="font-medium hover:underline"
                      >
                        {c.productTitle}
                      </Link>
                    </p>
                    <p className="text-sm">{c.reason}</p>
                    <p className="text-sm text-muted">
                      {c.stock} Stück · gebunden {formatPrice(c.rank)} · Preis{" "}
                      {formatPrice(c.newPrice)} statt {formatPrice(c.reference)} (−{c.percent} %)
                    </p>
                  </div>
                  {canExclude && c.source === "auto" ? (
                    <form action={excludeRemnantAction}>
                      <input type="hidden" name="productId" value={c.productId} />
                      <input type="hidden" name="excluded" value="ja" />
                      <Button type="submit" variant="secondary">
                        Nie als Restposten
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
            {list.length > SHOWN ? (
              <p className="border-t border-border p-4 text-sm text-muted">
                Und {list.length - SHOWN} weitere.
              </p>
            ) : null}
          </Card>
        )}

        {excluded.length > 0 ? (
          <Card className="space-y-3">
            <h2 className="font-semibold">Nie als Restposten</h2>
            <ul className="divide-y divide-border">
              {excluded.map((p) => (
                <li key={p.productId} className="flex flex-wrap items-center gap-3 py-2">
                  <Link href={`/artikel/${p.productId}`} className="min-w-0 flex-1 hover:underline">
                    {p.title}
                  </Link>
                  {canExclude ? (
                    <form action={excludeRemnantAction}>
                      <input type="hidden" name="productId" value={p.productId} />
                      <input type="hidden" name="excluded" value="nein" />
                      <Button type="submit" variant="ghost">
                        Wieder zulassen
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
