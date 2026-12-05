import {
  finishJob,
  formatDeliveryDate,
  getCancellationMailContext,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { sendMail } from "../mail";
import { shopUrl } from "../urls";
import { render } from "./order-mail";

/*
 * Mails zur Kündigung über den Kündigungsbutton (§ 312k Abs. 4 BGB): Eingangsbestätigung mit
 * Inhalt, Datum und Uhrzeit sowie dem Zeitpunkt, zu dem das Abo endet – und ein Hinweis an den
 * Händler, der unklare Kündigungen selbst prüft.
 */

type Context = NonNullable<Awaited<ReturnType<typeof getCancellationMailContext>>>;

function received(at: Date): string {
  return at.toLocaleString("de-DE", {
    dateStyle: "long",
    timeStyle: "medium",
    timeZone: "Europe/Berlin",
  });
}

function contentLines({ cancellation }: Context): [string, string][] {
  return [
    ["Name", cancellation.name],
    ["Vertrag", cancellation.contract],
    ["E-Mail", cancellation.email],
    ["Art", cancellation.kind === "ordinary" ? "ordentlich" : "außerordentlich"],
    ...(cancellation.reason ? [["Grund", cancellation.reason] as [string, string]] : []),
    [
      "Zeitpunkt",
      cancellation.effectiveDate
        ? new Date(`${cancellation.effectiveDate}T12:00:00Z`).toLocaleDateString("de-DE", {
            dateStyle: "long",
          })
        : "nächstmöglicher Zeitpunkt",
    ],
    ["Eingang", `${received(cancellation.receivedAt)} Uhr`],
  ];
}

/** Wann das Abo endet – nur, wenn die Kündigung sofort wirksam wurde */
function endText({ cancellation, contract }: Context): string | null {
  if (!cancellation.applied || !contract || contract.endsAfterDelivery === null) return null;
  if (contract.endsAfterDelivery <= contract.deliveries || !contract.nextAt) {
    return `Dein Abo ${contract.number} ist gekündigt. Es folgt keine weitere Lieferung und keine Abbuchung.`;
  }
  const remaining = contract.endsAfterDelivery - contract.deliveries;
  return `Dein Abo ${contract.number} ist gekündigt und endet wegen der Mindestlaufzeit nach der ${contract.endsAfterDelivery}. Lieferung – noch ${remaining} ${remaining === 1 ? "Lieferung" : "Lieferungen"}, die nächste am ${formatDeliveryDate(contract.nextAt)}.`;
}

async function confirmation(ctx: Context) {
  const { cancellation, shop, company } = ctx;
  await sendMail({
    to: cancellation.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `Eingangsbestätigung: deine Kündigung bei ${shop.name}`,
    ...render(
      "Deine Kündigung ist eingegangen",
      [
        `Wir haben deine Kündigung am ${received(cancellation.receivedAt)} Uhr erhalten.`,
        endText(ctx) ??
          "Wir prüfen sie und melden uns mit dem Zeitpunkt, zu dem dein Vertrag endet.",
        "Deine Erklärung:",
      ],
      contentLines(ctx),
    ),
  });
}

async function notification(ctx: Context) {
  const { cancellation, contract, company, ownerEmail } = ctx;
  const to = company?.email ?? ownerEmail;
  if (!to) return;
  await sendMail({
    to,
    replyTo: cancellation.email,
    subject: `Kündigung eingegangen${contract ? ` – Abo ${contract.number}` : ""}`,
    ...render(
      "Kündigung über den Kündigungsbutton",
      [
        cancellation.applied && contract
          ? `Das Abo ${contract.number} ist gekündigt (nach Lieferung ${contract.endsAfterDelivery}). Es ist nichts weiter zu tun.`
          : contract
            ? `Die Kündigung passt zu Abo ${contract.number}, ist aber außerordentlich oder zu einem Datum – bitte prüfen und dem Kunden das Vertragsende mitteilen.`
            : "Die Angaben passen zu keinem Abo (Nummer und E-Mail). Bitte prüfen und dem Kunden das Vertragsende mitteilen.",
      ],
      contentLines(ctx),
    ),
  });
}

/** Händler hat eine Kündigung geprüft (S5): übernommen mit Vertragsende oder abgelehnt mit Grund */
async function decided(ctx: Context) {
  const { cancellation, contract, shop, company } = ctx;
  const accepted = cancellation.decision === "accepted";
  const end =
    accepted && contract
      ? contract.nextAt &&
        contract.endsAfterDelivery !== null &&
        contract.endsAfterDelivery > contract.deliveries
        ? `Dein Abo ${contract.number} endet nach der ${contract.endsAfterDelivery}. Lieferung; die nächste kommt am ${formatDeliveryDate(contract.nextAt)}.`
        : `Dein Abo ${contract.number} ist beendet. Es folgt keine weitere Lieferung und keine Abbuchung.`
      : null;
  await sendMail({
    to: cancellation.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: accepted
      ? `Deine Kündigung bei ${shop.name} ist bestätigt`
      : `Zu deiner Kündigung bei ${shop.name}`,
    ...render(
      accepted ? "Kündigung bestätigt" : "Zu deiner Kündigung",
      [
        `Deine Kündigung vom ${received(cancellation.receivedAt)} Uhr haben wir geprüft.`,
        accepted
          ? (end ?? "Wir haben sie übernommen.")
          : `Wir konnten sie so nicht übernehmen: ${cancellation.decisionNote ?? ""}`,
        accepted
          ? ""
          : `Eine ordentliche Kündigung zum nächstmöglichen Termin geht jederzeit unter ${shopUrl(shop.slug)}/kuendigen. Bei Fragen antworte einfach auf diese Mail.`,
        "Deine Erklärung:",
      ].filter(Boolean),
      contentLines(ctx),
    ),
  });
}

export async function sendCancellationMail(job: ClaimedJob): Promise<void> {
  const { template, cancellationId } = job.payload as { template: string; cancellationId: string };
  const ctx = await withTenant(db, job.tenantId, (tx) =>
    getCancellationMailContext(tx, cancellationId),
  );
  if (ctx) {
    if (template === "cancellation_confirmation") await confirmation(ctx);
    else if (template === "cancellation_notification") await notification(ctx);
    else if (template === "subscription_cancellation_decided") await decided(ctx);
    else throw new Error(`Unbekannte Mail-Vorlage ${template}`);
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, { status: "done", result: { template } }),
  );
}
