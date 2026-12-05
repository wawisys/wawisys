import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  describeDiscount,
  describeSchedule,
  getCancelReasons,
  getPaymentAccount,
  getSubscriptionSettings,
  missingMollieScopes,
  listSellingPlans,
  withTenant,
  countDemoSubscriptions,
  schema,
} from "@wawisys/db";
import { Alert, Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { MOLLIE_SCOPES } from "@/lib/mollie";
import { requirePermission } from "@/lib/session";
import { ConfirmButton } from "@/components/confirm-button";
import { createDemoAction, removeDemoAction } from "./actions";
import { SettingsForm } from "./forms";
import { ReasonsForm } from "./reasons-form";

export const metadata: Metadata = { title: "Abos" };

export default async function SubscriptionSettingsPage() {
  const { tenant } = await requirePermission("subscriptions:write");
  const { settings, plans, mollie, draft, demos, reasons } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      // Demo-Abos zum Vorstellen gibt es nur im Entwurf (Sprint S5)
      draft:
        (await tx.select({ status: schema.shops.status }).from(schema.shops).limit(1))[0]
          ?.status !== "live",
      demos: await countDemoSubscriptions(tx),
      settings: await getSubscriptionSettings(tx),
      reasons: await getCancelReasons(tx),
      plans: await listSellingPlans(tx),
      mollie: await getPaymentAccount(tx, "mollie"),
    }),
  );
  const hasMollie = mollie !== null;
  // Mollie Connect ohne die Freigaben für Kunden und Mandate: Abbuchungen gingen nicht
  const needsReconnect = missingMollieScopes(mollie, MOLLIE_SCOPES).length > 0;
  return (
    <>
      <PageHeader title="Abos">
        <Link
          href="/einstellungen/abos/mails"
          className={buttonClass("secondary", "w-full sm:w-auto")}
        >
          Abo-Mails
        </Link>
        <Link href="/einstellungen/abos/neu" className={buttonClass("primary", "w-full sm:w-auto")}>
          Neuer Abo-Plan
        </Link>
      </PageHeader>
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Kunden kaufen Artikel im Abo und bekommen sie regelmäßig – jede Lieferung wird eine
          normale Bestellung mit Rechnung und Lagerbuchung. Abos sind in jedem Tarif kostenlos.
        </p>
        {needsReconnect ? (
          <Alert tone="info">
            Für Abbuchungen braucht wawisys bei Mollie die Freigabe für Kunden und Mandate.{" "}
            <Link
              href="/einstellungen/zahlung"
              className="font-medium underline underline-offset-2"
            >
              Unter Zahlung erneut mit Mollie verbinden
            </Link>
          </Alert>
        ) : null}
        <Card>
          <SettingsForm
            enabled={settings.enabled}
            invoiceMode={settings.invoiceMode}
            customerActions={settings.customerActions}
            reminderDays={settings.reminderDays}
            outOfStock={settings.outOfStock}
            retryDays={settings.retryDays}
            afterFailure={settings.afterFailure}
            invoiceReminderDays={settings.invoiceReminderDays}
            maxPauseDays={settings.maxPauseDays}
            maxRescheduleDays={settings.maxRescheduleDays}
            hasMollie={hasMollie}
          />
        </Card>
        <Card className="space-y-2">
          <h2 className="font-medium">Kündigungsgründe und Angebote</h2>
          <p className="text-sm text-muted">
            Kündigt ein Kunde im Kundenportal, wählt er einen Grund. Passt dazu ein Angebot, zeigen
            wir es ihm – „Nein danke, jetzt kündigen“ steht gleich daneben.
          </p>
          <ReasonsForm reasons={reasons} />
        </Card>
        <section className="space-y-3">
          <h2 className="font-medium">Abo-Pläne</h2>
          {plans.length === 0 ? (
            <Card>
              <p className="text-sm text-muted">
                Noch kein Abo-Plan. Ein Plan legt Intervall, Rabatt und Laufzeit fest und gilt für
                die Artikel oder Kategorien, die du ihm zuordnest.
              </p>
            </Card>
          ) : (
            <Card className="p-0 sm:p-0">
              <ul className="divide-y divide-border">
                {plans.map((plan) => (
                  <li key={plan.id}>
                    <Link
                      href={`/einstellungen/abos/${plan.id}`}
                      className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{plan.name}</p>
                        <p className="text-sm text-muted">
                          {describeSchedule(plan)} · {describeDiscount(plan.discount)}
                          {plan.discountSteps.length > 0 ? " · gestaffelt" : ""} ·{" "}
                          {plan.assignments === 1
                            ? "1 Zuordnung"
                            : `${plan.assignments} Zuordnungen`}
                        </p>
                      </div>
                      {plan.active ? null : <Badge>inaktiv</Badge>}
                      <ChevronRight className="size-5 text-muted" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
        {draft ? (
          <Card className="space-y-3">
            <h2 className="font-medium">Demo-Abos zum Vorstellen</h2>
            <p className="text-sm text-muted">
              Legt 50 Abos mit erfundenen Kunden auf deine Abo-Artikel an – mit Terminen in den
              nächsten 30 Tagen, ein paar pausiert oder beendet. So sind Liste, Zahlungskalender und
              Bestandsprognose gefüllt. Es gehen keine Mails raus; die Lieferungen werden als
              Testbestellungen angelegt. Nur solange der Shop im Entwurf ist.
            </p>
            {demos > 0 ? (
              <form action={removeDemoAction} className="flex flex-wrap items-center gap-3">
                <p className="text-sm">{demos} Demo-Abos vorhanden.</p>
                <ConfirmButton
                  variant="secondary"
                  question="Alle Demo-Abos entfernen? Offene Testbestellungen dazu werden storniert, der Bestand kommt zurück."
                >
                  Demo-Abos entfernen
                </ConfirmButton>
              </form>
            ) : (
              <form action={createDemoAction}>
                <ConfirmButton
                  variant="secondary"
                  question="50 Demo-Abos anlegen? Sie lassen sich hier jederzeit wieder entfernen."
                >
                  Demo-Abos anlegen
                </ConfirmButton>
              </form>
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}
