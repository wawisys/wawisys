import type { Metadata } from "next";
import Link from "next/link";
import {
  getMailServer,
  latestCampaign,
  offerMailFailures,
  offerMailFor,
  offerMailRecipients,
  withTenant,
} from "@wawisys/db";
import { Alert, Badge, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { offerMailPreview } from "@/lib/automat/offer-mail";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { OfferMailForms, StopOfferMailForm } from "../forms";
import { AutomatTabs } from "../tabs";

/*
 * KI Automat (Sprint 5) – Angebotsmail: Vorschau mit dem Preis von heute, Testmail, Senden an die
 * Abonnenten über den eigenen Mailserver, Versandprotokoll. Höchstens eine Werbemail des
 * Automaten je Woche und Empfänger; wer in den letzten 180 Tagen nicht erreichbar war, bekommt
 * keine.
 */

export const metadata: Metadata = { title: "E-Mail – KI Automat" };

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(d);

export default async function AutomatMailPage() {
  const context = await requirePermission("automations:approve");
  const data = await withTenant(db, context.tenant.tenantId, async (tx) => {
    const campaign = await latestCampaign(tx);
    const mail = campaign ? await offerMailFor(tx, campaign.id) : null;
    return {
      campaign,
      mail,
      failures: mail ? await offerMailFailures(tx, mail.id) : [],
      server: await getMailServer(tx),
      recipients: await offerMailRecipients(tx),
      preview: campaign ? await offerMailPreview(tx, campaign) : null,
    };
  });
  const { campaign, mail, failures, server, recipients, preview } = data;
  const verified = !!server?.verifiedAt;

  return (
    <>
      <PageHeader title="KI Automat" />
      <AutomatTabs context={context} current="mail" />
      <div className="space-y-4">
        <Card className="space-y-2">
          <h2 className="font-semibold">Angebotsmail</h2>
          <p className="text-sm text-muted">
            Läuft das Wochenangebot, geht auf Knopfdruck eine Mail an alle bestätigten
            Newsletter-Abonnenten – über deinen eigenen Mailserver, mit dem Preis der Rabattstufe
            von heute. Jede Person bekommt höchstens eine Angebotsmail je Woche; wer in den letzten
            180 Tagen nicht erreichbar war, wird übersprungen. Ist das Angebot vorbei oder hältst du
            den Automaten an, stoppt der Versand.
          </p>
        </Card>

        <Card className="flex flex-wrap items-center justify-between gap-3" data-mail-server="">
          <div>
            <p className="font-medium">Eigener Mailserver</p>
            <p className="text-sm text-muted">
              {verified
                ? `${server!.fromName} <${server!.fromAddress}> über ${server!.host}, bis ${server!.perHour} Mails je Stunde`
                : server
                  ? "Eingetragen, aber noch nicht geprüft – ohne Prüfung keine Angebotsmail."
                  : "Noch nicht eingerichtet – ohne eigenen Server keine Angebotsmail."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Badge tone={verified ? "brand" : "warning"}>
              {verified ? "geprüft" : "nicht geprüft"}
            </Badge>
            <Link
              href="/einstellungen/e-mail"
              className="inline-flex min-h-11 items-center text-sm text-brand underline"
            >
              {server ? "Ändern" : "Einrichten"}
            </Link>
          </div>
        </Card>

        {!campaign || !preview ? (
          <Card>
            <p className="text-sm text-muted">
              Noch kein Angebot – die Mail entsteht mit dem nächsten Lauf (oder mit „Testlauf jetzt“
              in der{" "}
              <Link href="/automat" className="underline">
                Übersicht
              </Link>
              ).
            </p>
          </Card>
        ) : (
          <>
            {mail ? (
              <Card className="space-y-3" data-offer-mail={mail.status}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">Versand {campaign.periodKey}</h2>
                  <Badge
                    tone={
                      mail.status === "sending"
                        ? "info"
                        : mail.status === "sent"
                          ? "brand"
                          : "warning"
                    }
                  >
                    {mail.status === "sending"
                      ? "läuft"
                      : mail.status === "sent"
                        ? "fertig"
                        : "gestoppt"}
                  </Badge>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-muted">Verschickt</dt>
                    <dd className="text-lg font-semibold">{mail.stats.sent}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Offen</dt>
                    <dd className="text-lg font-semibold">{mail.stats.queued}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Fehler</dt>
                    <dd className="text-lg font-semibold">{mail.stats.failed}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Übersprungen</dt>
                    <dd className="text-lg font-semibold">{mail.stats.skipped}</dd>
                  </div>
                </dl>
                <p className="text-sm text-muted">
                  {mail.startedAt ? `Gestartet ${when(mail.startedAt)}. ` : ""}
                  {mail.finishedAt ? `Beendet ${when(mail.finishedAt)}. ` : ""}
                  {mail.stopReason ? `Grund: ${mail.stopReason}.` : ""}
                </p>
                {failures.length > 0 ? (
                  <details className="text-sm">
                    <summary className="min-h-11 cursor-pointer py-2">
                      Letzte Fehler und Übersprungene ({failures.length})
                    </summary>
                    <ul className="space-y-1">
                      {failures.map((f, i) => (
                        <li key={i}>
                          <span className="font-medium">@{f.domain}</span> – {f.error}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {mail.status === "sending" ? <StopOfferMailForm newsletterId={mail.id} /> : null}
                <p className="text-xs text-muted">
                  Spätere Unzustellbar-Meldungen landen im Postfach deines Mailservers und sind hier
                  nicht zu sehen.
                </p>
              </Card>
            ) : (
              <Card className="space-y-3">
                <h2 className="font-semibold">Senden</h2>
                {!campaign.live ? (
                  <Alert tone="info">
                    Die Mail geht erst, wenn das Angebot im Shop läuft (nach der Freigabe).
                  </Alert>
                ) : null}
                <p className="text-sm">
                  Bekäme jetzt: <span className="font-semibold">{recipients}</span> Abonnenten.
                </p>
                <OfferMailForms
                  campaignId={campaign.id}
                  canSend={campaign.live && verified}
                  recipients={recipients}
                />
              </Card>
            )}

            <Card className="space-y-2">
              <h2 className="font-semibold">Vorschau</h2>
              <p className="text-sm">
                <span className="text-muted">Betreff:</span> {preview.subject}
              </p>
              <iframe
                title="Vorschau der Angebotsmail"
                srcDoc={preview.html}
                sandbox=""
                className="h-[640px] w-full rounded-control border border-border bg-surface"
              />
            </Card>
          </>
        )}
      </div>
    </>
  );
}
