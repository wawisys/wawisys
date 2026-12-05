import { PLANS, type Billing, type Plan, type PlanId } from "@wawisys/db/plans";
import { APP_URL } from "./urls";

/*
 * Darstellung der Tarife auf der Website: Euro-Format, Ersparnis, Links, FAQ-Text. Die Tarife
 * selbst stehen in packages/db/src/plans.ts – dieselben Zahlen nutzt der Admin für PayPal.
 */

export { PLANS, type Billing, type Plan, type PlanId } from "@wawisys/db/plans";

export const PRICING_NOTE =
  "0 % Umsatzbeteiligung in jedem Tarif. Das Geld deiner Kunden geht direkt über Mollie an dich. Jederzeit kündbar zum Ende des bezahlten Zeitraums.";
export const VAT_NOTE = "Alle Preise zzgl. 19 % USt.";

const EURO = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** „1,90 €“; ganze Beträge ohne Nachkommastellen („10 €“) */
export function euro(cents: number): string {
  const value = cents % 100 === 0 ? String(cents / 100) : EURO.format(cents / 100);
  return `${value} €`;
}

/** Jahrespreis auf den Monat gerechnet, in Cent (gerundet) */
export function monthlyEquivalent(plan: Plan): number {
  return Math.round(plan.yearlyCents / 12);
}

/** Ersparnis des Jahrespreises gegenüber zwölf Monatsbeiträgen, ganze Prozent */
export function savingPercent(plan: Plan): number {
  return Math.round((1 - plan.yearlyCents / (plan.monthlyCents * 12)) * 100);
}

export function signupUrl(plan: PlanId, billing: Billing): string {
  return `${APP_URL}/registrieren?plan=${plan}&billing=${billing}`;
}

const plan = (id: PlanId) => PLANS.find((p) => p.id === id)!;

/** Antwort auf „Was kostet wawisys?“ – aus denselben Zahlen wie die Karten */
export function pricingAnswer(): string {
  const [start, shop, team] = [plan("start"), plan("shop"), plan("team")];
  return (
    `Ab ${euro(start.monthlyCents)} im Monat oder ${euro(start.yearlyCents)} im Jahr – mit eigener Domain. ` +
    `Der Shop-Tarif kostet ${euro(shop.monthlyCents)} im Monat oder ${euro(shop.yearlyCents)} im Jahr und enthält unbegrenzte Bestellungen, 2 Nutzer, API sowie Rollen und Rechte. ` +
    `Für Teams bis 5 Nutzer gibt es den Team-Tarif für ${euro(team.monthlyCents)} im Monat oder ${euro(team.yearlyCents)} im Jahr. ` +
    "In keinem Tarif nehmen wir eine Umsatzbeteiligung. Alle Preise zzgl. USt."
  );
}
