import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPrice } from "@wawisys/db/catalog";
import { netPrice, tierNotes } from "@wawisys/db/groups";
import { subscriptionFacts } from "@wawisys/db/subscriptions";
import { getAccount, getReviewSettings, withTenant, type Address } from "@wawisys/db";
import { loadCartView } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { offersInvoice, paymentMethods } from "@/lib/payment";
import { memberSession } from "@/lib/portal";
import { CommerceEvent } from "@wawisys/consent/react";
import { DiscountField } from "@/components/discount-field";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "Kasse", robots: { index: false, follow: false } };

type Params = {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ zahlung?: string }>;
};

export default async function CheckoutPage({ params, searchParams }: Params) {
  const { zahlung } = await searchParams;
  const front = await getFront((await params).key);
  if (!front) notFound();
  const base = await shopBase();
  // Mitglied (S8): Rabatt im Korb, E-Mail der Anmeldung in der Kasse
  const session = await memberSession(front);
  const member = session?.membership ?? null;
  const cart = await loadCartView(front, member, session?.group ?? null);
  const subscribed = cart.lines.filter((l) => l.plan && !l.problem);
  const methods = await paymentMethods(front, {
    subscription: subscribed.length > 0,
    invoiceEmail: session?.email ?? null,
  });
  // Kauf auf Rechnung (O2): angemeldet und freigegeben → Adresse fest; sonst der Weg zur Anmeldung
  const onAccount = methods.some((m) => m.id === "invoice");
  const invoiceLogin = !session && subscribed.length === 0 && (await offersInvoice(front));
  // Bewertungsanfragen (R2): Häkchen nur, wenn Bewertungen und Anfragen an sind
  const reviewSettings = await withTenant(db, front.shop.tenantId, (tx) => getReviewSettings(tx));
  // Kundenkonto (C11): angemeldet → gespeicherte Adressen vorausfüllen
  const account = session
    ? await withTenant(db, front.shop.tenantId, (tx) => getAccount(tx, session.email))
    : null;
  const prefill = account ? accountPrefill(account) : undefined;
  // Das Lieferland bestimmt die Versandkosten im Korb – es bleibt beim Land des Korbs
  if (prefill) prefill.shipCountry = cart.country;
  const reviewRequests = reviewSettings.enabled && reviewSettings.requestsEnabled;
  const { totals } = cart;
  // B2B-Preise (C12): Gruppe mit Nettopreisen
  const net = Boolean(cart.priceGroup?.showNet);
  const goodsTax = cart.lines
    .filter((l) => !l.problem)
    .reduce(
      (sum, l) => sum + l.priceGross * l.quantity - netPrice(l.priceGross * l.quantity, l.taxRate),
      0,
    );
  // Je Abo-Plan die Bedingungen, direkt über dem Bestellknopf (§ 312j Abs. 2 BGB, PAngV)
  const plans = [...new Map(subscribed.map((l) => [l.plan!.id, l.plan!])).values()].map((plan) => ({
    plan,
    facts: subscriptionFacts(
      plan,
      subscribed.filter((l) => l.plan!.id === plan.id),
      new Date(),
    ),
  }));
  // Ein Code, der nicht (mehr) gilt, sperrt die Bestellung – erst entfernen oder Korb anpassen
  const blocked =
    cart.lines.some((l) => l.problem) || totals.total === null || Boolean(cart.discount?.problem);

  if (cart.lines.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-semibold">Kasse</h1>
        <p className="text-muted">Dein Warenkorb ist leer.</p>
        <Link
          href={`${base}/alle`}
          className="inline-block min-h-11 rounded-button border border-border px-5 py-2.5 text-sm font-medium"
        >
          Weiter einkaufen
        </Link>
      </div>
    );
  }

  // Übersicht direkt über dem Bestellknopf (§ 312j Abs. 2 BGB)
  const summary = (
    <section aria-labelledby="summary" className="space-y-3 rounded-card bg-surface-2 p-4">
      <h2 id="summary" className="font-display text-lg font-semibold">
        Deine Bestellung
      </h2>
      <ul className="divide-y divide-border text-sm">
        {cart.lines.map((l) => (
          <li key={l.key} className="flex justify-between gap-3 py-2">
            <span className="min-w-0">
              {l.quantity} × {l.productTitle}
              {l.label ? <span className="text-muted"> ({l.label})</span> : null}
              {l.subscription ? (
                <span className="block text-xs font-medium text-brand">{l.subscription}</span>
              ) : null}
              {l.problem ? (
                <span className="block text-xs font-medium text-danger">{l.problem}</span>
              ) : null}
              {l.tier?.applied ? (
                <span className="block text-xs font-medium text-brand">
                  {tierNotes(l.tier, (p) => formatPrice(net ? netPrice(p, l.taxRate) : p)).applied}
                </span>
              ) : null}
            </span>
            <span className="tabular-nums">
              {formatPrice(
                net ? netPrice(l.priceGross * l.quantity, l.taxRate) : l.priceGross * l.quantity,
              )}
            </span>
          </li>
        ))}
      </ul>
      {cart.priceGroup ? (
        <p className="text-sm font-medium text-brand">
          Preise für Kundengruppe „{cart.priceGroup.name}“{net ? " · netto" : ""}
        </p>
      ) : null}
      {cart.memberPercent ? (
        <p className="text-sm font-medium text-brand">
          Mitgliederrabatt: {cart.memberPercent} % auf Einzelkäufe
        </p>
      ) : null}
      <div className="border-t border-border pt-3">
        <DiscountField discount={cart.discount} />
      </div>
      <dl className="space-y-1 border-t border-border pt-3 text-sm">
        {net ? (
          <>
            <div className="flex justify-between">
              <dt>Warenwert netto</dt>
              <dd className="tabular-nums">{formatPrice(totals.subtotal - goodsTax)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>zzgl. MwSt.</dt>
              <dd className="tabular-nums">{formatPrice(goodsTax)}</dd>
            </div>
          </>
        ) : (
          <div className="flex justify-between">
            <dt>Zwischensumme</dt>
            <dd className="tabular-nums">{formatPrice(totals.subtotal)}</dd>
          </div>
        )}
        {totals.setupFees > 0 ? (
          <div className="flex justify-between text-muted">
            <dt>darin Einrichtungsgebühr Abo</dt>
            <dd className="tabular-nums">{formatPrice(totals.setupFees)}</dd>
          </div>
        ) : null}
        {cart.discount && cart.discount.amount > 0 ? (
          <div className="flex justify-between text-success">
            <dt>Rabatt ({cart.discount.code})</dt>
            <dd className="tabular-nums">{formatPrice(-cart.discount.amount)}</dd>
          </div>
        ) : null}
        {cart.ships ? (
          <div className="flex justify-between">
            <dt>Versand{cart.zoneName ? ` (${cart.zoneName})` : ""}</dt>
            <dd className="tabular-nums">
              {totals.shipping === null
                ? "kein Versand"
                : totals.shipping === 0
                  ? "kostenlos"
                  : formatPrice(totals.shipping)}
            </dd>
          </div>
        ) : null}
        {totals.prepaidShipping > 0 ? (
          <div className="flex justify-between text-muted">
            <dt>darin Versand der weiteren Abo-Lieferungen</dt>
            <dd className="tabular-nums">{formatPrice(totals.prepaidShipping)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
          <dt>Gesamt</dt>
          <dd className="tabular-nums">
            {totals.total === null ? "–" : formatPrice(totals.total)}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-muted">
        {front.smallBusiness
          ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."
          : net
            ? "Positionen netto zzgl. MwSt.; Gesamtbetrag inkl. MwSt."
            : "Alle Preise inkl. MwSt."}
      </p>
      {plans.map(({ plan, facts }) => (
        <div
          key={plan.id}
          className="space-y-1 rounded-control border border-border bg-surface p-3 text-sm"
        >
          <h3 className="font-semibold">Dein Abo „{plan.name}“</h3>
          <ul className="list-disc space-y-0.5 pl-5">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
            {cart.discount?.subscription && !cart.discount.problem ? (
              <li>{cart.discount.subscription}</li>
            ) : null}
          </ul>
          <p className="text-xs text-muted">
            Kündigen kannst du jederzeit ohne Login über „Verträge hier kündigen“ unten im Shop.
          </p>
        </div>
      ))}
      {blocked ? (
        <p className="text-sm font-medium text-danger">
          {totals.total === null
            ? "In dieses Land versenden wir leider nicht."
            : cart.discount?.problem && !cart.lines.some((l) => l.problem)
              ? "Der Rabattcode gilt nicht – bitte entferne ihn oder passe den Warenkorb an."
              : "Bitte passe deinen Warenkorb an, bevor du bestellst."}
        </p>
      ) : null}
    </section>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      {/* Kasse begonnen (K3) – geht nur mit Einwilligung an die Dienste */}
      <CommerceEvent
        event={{
          name: "begin_checkout",
          currency: "EUR",
          items: cart.lines.map((l) => ({
            id: l.sku,
            name: l.productTitle,
            price: l.priceGross,
            quantity: l.quantity,
          })),
        }}
      />
      <h1 className="font-display text-3xl font-semibold tracking-tight">Kasse</h1>
      {zahlung === "abgebrochen" ? (
        <p role="status" className="rounded-card border border-danger p-4 text-sm">
          Die Zahlung wurde nicht abgeschlossen, die Bestellung ist storniert. Deine Artikel liegen
          wieder im Warenkorb – du kannst es noch einmal versuchen oder eine andere Zahlart wählen.
        </p>
      ) : null}
      {front.shop.status !== "live" ? (
        <p className="rounded-card border border-border p-4 text-sm">
          Dieser Shop ist noch nicht geöffnet. Bestellungen werden als{" "}
          <strong>Testbestellung</strong> angelegt – es wird nichts versendet und nichts berechnet.
        </p>
      ) : null}
      {!session ? (
        <p className="rounded-card border border-border p-4 text-sm">
          Schon ein Konto?{" "}
          <Link href={`${base}/konto?weiter=/kasse`} className="text-brand underline">
            Anmelden
          </Link>{" "}
          – dann sind deine Adressen vorausgefüllt.
        </p>
      ) : null}
      {invoiceLogin ? (
        <p className="rounded-card border border-border p-4 text-sm">
          Kauf auf Rechnung freigeschaltet?{" "}
          <Link href={`${base}/abo?weiter=/kasse`} className="text-brand underline">
            Melde dich an
          </Link>
          , dann steht die Zahlart hier zur Wahl.
        </p>
      ) : null}
      {methods.length === 0 ? (
        <p className="rounded-card border border-border p-4 text-sm">
          {plans.length > 0
            ? "Abos kann dieser Shop gerade nicht abschließen – es fehlt eine passende Zahlart. Kaufe die Artikel bitte einmalig."
            : "Dieser Shop nimmt noch keine Bestellungen an – es ist noch keine Zahlart eingerichtet."}
        </p>
      ) : (
        <CheckoutForm
          countries={cart.countries}
          country={cart.country}
          methods={methods}
          blocked={blocked}
          summary={summary}
          base={base}
          subscription={plans.length > 0}
          giftable={subscribed.length > 0 && subscribed.every((l) => l.plan!.prepaid)}
          memberEmail={member || onAccount ? session!.email : null}
          memberNote={
            member
              ? "Du bist als Mitglied angemeldet – dein Mitgliederrabatt gilt mit dieser Adresse."
              : "Du bist angemeldet – Kauf auf Rechnung gilt mit dieser Adresse."
          }
          digital={cart.lines.some((l) => l.digital)}
          warranty={cart.ships}
          reviewRequests={reviewRequests}
          prefill={prefill}
        />
      )}
    </div>
  );
}

/** Gespeicherte Angaben aus dem Kundenkonto (C11) als Startwerte der Kasse */
function accountPrefill(account: {
  email: string;
  phone: string | null;
  billingAddress: Address | null;
  shippingAddress: Address | null;
}): Record<string, string> {
  const fields = (prefix: string, a: Address | null): Record<string, string> =>
    a
      ? {
          [`${prefix}Name`]: a.name,
          [`${prefix}Company`]: a.company ?? "",
          [`${prefix}Street`]: a.street,
          [`${prefix}Street2`]: a.street2 ?? "",
          [`${prefix}PostalCode`]: a.postalCode,
          [`${prefix}City`]: a.city,
          [`${prefix}Country`]: a.country,
        }
      : {};
  // In der Kasse ist die Lieferadresse die erste; die Rechnungsadresse nur, wenn sie abweicht
  const separate = Boolean(account.shippingAddress && account.billingAddress);
  return {
    email: account.email,
    phone: account.phone ?? "",
    ...fields("ship", account.shippingAddress ?? account.billingAddress),
    ...(separate ? { separateBilling: "on", ...fields("bill", account.billingAddress) } : {}),
  };
}
