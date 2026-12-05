import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, ExternalLink } from "lucide-react";
import { listAcceptances, missingAcceptances } from "@wawisys/db";
import { LEGAL_URLS, LEGAL_VERSIONS, OPERATOR, versionLabel } from "@wawisys/legal";
import { Alert, Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Rechtliches" };

const DOCUMENTS: Record<string, string> = {
  terms: "AGB",
  dpa: "Auftragsverarbeitungsvertrag (AVV)",
};

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(d);

/** Textbaustein für die Datenschutzerklärung des eigenen Shops */
const PRIVACY_SNIPPET = `Hosting und Shopsoftware: Unser Shop läuft auf wawisys, einem Dienst der ${OPERATOR.name}, ${OPERATOR.anschrift.join(", ")}. wawisys verarbeitet die Daten, die Sie im Shop eingeben (z. B. Bestellungen und Adressen), in unserem Auftrag nach Art. 28 DSGVO auf Servern in Deutschland. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung) bzw. lit. f DSGVO (unser berechtigtes Interesse an einem sicheren und effizienten Betrieb des Shops).`;

/**
 * Einstellungen → Rechtliches: Stand von AGB und AVV, eigene Zustimmungen, AVV als PDF und ein
 * Textbaustein für die eigene Datenschutzerklärung. Nur Inhaber (Vertragspartner, billing:write).
 */
export default async function LegalSettingsPage() {
  if (env.SELF_HOSTED) notFound();
  const { session } = await requirePermission("billing:write");
  const [accepted, missing] = await Promise.all([
    listAcceptances(db, session.user.id),
    missingAcceptances(db, session.user.id, LEGAL_VERSIONS),
  ]);

  return (
    <>
      <PageHeader title="Rechtliches" />
      <div className="space-y-6">
        {missing.length > 0 ? (
          <Card className="space-y-3">
            <Alert tone="info">
              Bitte bestätige den aktuellen Stand der AGB und des Auftragsverarbeitungsvertrags.
            </Alert>
            <AcceptForm />
          </Card>
        ) : null}

        <Card className="space-y-4">
          <h2 className="font-medium">Verträge mit wawisys</h2>
          <ul className="divide-y divide-border">
            {Object.entries(DOCUMENTS).map(([key, label]) => {
              const version = LEGAL_VERSIONS[key as keyof typeof LEGAL_VERSIONS];
              const mine = accepted.find((a) => a.document === key && a.version === version);
              return (
                <li key={key} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{label}</p>
                    <p className="text-muted">
                      Stand {versionLabel(version)}
                      {mine ? ` · von dir bestätigt am ${when(mine.acceptedAt)}` : ""}
                    </p>
                  </div>
                  {mine ? (
                    <Badge tone="brand">Bestätigt</Badge>
                  ) : (
                    <Badge tone="warning">Offen</Badge>
                  )}
                  <a
                    href={key === "terms" ? LEGAL_URLS.terms : LEGAL_URLS.dpa}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonClass("secondary")}
                  >
                    Lesen
                    <ExternalLink aria-hidden className="size-4" />
                  </a>
                </li>
              );
            })}
          </ul>
          <a href="/einstellungen/rechtliches/avv.pdf" className={buttonClass("primary")}>
            <Download aria-hidden className="size-4" />
            AVV als PDF mit deinen Firmendaten
          </a>
          <p className="text-sm text-muted">
            Wer in unserem Auftrag mitarbeitet, steht unter{" "}
            <a
              href={LEGAL_URLS.subprocessors}
              className="underline"
              target="_blank"
              rel="noreferrer"
            >
              Unterauftragsverarbeiter
            </a>
            . Änderungen kündigen wir dir mindestens 30 Tage vorher per E-Mail an.
          </p>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">Baustein für die Datenschutzerklärung deines Shops</h2>
          <p className="text-sm text-muted">
            Deine Kunden müssen erfahren, dass ihre Daten bei wawisys liegen. Übernimm den Absatz
            unter Einstellungen → Rechtstexte in deine Datenschutzerklärung und passe ihn an.
          </p>
          <textarea
            readOnly
            rows={6}
            value={PRIVACY_SNIPPET}
            aria-label="Textbaustein Hosting und Shopsoftware"
            className="w-full rounded-control border border-border bg-bg p-3 text-sm"
          />
        </Card>
      </div>
    </>
  );
}
