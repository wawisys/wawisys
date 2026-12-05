import type { Metadata } from "next";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { UmzugForm } from "./umzug-form";

export const metadata: Metadata = { title: "Abos umziehen" };

/** Abo-Umzug (Sprint S9, Schritt 4): Abos aus Seal, Recharge, Appstle oder Stripe übernehmen */
export default async function UmzugPage() {
  await requirePermission("subscriptions:write");
  return (
    <>
      <PageHeader title="Abos umziehen" />
      <div className="space-y-6">
        <Card className="space-y-2 text-sm">
          <p>
            Übernimm laufende Abos aus deinem bisherigen Abo-System. Jedes Abo behält Inhalt,
            Rhythmus und den Termin der nächsten Lieferung; der Kunde zahlt weiter den Preis aus der
            Datei. Fehlt die Adresse in der Datei, gilt die des Kunden in wawisys.
          </p>
          <p className="text-muted">
            Zahlungsdaten lassen sich nur übernehmen, wenn sie schon bei Mollie liegen (Spalten mit
            cst_… und mdt_…). Alle anderen Kunden bekommen einen Link, um ihre Zahlungsart einmal zu
            hinterlegen – bis dahin kommt zu jeder Lieferung eine Rechnung. Kündige die Abos im
            alten System erst, wenn sie hier angekommen sind, sonst wird doppelt geliefert.
          </p>
        </Card>
        <UmzugForm />
      </div>
    </>
  );
}
