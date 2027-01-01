import type { Metadata } from "next";
import Link from "next/link";
import {
  addDays,
  automationCandidates,
  berlinParts,
  formatBestBefore,
  formatPrice,
  getAutomation,
  listProducts,
  REMNANT_DEFAULT_PERCENT,
  SCHEDULE_AHEAD_DAYS,
  withTenant,
} from "@wawisys/db";
import { Alert, Card, Input, buttonClass } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ManualOfferForm, type ManualChoice } from "../forms";
import { PROMOTIONS } from "../links";
import { AutomatTabs } from "../tabs";

/*
 * Angebot selbst anlegen (Sprint M18, Len 31.12.): ohne Vorschlag des Automaten eine MHD-Charge
 * mit festem Rabatt oder einen Restposten (Preis sinkt dauerhaft) mit Start und Ende. Danach geht es
 * weiter zum Banner-Reiter. Befristete Rabatte und Rabattaktionen: „Rabattcodes“ → „Rabattaktionen“.
 */

export const metadata: Metadata = { title: "Angebot selbst anlegen – KI Automat" };

export default async function ManualOfferPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requirePermission("automations:write");
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const today = berlinParts(new Date()).date;
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const automation = await getAutomation(tx, context.tenant.tenantId);
    const batches = (await automationCandidates(tx, today))
      .sort((a, b) => a.bestBefore.localeCompare(b.bestBefore))
      .slice(0, 50);
    const found = q ? await listProducts(tx, { q, status: "active" }, { limit: 20 }) : [];
    return {
      automation,
      batches,
      found,
    };
  });
  const { automation, batches, found } = data;
  const tomorrow = addDays(today, 1);
  const common = {
    liveDay: tomorrow,
    liveHour: 8,
    endsOn: addDays(tomorrow, 6),
    minDay: today,
    maxDay: addDays(today, SCHEDULE_AHEAD_DAYS),
  };
  const batchChoices: ManualChoice[] = batches.map((b) => ({
    id: b.batchId,
    label: `${b.productTitle}${b.label ? ` (${b.label})` : ""} · Charge ${b.batchNumber} · MHD ${formatBestBefore(b.bestBefore)} · ${b.onHand} Stück · ${formatPrice(b.listPrice)}`,
  }));
  const productChoices: ManualChoice[] = found.map((p) => ({ id: p.id, label: p.title }));

  return (
    <>
      <PageHeader title="Angebot selbst anlegen" />
      <AutomatTabs context={context} current="uebersicht" />
      <div className="space-y-4">
        {automation.pausedAt ? (
          <Alert tone="danger">
            Der Automat ist angehalten – erst in der Übersicht fortsetzen, dann geht auch ein
            eigenes Angebot.
          </Alert>
        ) : null}
        <Card className="space-y-2 text-sm">
          <p>
            Ein eigenes Angebot läuft wie ein Vorschlag des Automaten: Es geht zur Startzeit live,
            die Startseite zeigt das Banner, die Shopseite wird geprüft und – wenn eingestellt –
            geht die Angebotsmail raus. Es ist gleich freigegeben und klappt auch, wenn der Automat
            aus ist. Die Texte sind die Standardtexte; ein fertiges Banner lädst du danach hoch.
          </p>
        </Card>

        <Card className="text-sm">
          <p>
            Befristeter Rabatt auf einen oder mehrere Artikel? Den legst du unter{" "}
            <Link href={`${PROMOTIONS}/neu`} className="underline">
              Rabattcodes → Rabattaktionen
            </Link>{" "}
            an.
          </p>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold">MHD-Charge</h2>
          <p className="text-sm text-muted">
            Nur diese Charge wird günstiger, mit festem Rabatt bis zum Ende – höchstens bis zum
            letzten Verkaufstag vor dem MHD.
          </p>
          {batchChoices.length === 0 ? (
            <p className="text-sm text-muted">
              Keine freie Charge mit MHD und Bestand. Chargen pflegst du unter{" "}
              <Link href="/lager/mhd" className="underline">
                MHD-Übersicht
              </Link>
              .
            </p>
          ) : (
            <ManualOfferForm kind="mhd" choices={batchChoices} percent={20} {...common} />
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold">Restposten</h2>
          <p className="text-sm text-muted">
            Der Preis aller Varianten sinkt zum Start dauerhaft – gerechnet vom niedrigsten Preis
            der letzten 30 Tage. Banner und Mail laufen bis zum Ende.
          </p>
          <form className="flex flex-col gap-2 sm:flex-row" role="search">
            <Input
              name="q"
              defaultValue={q}
              aria-label="Artikel suchen"
              placeholder="Titel, SKU oder EAN"
              className="sm:flex-1"
            />
            <button type="submit" className={buttonClass("primary")}>
              Suchen
            </button>
          </form>
          {q && productChoices.length === 0 ? (
            <p className="text-sm text-muted">Kein aktiver Artikel gefunden.</p>
          ) : null}
          {productChoices.length > 0 ? (
            <ManualOfferForm
              kind="remnant"
              choices={productChoices}
              percent={REMNANT_DEFAULT_PERCENT}
              {...common}
            />
          ) : null}
        </Card>
      </div>
    </>
  );
}
