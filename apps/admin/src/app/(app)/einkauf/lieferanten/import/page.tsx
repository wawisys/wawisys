import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { SupplierImportForm } from "./form";

export const metadata: Metadata = { title: "Lieferanten importieren" };

export default async function SupplierImportPage() {
  await requirePermission("purchasing:write");
  return (
    <>
      <PageHeader title="Lieferanten importieren">
        <Link href="/einkauf/lieferanten" className={buttonClass("secondary")}>
          Zu den Lieferanten
        </Link>
      </PageHeader>
      <div className="space-y-6">
        <Card className="space-y-3">
          <p className="text-sm">
            Lade eine CSV- oder Excel-Datei mit deinen Lieferanten hoch, je Zeile einer. Im nächsten
            Schritt ordnest du die Spalten zu und siehst im Probelauf, was neu angelegt und was
            ergänzt wird – bevor etwas gespeichert wird.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Pflicht ist nur der Name; Groß- und Kleinschreibung zählt nicht.</li>
            <li>
              Gibt es den Lieferanten schon, überschreiben gefüllte Zellen seine Angaben; leere
              Zellen lassen sie stehen.
            </li>
            <li>
              Zeilen mit Fehlern werden ausgelassen und mit Grund genannt, der Rest kommt rein.
            </li>
            <li>
              Artikel, Einkaufspreise und Lieferanten-Artikelnummern kommen über den Artikel-Import.
            </li>
          </ul>
        </Card>
        <SupplierImportForm />
      </div>
    </>
  );
}
