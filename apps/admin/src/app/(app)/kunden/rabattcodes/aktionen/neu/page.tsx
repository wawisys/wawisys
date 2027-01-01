import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import {
  activeProductsByCategory,
  addDays,
  articleCount,
  berlinParts,
  getAutomation,
  getProduct,
  listBrands,
  listCategories,
  listProducts,
  productTitles,
  PROMOTION_MAX_SELECTION,
  SALE_DEFAULT_PERCENT,
  SCHEDULE_AHEAD_DAYS,
  selectPromotion,
  skippedText,
  withTenant,
} from "@wawisys/db";
import { Alert, buttonClass, Card, Input } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ManualOfferForm, PromotionForm, type ManualChoice } from "../../../../automat/forms";
import { PROMOTIONS } from "../../../../automat/links";
import { DiscountTabs } from "../../tabs";

/*
 * Rabattaktion anlegen: befristeter Rabatt auf einen Artikel (Sprint M19; „?artikel=<id>“ vom Knopf
 * am Artikel) oder auf Kategorie, Marke bzw. die in der Artikelliste angekreuzten Artikel (Sprint
 * M20; „?auswahl=<id>,<id>“). Läuft über den KI Automat, auch wenn der aus ist.
 */

export const metadata: Metadata = { title: "Neue Rabattaktion" };

export default async function NewPromotionPage({
  searchParams,
}: {
  searchParams: Promise<{ rq?: string; artikel?: string; auswahl?: string }>;
}) {
  const context = await requirePermission("automations:write");
  const params = await searchParams;
  const rq = (params.rq ?? "").trim().slice(0, 100);
  const preset = z.uuid().safeParse(params.artikel).data ?? null;
  const picked = (params.auswahl ?? "")
    .split(",")
    .filter((id) => z.uuid().safeParse(id).success)
    .slice(0, PROMOTION_MAX_SELECTION);
  const today = berlinParts(new Date()).date;
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const automation = await getAutomation(tx, context.tenant.tenantId);
    // Auswahl aus der Artikelliste gleich prüfen, sonst Kategorien und Marken
    const selected = await productTitles(tx, picked);
    const counts = await activeProductsByCategory(tx);
    return {
      automation,
      saleFound: rq ? await listProducts(tx, { q: rq, status: "active" }, { limit: 20 }) : [],
      presetProduct: preset ? await getProduct(tx, preset) : null,
      selected,
      selection:
        selected.length > 0
          ? await selectPromotion(tx, automation.id, {
              by: "selection",
              productIds: selected.map((p) => p.id),
            })
          : null,
      categories: (await listCategories(tx)).flatMap((c) =>
        counts.has(c.id) && !c.membersOnly
          ? [{ id: `category:${c.id}`, label: `${c.name} (${articleCount(counts.get(c.id)!)})` }]
          : [],
      ),
      brands: (await listBrands(tx)).map((b) => ({
        id: `brand:${b.name}`,
        label: `${b.name} (${articleCount(b.products)})`,
      })),
    };
  });
  const { automation, saleFound, presetProduct, selected, selection } = data;
  const groups = [
    { label: "Kategorien", choices: data.categories },
    { label: "Marken", choices: data.brands },
  ].filter((g) => g.choices.length > 0);
  const tomorrow = addDays(today, 1);
  const common = {
    liveDay: tomorrow,
    liveHour: 8,
    endsOn: addDays(tomorrow, 6),
    minDay: today,
    maxDay: addDays(today, SCHEDULE_AHEAD_DAYS),
  };
  // Der vorgewählte Artikel zuerst, dann die Treffer
  const saleChoices: ManualChoice[] = [
    ...(presetProduct?.active ? [{ id: presetProduct.id, label: presetProduct.title }] : []),
    ...saleFound
      .filter((p) => p.id !== presetProduct?.id)
      .map((p) => ({ id: p.id, label: p.title })),
  ];

  return (
    <>
      <PageHeader title="Neue Rabattaktion" />
      <DiscountTabs context={context} current="aktionen" />
      <div className="space-y-4">
        {automation.pausedAt ? (
          <Alert tone="danger">
            Der KI Automat ist angehalten – erst in der{" "}
            <Link href="/automat" className="underline">
              Übersicht des KI Automat
            </Link>{" "}
            fortsetzen, dann geht auch eine Rabattaktion.
          </Alert>
        ) : null}
        <p className="text-sm text-muted">
          Die Aktion ist gleich freigegeben und geht zur Startzeit live: Die Startseite zeigt das
          Banner, und – wenn eingestellt – geht die Angebotsmail raus. Ein fertiges Banner lädst du
          nach dem Anlegen hoch.
        </p>

        <Card className="space-y-3" id="rabatt">
          <h2 className="font-semibold">Befristeter Rabatt</h2>
          <p className="text-sm text-muted">
            Für jeden Artikel: Alle Varianten werden vom Start bis zum Ende günstiger – gerechnet
            vom niedrigsten Preis der letzten 30 Tage. Danach gilt von selbst wieder der normale
            Preis. Gilt im eigenen Shop; für eBay, Amazon und OTTO schaltest du es unter
            Einstellungen → Marktplätze ein.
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

        <Card className="space-y-3" id="aktion">
          <h2 className="font-semibold">Rabattaktion auf mehrere Artikel</h2>
          <p className="text-sm text-muted">
            Ein befristeter Rabatt auf eine ganze Kategorie, eine Marke oder ausgewählte Artikel –
            mit einem gemeinsamen Banner, einer Angebotsmail und einer Aktionsseite im Shop. Die
            Artikel stehen beim Anlegen fest, neue kommen nicht dazu. Nicht dabei sind Artikel ohne
            Bestand, nur für Mitglieder, nur im Abo oder mit einem anderen Angebot.
          </p>
          {selection ? (
            <div className="space-y-1 text-sm" data-aktion-auswahl="">
              <p className="font-medium">
                {articleCount(selection.included.length)} in der Aktion
                {skippedText(selection.skipped)
                  ? ` · nicht dabei: ${skippedText(selection.skipped)}`
                  : ""}
              </p>
              <details>
                <summary className="min-h-11 cursor-pointer py-2">
                  Ausgewählte Artikel ansehen
                </summary>
                <ul className="list-disc pl-5">
                  {selected.map((p) => (
                    <li key={p.id}>{p.title}</li>
                  ))}
                </ul>
              </details>
              <Link
                href={`${PROMOTIONS}/neu#aktion`}
                className="inline-flex min-h-11 items-center underline"
              >
                Lieber eine Kategorie oder Marke
              </Link>
            </div>
          ) : (
            <p className="text-sm">
              Einzelne Artikel kreuzt du in der{" "}
              <Link href="/artikel" className="underline">
                Artikelliste
              </Link>{" "}
              an und tippst dort auf „Befristeter Rabatt“.
            </p>
          )}
          {selection || groups.length > 0 ? (
            <PromotionForm
              key={picked.join()}
              groups={groups}
              selection={selected.map((p) => p.id)}
              percent={SALE_DEFAULT_PERCENT}
              {...common}
            />
          ) : (
            <p className="text-sm text-muted">Noch keine Kategorie oder Marke mit Artikeln.</p>
          )}
        </Card>
      </div>
    </>
  );
}
