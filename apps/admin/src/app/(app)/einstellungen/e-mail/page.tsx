import type { Metadata } from "next";
import { getMailServer, withTenant, type MailServerChecks } from "@wawisys/db";
import { MAIL_PER_HOUR, mailDomain } from "@wawisys/db/mail-server";
import { Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { deleteMailServerAction } from "./actions";
import { CheckButton, MailServerForm } from "./mail-server-form";

export const metadata: Metadata = { title: "E-Mail-Versand" };

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(d);

const CHECKS: { key: keyof MailServerChecks; label: string }[] = [
  { key: "smtp", label: "Anmeldung am Server" },
  { key: "testMail", label: "Testmail an dich" },
  { key: "spf", label: "SPF (Wer darf für die Domain senden?)" },
  { key: "dkim", label: "DKIM (Signatur der Mails)" },
  { key: "dmarc", label: "DMARC (Regel für fremde Absender)" },
];

export default async function MailServerPage() {
  const { tenant } = await requirePermission("settings:write");
  const server = await withTenant(db, tenant.tenantId, (tx) => getMailServer(tx));
  const domain = server ? mailDomain(server.fromAddress) : null;
  const checks = server?.checks ?? {};

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="E-Mail-Versand">
        {server?.verifiedAt ? (
          <Badge tone="brand">Eigener Server geprüft</Badge>
        ) : server ? (
          <Badge tone="warning">Noch nicht geprüft</Badge>
        ) : (
          <Badge>Standard von wawisys</Badge>
        )}
      </PageHeader>

      <Card className="space-y-3">
        <p>
          Newsletter und die Angebotsmail des KI Automat kommen am besten von deiner eigenen Domain:
          Kundinnen und Kunden sehen deinen Absender, und Postfächer vertrauen Mails, die per SPF,
          DKIM und DMARC zu deiner Domain passen. Trag hier den SMTP-Zugang deines Postfachs ein (z.
          B. IONOS, Strato, mittwald, Google Workspace).
        </p>
        <p className="text-sm text-muted">
          Bestellbestätigungen und Rechnungen gehen weiter über den Standard von wawisys. Ohne
          geprüften eigenen Server versendet wawisys Newsletter über den Standard, die Angebotsmail
          aber nicht.
        </p>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Zugang</h2>
        <MailServerForm
          initial={{
            host: server?.host ?? "",
            port: server?.port ?? 587,
            username: server?.username ?? "",
            hasPassword: !!server,
            fromName: server?.fromName ?? "",
            fromAddress: server?.fromAddress ?? "",
            dkimSelector: server?.dkimSelector ?? "default",
            perHour: server?.perHour ?? MAIL_PER_HOUR.default,
          }}
        />
      </Card>

      {server ? (
        <Card className="space-y-4" data-mail-checks="">
          <div>
            <h2 className="text-lg font-semibold">Prüfung</h2>
            <p className="text-sm text-muted">
              {server.checkedAt
                ? `Zuletzt geprüft ${when(server.checkedAt)}.`
                : "Noch nicht geprüft."}{" "}
              Die DNS-Einträge legst du bei deinem Domain-Anbieter an
              {domain ? ` (Domain ${domain})` : ""}; Änderungen brauchen oft einige Minuten.
            </p>
          </div>
          <ul className="space-y-2">
            {CHECKS.map(({ key, label }) => {
              const c = checks[key];
              return (
                <li key={key} className="flex gap-3" data-check={key}>
                  <Badge tone={!c ? "neutral" : c.ok ? "brand" : "danger"}>
                    {!c ? "offen" : c.ok ? "ok" : "fehlt"}
                  </Badge>
                  <div>
                    <p className="font-medium">{label}</p>
                    {c ? <p className="text-sm text-muted">{c.message}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <CheckButton />
        </Card>
      ) : null}

      {server ? (
        <form action={deleteMailServerAction}>
          <ConfirmButton
            variant="secondary"
            question="Zugang löschen? Newsletter gehen dann über den Standard, die Angebotsmail nicht mehr."
          >
            Zugang löschen
          </ConfirmButton>
        </form>
      ) : null}
    </div>
  );
}
