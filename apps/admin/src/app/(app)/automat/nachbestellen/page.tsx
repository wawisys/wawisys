import type { Metadata } from "next";
import Link from "next/link";
import {
  getAutomation,
  listReorderRules,
  purchasableVariants,
  purchaseNumber,
  REORDER_MODE_LABELS,
  reorderConfig,
  reorderDrafts,
  withTenant,
  type ReorderRuleView,
} from "@wawisys/db";
import { Alert, Badge, Button, buttonClass, Card, Field, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { sendPurchaseOrderAction } from "../../einkauf/actions";
import { StateForm } from "../../einkauf/forms";
import { selectClass } from "../../einkauf/ui";
import { AutomatTabs } from "../tabs";
import { checkReorderAction, saveReorderConfigAction } from "./actions";

/*
 * KI Automat – Nachbestellen (Sprint M21, Len 01.01.: „je nach selbst festgelegtem
 * Mindestbestand eine E-Mail an den Lieferanten“): an/aus, was auf Freigabe wartet, die Regeln.
 * Die Bestellungen selbst stehen im Einkauf.
 */

export const metadata: Metadata = { title: "Nachbestellen – KI Automat" };

const FOUND = 20;

function RuleState({ rule }: { rule: ReorderRuleView }) {
  if (!rule.active) return <Badge>aus</Badge>;
  if (rule.lastError) return <Badge tone="danger">Fehler</Badge>;
  if (!rule.productActive) return <Badge>ruht – Artikel inaktiv</Badge>;
  if (rule.minStock === null) return <Badge tone="warning">ohne Mindestbestand</Badge>;
  if (rule.onOrder > 0) return <Badge tone="info">{rule.onOrder} bestellt</Badge>;
  if (rule.onHand <= rule.minStock) return <Badge tone="warning">wird nachbestellt</Badge>;
  return null;
}

export default async function ReorderPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const context = await requirePermission("automations:approve");
  const write = allowed(context, "purchasing:write");
  const canSwitch = allowed(context, "automations:write");
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    config: await reorderConfig(tx),
    paused: (await getAutomation(tx, context.tenant.tenantId)).pausedAt !== null,
    rules: await listReorderRules(tx),
    drafts: await reorderDrafts(tx),
    found: write && q ? await purchasableVariants(tx, q) : [],
  }));
  const { config, paused, rules, drafts, found } = data;
  const withRule = new Set(rules.map((r) => r.variantId));
  const auto = rules.filter((r) => r.active && r.mode === "auto").length;

  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="nachbestellen" />
      <div className="space-y-4">
        {paused ? (
          <Alert tone="danger">
            Der KI Automat ist angehalten, es wird nichts nachbestellt. Fortsetzen geht in der{" "}
            <Link href="/automat" className="underline">
              Übersicht
            </Link>
            .
          </Alert>
        ) : null}

        <Card className="space-y-3" data-nachbestellen-status="">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Automatisch nachbestellen</h2>
            {config.enabled ? (
              <Badge tone="brand">An · täglich {config.hour} Uhr</Badge>
            ) : (
              <Badge>Aus</Badge>
            )}
          </div>
          <p className="text-sm text-muted">
            Erreicht ein Artikel seinen Mindestbestand, bestellt wawisys die feste Menge per Mail
            beim Lieferanten. Geprüft wird einmal am Tag, Artikel eines Lieferanten kommen zusammen
            in eine Bestellung. Solange eine Bestellung offen ist, folgt keine zweite.
          </p>
          {canSwitch ? (
            <StateForm action={saveReorderConfigAction} className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Nachbestellen" htmlFor="reorder-enabled">
                  <select
                    id="reorder-enabled"
                    name="enabled"
                    key={`an-${config.enabled}`}
                    defaultValue={config.enabled ? "ja" : "nein"}
                    className={selectClass}
                  >
                    <option value="ja">An</option>
                    <option value="nein">Aus</option>
                  </select>
                </Field>
                <Field label="Uhrzeit" htmlFor="reorder-hour">
                  <select
                    id="reorder-hour"
                    name="hour"
                    key={`um-${config.hour}`}
                    defaultValue={config.hour}
                    className={selectClass}
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {h} Uhr
                      </option>
                    ))}
                  </select>
                </Field>
                <Button type="submit" variant="secondary">
                  Speichern
                </Button>
              </div>
            </StateForm>
          ) : null}
          <div className="flex flex-wrap items-end gap-3">
            {write && config.enabled && !paused && rules.length > 0 ? (
              <StateForm
                action={checkReorderAction}
                confirm={
                  auto > 0
                    ? "Jetzt prüfen? Bestellungen mit „Sofort senden“ gehen direkt an den Lieferanten."
                    : "Jetzt prüfen und fällige Bestellungen zur Freigabe anlegen?"
                }
              >
                <Button type="submit">Jetzt prüfen</Button>
              </StateForm>
            ) : null}
            {write ? (
              <Link
                href="/automat/nachbestellen/vorlage"
                className="inline-flex min-h-11 items-center px-2 text-sm underline"
              >
                Mailvorlage
              </Link>
            ) : null}
          </div>
        </Card>

        {drafts.length > 0 ? (
          <Card className="space-y-2">
            <h2 className="font-semibold">Wartet auf Freigabe ({drafts.length})</h2>
            <ul className="divide-y divide-border">
              {drafts.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center gap-3 py-3"
                  data-nachbestellung={d.number}
                >
                  <div className="min-w-0 flex-1 basis-64 space-y-1 text-sm">
                    <p>
                      <Link href={`/einkauf/${d.id}`} className="font-medium hover:underline">
                        {purchaseNumber(d.number)} · {d.supplierName}
                      </Link>
                    </p>
                    <p>{d.lines.join(", ")}</p>
                    <p className="break-all text-muted">
                      {d.to ? `geht an ${d.to}` : "E-Mail-Adresse fehlt"}
                    </p>
                    {d.sendError ? (
                      <p className="text-danger">Nicht verschickt: {d.sendError}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/einkauf/${d.id}`} className={buttonClass("secondary")}>
                      Ansehen
                    </Link>
                    {write && d.to ? (
                      <StateForm
                        action={sendPurchaseOrderAction}
                        confirm={`Bestellung an ${d.to} senden?`}
                      >
                        <input type="hidden" name="orderId" value={d.id} />
                        <Button type="submit">Freigeben und senden</Button>
                      </StateForm>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">
              Nicht bestellen? Öffne die Bestellung und lösche den Entwurf. Bleibt der Bestand
              niedrig, kommt sie bei der nächsten Prüfung wieder – schalte dann die Regel aus.
            </p>
          </Card>
        ) : null}

        <Card className="space-y-3">
          <h2 className="font-semibold">Regeln ({rules.length})</h2>
          {rules.length === 0 ? (
            <p className="text-sm text-muted">
              Noch keine Regel.{write ? " Suche unten einen Artikel und lege die erste an." : ""}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {rules.map((r) => (
                <li key={r.id} data-regel={r.sku}>
                  <Link
                    href={`/automat/nachbestellen/${r.variantId}`}
                    className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-3"
                  >
                    <span className="min-w-0 flex-1 basis-64">
                      <span className="block font-medium">{r.title}</span>
                      <span className="block text-sm text-muted">
                        Bestand {r.onHand} · ab {r.minStock ?? "–"} → {r.quantity} Stück bei{" "}
                        {r.supplierName}
                      </span>
                      {r.lastError && r.active ? (
                        <span className="block text-sm text-danger">{r.lastError}</span>
                      ) : null}
                    </span>
                    <RuleState rule={r} />
                    <Badge tone={r.mode === "auto" ? "brand" : "neutral"}>
                      {REORDER_MODE_LABELS[r.mode]}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {write ? (
            <div className="space-y-2 border-t border-border pt-3">
              <form className="flex flex-wrap items-end gap-2">
                <Field
                  label="Artikel für eine neue Regel"
                  htmlFor="reorder-q"
                  className="min-w-0 flex-1 basis-56"
                >
                  <Input id="reorder-q" name="q" defaultValue={q} placeholder="Titel oder SKU" />
                </Field>
                <Button type="submit" variant="secondary">
                  Suchen
                </Button>
              </form>
              {q && found.length === 0 ? (
                <p className="text-sm text-muted">
                  Nichts gefunden. Sets, vorproduzierte Artikel und Artikel ohne Versand werden
                  nicht eingekauft.
                </p>
              ) : null}
              {found.length > 0 ? (
                <ul className="divide-y divide-border">
                  {found.slice(0, FOUND).map((v) => (
                    <li key={v.variantId}>
                      <Link
                        href={`/automat/nachbestellen/${v.variantId}`}
                        className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 text-sm"
                      >
                        <span>
                          {v.title} <span className="font-mono text-muted">{v.sku}</span>
                        </span>
                        <span className="text-brand">
                          {withRule.has(v.variantId) ? "Regel ändern" : "Regel anlegen"}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {found.length > FOUND ? (
                <p className="text-sm text-muted">
                  Und weitere – bitte genauer suchen, z. B. mit der SKU.
                </p>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
