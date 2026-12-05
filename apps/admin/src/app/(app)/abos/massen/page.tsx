import type { Metadata } from "next";
import Link from "next/link";
import { berlinDay, listSellingPlans, previewBulk, withTenant } from "@wawisys/db";
import { Button, Card, cn, Field, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { BULK_ACTIONS, parseBulk } from "../bulk";
import { startBulkAction } from "../bulk-actions";

export const metadata: Metadata = { title: "Massenaktion" };

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

type Params = {
  ids?: string | string[];
  aktion?: string;
  tage?: string;
  bis?: string;
  plan?: string;
};

/**
 * Massenaktion (Sprint S5): gewählte Abos aus der Liste, Aktion wählen, Vorschau mit Ergebnis je
 * Abo, dann als Hintergrund-Job ausführen.
 */
export default async function BulkPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { tenant } = await requirePermission("subscriptions:write");
  const params = await searchParams;
  const ids = (Array.isArray(params.ids) ? params.ids : params.ids ? [params.ids] : [])
    .filter((id) => /^[0-9a-f-]{36}$/.test(id))
    .slice(0, 500);
  const bulk = parseBulk(params as Record<string, string | undefined>);
  const { plans, preview } = await withTenant(db, tenant.tenantId, async (tx) => ({
    plans: await listSellingPlans(tx),
    preview: bulk ? await previewBulk(tx, ids, bulk) : null,
  }));
  const ok = preview?.filter((p) => p.ok) ?? [];

  return (
    <>
      <PageHeader title="Massenaktion" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          {ids.length} {ids.length === 1 ? "Abo" : "Abos"} ausgewählt.{" "}
          <Link href="/abos" className="text-brand underline">
            Auswahl ändern
          </Link>
        </p>
        {ids.length === 0 ? null : (
          <Card>
            <form action="/abos/massen" className="space-y-4">
              {ids.map((id) => (
                <input key={id} type="hidden" name="ids" value={id} />
              ))}
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium">Was soll passieren?</legend>
                {Object.entries(BULK_ACTIONS).map(([key, label]) => (
                  <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="radio"
                      name="aktion"
                      value={key}
                      defaultChecked={(params.aktion ?? "shift") === key}
                      className="size-5 accent-brand"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Tage verschieben (z. B. 7 oder −7)" htmlFor="tage">
                  <Input
                    id="tage"
                    name="tage"
                    inputMode="numeric"
                    defaultValue={params.tage ?? "7"}
                  />
                </Field>
                <Field label="Pausieren bis" htmlFor="bis">
                  <Input
                    id="bis"
                    name="bis"
                    type="date"
                    min={berlinDay(new Date())}
                    defaultValue={params.bis ?? ""}
                  />
                </Field>
                <Field label="Neuer Plan" htmlFor="plan">
                  <select id="plan" name="plan" defaultValue={params.plan ?? ""} className={SELECT}>
                    <option value="">–</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Button type="submit" variant="secondary" className="w-full sm:w-auto">
                Vorschau zeigen
              </Button>
            </form>
          </Card>
        )}

        {preview ? (
          <Card className="space-y-3">
            <h2 className="font-medium">
              Vorschau: {ok.length} von {preview.length} werden geändert
            </h2>
            <ul className="divide-y divide-border text-sm">
              {preview.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                  <Link href={`/abos/${p.id}`} className="font-medium hover:underline">
                    Abo {p.number} · {p.name}
                  </Link>
                  <span className={cn(p.ok ? "" : "text-muted")}>
                    {p.ok ? p.note : `übersprungen: ${p.note}`}
                  </span>
                </li>
              ))}
            </ul>
            {ok.length > 0 ? (
              <form action={startBulkAction}>
                {ids.map((id) => (
                  <input key={id} type="hidden" name="ids" value={id} />
                ))}
                {Object.entries(params)
                  .filter(([k]) => ["aktion", "tage", "bis", "plan"].includes(k))
                  .map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={String(v)} />
                  ))}
                <Button type="submit" className="w-full sm:w-auto">
                  Für {ok.length} {ok.length === 1 ? "Abo" : "Abos"} ausführen
                </Button>
                <p className="mt-2 text-xs text-muted">
                  Läuft im Hintergrund; jeder Kunde bekommt eine Mail zu seiner Änderung.
                </p>
              </form>
            ) : null}
          </Card>
        ) : params.aktion ? (
          <Card>
            <p className="text-sm text-danger">Bitte die Angabe zur gewählten Aktion ausfüllen.</p>
          </Card>
        ) : null}
      </div>
    </>
  );
}
