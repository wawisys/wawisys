import type { Metadata } from "next";
import Link from "next/link";
import {
  getPaymentAccount,
  getInvoiceSettings,
  getReminderSettings,
  missingMollieScopes,
  schema,
  setMollieLiveReady,
  withTenant,
} from "@wawisys/db";
import { Alert, Badge, Button, buttonClass, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import {
  adminMollieAccess,
  MOLLIE_SCOPES,
  mollieCanReceivePayments,
  mollieConnectConfigured,
} from "@/lib/mollie";
import { requirePermission } from "@/lib/session";
import { connectMollieAction, removeMollieAction, removeOnlineAction } from "./actions";
import { MollieForm } from "./mollie-form";
import { InvoiceForm } from "./invoice-form";
import { ReminderForm } from "./reminder-form";
import { PaypalForm, StripeForm } from "./online-forms";

export const metadata: Metadata = { title: "Zahlung" };

const HINTS: Record<string, { tone: "success" | "info" | "danger"; text: string }> = {
  "mollie-verbunden": { tone: "success", text: "Mollie ist verbunden." },
  "mollie-abgebrochen": {
    tone: "info",
    text: "Abgebrochen – bei Mollie wurde nichts freigegeben.",
  },
  "mollie-kein-profil": {
    tone: "danger",
    text: "In deinem Mollie-Konto gibt es noch kein Website-Profil. Lege es im Mollie-Dashboard an und verbinde dann noch einmal.",
  },
  "mollie-fehler": {
    tone: "danger",
    text: "Die Verbindung mit Mollie hat nicht geklappt. Bitte noch einmal versuchen.",
  },
  "nicht-eingerichtet": {
    tone: "danger",
    text: "„Mit Mollie verbinden“ ist noch nicht eingerichtet. Bis dahin geht es mit einem API-Schlüssel.",
  },
};

export default async function PaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ hinweis?: string }>;
}) {
  const { tenant } = await requirePermission("payments:write");
  const { hinweis } = await searchParams;
  const hint = hinweis ? HINTS[hinweis] : undefined;
  const { mollie, paypal, stripe, hasIban, shopLive, reminders, invoice } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => {
      const [company] = await tx
        .select({ iban: schema.companyProfiles.iban })
        .from(schema.companyProfiles);
      const [shop] = await tx.select({ status: schema.shops.status }).from(schema.shops);
      return {
        mollie: await getPaymentAccount(tx, "mollie"),
        paypal: await getPaymentAccount(tx, "paypal"),
        stripe: await getPaymentAccount(tx, "stripe"),
        hasIban: Boolean(company?.iban),
        shopLive: shop?.status === "live",
        reminders: await getReminderSettings(tx),
        invoice: await getInvoiceSettings(tx),
      };
    },
  );
  const oauth = mollie?.auth === "oauth";
  // Mollie Connect: Freischaltung für echtes Geld bei jedem Aufruf nachfragen (Mollie prüft nach dem Verbinden)
  let liveReady = mollie?.liveReady ?? false;
  if (oauth && !liveReady) {
    const ready = await withTenant(db, tenant.tenantId, async (tx) => {
      const access = await adminMollieAccess(tx).catch(() => null);
      const can = access ? await mollieCanReceivePayments(access.token) : null;
      if (can) await setMollieLiveReady(tx, true);
      return can;
    });
    liveReady = ready ?? false;
  }
  const mismatch = mollie && !oauth && mollie.mode !== (shopLive ? "live" : "test");
  const connectable = mollieConnectConfigured();
  // Neue Berechtigungen (z. B. für Abos) verlangen eine neue Zustimmung bei Mollie
  const missing = missingMollieScopes(mollie, MOLLIE_SCOPES);

  return (
    <>
      <PageHeader title="Zahlung" />
      <div className="space-y-6">
        {hint ? <Alert tone={hint.tone}>{hint.text}</Alert> : null}
        <p className="text-sm text-muted">
          Zahlarten in der Kasse deines Shops. Das Geld geht direkt an dich – wawisys bekommt keinen
          Zugriff auf dein Konto.
        </p>

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Mollie – Karte, PayPal, Apple Pay und mehr</h2>
            {oauth ? (
              <Badge tone={liveReady ? "brand" : "warning"}>
                Verbunden · {liveReady ? "echtes Geld" : "nur Testzahlungen"}
              </Badge>
            ) : mollie ? (
              <Badge tone={mollie.mode === "live" ? "brand" : "warning"}>
                {mollie.mode === "live" ? "Live" : "Testmodus"} · …{mollie.keyHint}
              </Badge>
            ) : (
              <Badge>Nicht verbunden</Badge>
            )}
          </div>
          {oauth ? (
            <p className="text-sm">
              Verbunden mit <b>{mollie.accountName ?? "deinem Mollie-Konto"}</b>.{" "}
              {liveReady
                ? "Mollie hat dein Konto für echtes Geld freigeschaltet – im geöffneten Shop wird Mollie angeboten, im Entwurf laufen Testzahlungen."
                : "Mollie prüft dein Konto noch (Firmendaten, Ausweis, Bankkonto). Bis dahin laufen nur Testzahlungen; die Freigabe erscheint hier automatisch."}
            </p>
          ) : null}
          {oauth && missing.length > 0 && connectable ? (
            <form action={connectMollieAction} className="space-y-2">
              <Alert tone="info">
                wawisys braucht bei Mollie eine weitere Freigabe (für Abos: Kunden und Mandate).
                Verbinde einmal neu – deine Einstellungen bleiben.
              </Alert>
              <Button type="submit">Erneut mit Mollie verbinden</Button>
            </form>
          ) : null}
          {connectable && !oauth ? (
            <form action={connectMollieAction} className="space-y-2">
              <Button type="submit">Mit Mollie verbinden</Button>
              <p className="text-xs text-muted">
                Du meldest dich bei Mollie an (oder legst ein Konto an) und gibst wawisys frei,
                Zahlungen für deinen Shop anzulegen und zu erstatten. Kein Schlüssel zum Kopieren.
                Das Geld geht direkt an dich, wawisys verdient daran nichts.
              </p>
            </form>
          ) : null}
          {mismatch ? (
            <p className="text-sm text-danger">
              {shopLive
                ? "Dein Shop ist geöffnet, aber hier steht ein Testschlüssel – Mollie wird in der Kasse nicht angeboten. Trage den live_…-Schlüssel ein."
                : "Dein Shop ist noch im Entwurf und nimmt nur Testbestellungen an. Mit einem live_…-Schlüssel wird Mollie dort erst nach der Eröffnung angeboten."}
            </p>
          ) : null}
          {oauth ? null : connectable ? (
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-text">
                Stattdessen einen API-Schlüssel eintragen (für Entwickler)
              </summary>
              <MollieForm connected={Boolean(mollie)} />
            </details>
          ) : (
            <MollieForm connected={Boolean(mollie)} />
          )}
          {mollie ? (
            <form action={removeMollieAction}>
              <ConfirmButton
                variant="secondary"
                question="Mollie wirklich trennen? Die Kasse bietet Mollie dann nicht mehr an."
              >
                Mollie trennen
              </ConfirmButton>
            </form>
          ) : null}
          <p className="text-xs text-muted">
            Zahlarten wählst du im Mollie-Dashboard. Für echtes Geld muss dein Mollie-Konto
            freigeschaltet sein (Firmendaten, Ausweis, Bankkonto).
          </p>
        </Card>

        <OnlineCard
          provider="paypal"
          title="PayPal"
          account={paypal}
          shopLive={shopLive}
          intro="Kunden bezahlen mit ihrem PayPal-Konto. Du brauchst ein PayPal-Geschäftskonto und eine REST-App im PayPal-Entwicklerbereich (kostenlos)."
          form={<PaypalForm connected={Boolean(paypal)} />}
        />

        <OnlineCard
          provider="stripe"
          title="Stripe – Kreditkarte, Apple Pay, Google Pay"
          account={stripe}
          shopLive={shopLive}
          intro="Kunden zahlen auf einer Bezahlseite von Stripe. Welche Zahlarten erscheinen, stellst du im Stripe-Dashboard ein."
          form={<StripeForm connected={Boolean(stripe)} />}
        />

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Vorkasse per Überweisung</h2>
            <Badge tone={hasIban ? "brand" : "neutral"}>{hasIban ? "Aktiv" : "Keine IBAN"}</Badge>
          </div>
          <p className="text-sm text-muted">
            Aktiv, sobald im Firmenprofil eine IBAN steht. Kunden bekommen die Bankverbindung nach
            der Bestellung.
          </p>
          <Link href="/einstellungen/firma" className={buttonClass("secondary")}>
            Firmenprofil öffnen
          </Link>
          <ReminderForm settings={reminders} />
        </Card>

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Kauf auf Rechnung</h2>
            <Badge tone={invoice.enabled && hasIban ? "brand" : "neutral"}>
              {!hasIban ? "Keine IBAN" : invoice.enabled ? "Aktiv" : "Aus"}
            </Badge>
          </div>
          <p className="text-sm text-muted">
            Nur für Kunden, die du freigibst (Kunden → Kunde → „Kauf auf Rechnung“), z. B.
            Geschäftskunden. Die Ware geht vor der Zahlung raus; die Rechnung nennt das Zahlungsziel
            und die Bankverbindung. Offene Rechnungen stehen unter Bestellungen → „Offene Posten“.
          </p>
          <InvoiceForm settings={invoice} />
        </Card>
      </div>
    </>
  );
}

/** Karte für PayPal bzw. Stripe: Stand, Hinweis bei falschem Modus, Formular, Trennen */
function OnlineCard({
  provider,
  title,
  account,
  shopLive,
  intro,
  form,
}: {
  provider: "paypal" | "stripe";
  title: string;
  account: Awaited<ReturnType<typeof getPaymentAccount>>;
  shopLive: boolean;
  intro: string;
  form: React.ReactNode;
}) {
  const label = provider === "paypal" ? "PayPal" : "Stripe";
  const mismatch = account && account.mode !== (shopLive ? "live" : "test");
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        {account ? (
          <Badge tone={account.mode === "live" ? "brand" : "warning"}>
            {account.mode === "live" ? "Live" : provider === "paypal" ? "Sandbox" : "Testmodus"} · …
            {account.keyHint}
          </Badge>
        ) : (
          <Badge>Nicht verbunden</Badge>
        )}
      </div>
      <p className="text-sm text-muted">{intro}</p>
      {mismatch ? (
        <p className="text-sm text-danger">
          {shopLive
            ? `Dein Shop ist geöffnet, aber hier stehen Testzugangsdaten – ${label} wird in der Kasse nicht angeboten. Trage die Live-Zugangsdaten ein.`
            : `Dein Shop ist noch im Entwurf und nimmt nur Testbestellungen an. Mit Live-Zugangsdaten wird ${label} erst nach der Eröffnung angeboten.`}
        </p>
      ) : null}
      {form}
      {account ? (
        <form action={removeOnlineAction}>
          <input type="hidden" name="provider" value={provider} />
          <ConfirmButton
            variant="secondary"
            question={`${label} wirklich trennen? Die Kasse bietet ${label} dann nicht mehr an.`}
          >
            {label} trennen
          </ConfirmButton>
        </form>
      ) : null}
      <p className="text-xs text-muted">
        Abos laufen vorerst nur über Mollie oder Vorkasse – {label} wird bei Abos im Warenkorb nicht
        angeboten. Erstattet wird beim Storno einer bezahlten Bestellung automatisch.
      </p>
    </Card>
  );
}
