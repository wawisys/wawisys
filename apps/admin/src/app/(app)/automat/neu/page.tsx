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
  mhdWeeklyConfig,
  getProduct,
  REMNANT_DEFAULT_PERCENT,
  SALE_DEFAULT_PERCENT,
  SCHEDULE_AHEAD_DAYS,
  withTenant,
} from "@wawisys/db";
import { Alert, Card, Input, buttonClass } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ManualOfferForm, type ManualChoice } from "../forms";
import { AutomatTabs } from "../tabs";

/*
 * Angebot selbst anlegen (Sprint M18, Len 31.12.): ohne Vorschlag des Automaten eine MHD-Charge
 * mit festem Rabatt oder einen Restposten (Preis sinkt dauerhaft) mit Start und Ende. Seit Sprint
 * M19 auch ein befristeter Rabatt auf einen beliebigen Artikel (danach wieder der alte Preis);
 * „?artikel=<id>“ (Knopf am Artikel) wählt ihn vor. Danach geht es weiter zum Banner-Reiter.
 */

export const metadata: Metadata = { title: "Angebot selbst anlegen – KI Automat" };

export default async function ManualOfferPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; rq?: string; artikel?: string }>;
}) {
  const context = await requirePermission("automations:write");
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const rq = (params.rq ?? "").trim().slice(0, 100);
  const preset = /^[0-9a-f-]{36}$/i.test(params.artikel ?? "") ? params.artikel! : null;
  const today = berlinParts(new Date()).date;
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const automation = await getAutomation(tx, context.tenant.tenantId);
    const batches = (await automationCandidates(tx, today))
      .sort((a, b) => a.bestBefore.localeCompare(b.bestBefore))
      .slice(0, 50);
    const found = q ? await listProducts(tx, { q, status: "active" }, { limit: 20 }) : [];
    const saleFound = rq ? await listProducts(tx, { q: rq, status: "active" }, { limit: 20 }) : [];
    const presetProduct = preset ? await getProduct(tx, preset) : null;
    return {
      automation,
      config: mhdWeeklyConfig(automation.config),
      batches,
      found,
      saleFound,
      presetProduct,
    };
  });
  const { automation, batches, found, saleFound, presetProduct } = data;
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
  // Befristeter Rabatt: der vorgewählte Artikel zuerst, dann die Treffer
  const saleChoices: ManualChoice[] = [
    ...(presetProduct?.active ? [{ id: presetProduct.id, label: presetProduct.title }] : []),
    ...saleFound
      .filter((p) => p.id !== presetProduct?.id)
      .map((p) => ({ id: p.id, label: p.title })),
  ];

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

        <Card className="space-y-3" id="rabatt">
          <h2 className="font-semibold">Befristeter Rabatt</h2>
          <p className="text-sm text-muted">
            Für jeden Artikel: Alle Varianten werden vom Start bis zum Ende günstiger – gerechnet
            vom niedrigsten Preis der letzten 30 Tage. Danach gilt von selbst wieder der normale
            Preis. Nur im eigenen Shop; eBay, Amazon und OTTO behalten den normalen Preis.
          </p>
          <form className="flex flex-col gap-2 sm:flex-row" role="search" action="#rabatt">
            <Input
              name="rq"
              defaultValue={rq}
              aria-label="Artikel für den Rabatt suchen"
              placeholder="Titel, SKU oder EAN"
              className="sm:flex-1"
            />
            <button type="submit" className={buttonClass("primary")}>
              Suchen
            </button>
          </form>
          {rq && saleChoices.length === 0 ? (
            <p className="text-sm text-muted">Kein aktiver Artikel gefunden.</p>
          ) : null}
          {saleChoices.length > 0 ? (
            <ManualOfferForm
              kind="sale"
              choices={saleChoices}
              selected={presetProduct?.active ? presetProduct.id : undefined}
              percent={SALE_DEFAULT_PERCENT}
              {...common}
            />
          ) : null}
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
