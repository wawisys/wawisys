import type { Metadata } from "next";
import Link from "next/link";
import {
  getLegalPages,
  getPaymentAccount,
  imprintLines,
  LEGAL_MIN_LENGTH,
  schema,
  withdrawalTemplate,
  withTenant,
  WITHDRAW_PATH,
} from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { LegalEditor } from "./legal-editor";

export const metadata: Metadata = { title: "Rechtstexte" };

function Status({ text }: { text: string }) {
  const filled = text.trim().length >= LEGAL_MIN_LENGTH;
  return (
    <span className={filled ? "text-sm text-success" : "text-sm text-muted"}>
      {filled ? "befüllt" : "noch leer"}
    </span>
  );
}

export default async function LegalPagesPage() {
  const { tenant } = await requirePermission("settings:write");
  const { pages, company, shop, mollie } = await withTenant(db, tenant.tenantId, async (tx) => {
    const [company] = await tx.select().from(schema.companyProfiles);
    const [shop] = await tx.select().from(schema.shops);
    return {
      pages: await getLegalPages(tx),
      company: company ?? null,
      shop,
      mollie: await getPaymentAccount(tx, "mollie"),
    };
  });
  const base = shop ? shopUrl(shop.slug) : "";
  const legalCompany = company ?? {
    legalName: tenant.name,
    street: null,
    postalCode: null,
    city: null,
    country: "DE",
    email: null,
    phone: null,
    vatId: null,
    taxNumber: null,
  };

  return (
    <>
      <PageHeader title="Rechtstexte" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Diese Seiten stehen im Fuß jeder Shop-Seite. Ohne AGB, Widerrufsbelehrung und
          Datenschutzerklärung lässt sich der Shop nicht eröffnen. wawisys liefert keine
          Rechtsberatung – lass die Texte prüfen oder nutze einen Rechtstexte-Dienst (z. B.
          Händlerbund, IT-Recht Kanzlei, Trusted Shops), der sie aktuell hält.
        </p>

        <Card id="imprint" className="space-y-3">
          <h2 className="font-medium">Impressum</h2>
          <p className="text-sm text-muted">
            Kommt automatisch aus dem{" "}
            <Link href="/einstellungen/firma" className="font-medium text-brand underline">
              Firmenprofil
            </Link>
            :
          </p>
          <pre className="whitespace-pre-wrap rounded-control bg-surface-2 p-3 font-sans text-sm">
            {imprintLines(legalCompany).join("\n")}
          </pre>
          <p className="text-sm text-muted">
            Ergänzungen, je nach Rechtsform: Vertretungsberechtigte, Registergericht und -nummer,
            Aufsichtsbehörde, Angaben zur Verbraucherstreitbeilegung.
          </p>
          <LegalEditor
            kind="imprint"
            initial={pages.imprint}
            rows={6}
            placeholder={"Vertreten durch: …\nRegistergericht: Amtsgericht …, HRB …"}
          />
        </Card>

        <Card id="terms" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-medium">AGB</h2>
            <Status text={pages.terms} />
          </div>
          <LegalEditor kind="terms" initial={pages.terms} minLength={LEGAL_MIN_LENGTH} />
        </Card>

        <Card id="withdrawal" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-medium">Widerrufsbelehrung</h2>
            <Status text={pages.withdrawal} />
          </div>
          <p className="text-sm text-muted">
            Das gesetzliche Muster für Warenlieferungen lässt sich mit deinen Firmendaten einsetzen
            – einschließlich des Hinweises auf die Widerrufsfunktion „Vertrag widerrufen“ (Pflicht
            seit 19.06.2026, im Shop unter <span className="font-mono">/{WITHDRAW_PATH}</span>).
            Varianten (z. B. wer die Rücksendekosten trägt) bitte prüfen.
          </p>
          <LegalEditor
            kind="withdrawal"
            initial={pages.withdrawal}
            minLength={LEGAL_MIN_LENGTH}
            template={{
              label: "Gesetzliches Muster einsetzen",
              text: withdrawalTemplate(legalCompany, `${base}/${WITHDRAW_PATH}`),
            }}
          />
        </Card>

        <Card id="privacy" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-medium">Datenschutzerklärung</h2>
            <Status text={pages.privacy} />
          </div>
          <details className="rounded-control bg-surface-2 p-3 text-sm">
            <summary className="cursor-pointer font-medium">
              Was der Shop technisch tut (für deinen Text oder Generator)
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
              <li>Hosting: mittwald CM Service GmbH & Co. KG, Espelkamp (Deutschland).</li>
              <li>
                Ein technisch notwendiges Cookie für den Warenkorb (zufällige ID, 30 Tage). Kein
                Tracking, keine Analyse, kein Cookie-Banner nötig.
              </li>
              <li>
                Bestellungen: Name, Anschrift, E-Mail, optional Telefon; Speicherung für Vertrag,
                Rechnung und Aufbewahrungspflichten (10 Jahre für Rechnungen).
              </li>
              <li>
                Mails (Bestellbestätigung, Versand, Rechnung) über den Mailserver von mittwald.
              </li>
              {mollie ? (
                <li>
                  Zahlung über Mollie B.V., Amsterdam: Weiterleitung zur Bezahlseite von Mollie.
                </li>
              ) : null}
              <li>Schriften und Bilder werden vom eigenen Server geladen, keine Drittanbieter.</li>
            </ul>
          </details>
          <LegalEditor kind="privacy" initial={pages.privacy} minLength={LEGAL_MIN_LENGTH} />
        </Card>

        <Card className="space-y-2">
          <h2 className="font-medium">Gesetzliche Gewährleistung</h2>
          <p className="text-sm text-muted">
            Die EU-Mitteilung (Pflicht seit 27.09.2026) zeigt der Shop automatisch: an jedem Artikel
            mit Versand, in der Kasse, in der Fußzeile und als Anhang der Bestellbestätigung. Der
            Inhalt ist vorgeschrieben und lässt sich nicht ändern.
          </p>
        </Card>

        <Card className="space-y-2">
          <h2 className="font-medium">Versand & Zahlung</h2>
          <p className="text-sm text-muted">
            Entsteht automatisch aus{" "}
            <Link href="/einstellungen/versand" className="font-medium text-brand underline">
              Versandzonen
            </Link>{" "}
            und{" "}
            <Link href="/einstellungen/zahlung" className="font-medium text-brand underline">
              Zahlarten
            </Link>
            .
          </p>
        </Card>
      </div>
    </>
  );
}
