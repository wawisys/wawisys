import { finishJob, getWithdrawalMailContext, withTenant, type ClaimedJob } from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { sendMail } from "../mail";
import { render } from "./order-mail";

/*
 * Mails zum Widerruf über die Widerrufsfunktion. Die Eingangsbestätigung an den Kunden ist
 * Pflicht (§ 356a Abs. 4 BGB): Inhalt der Erklärung, Datum und Uhrzeit des Eingangs – ohne zu
 * behaupten, der Widerruf sei schon geprüft.
 */

type Context = NonNullable<Awaited<ReturnType<typeof getWithdrawalMailContext>>>;

function received(at: Date): string {
  return at.toLocaleString("de-DE", {
    dateStyle: "long",
    timeStyle: "medium",
    timeZone: "Europe/Berlin",
  });
}

function contentLines({ withdrawal }: Context): [string, string][] {
  return [
    ["Name", withdrawal.name],
    ["Vertrag", withdrawal.contract],
    ["E-Mail", withdrawal.email],
    ...(withdrawal.details ? [["Angaben", withdrawal.details] as [string, string]] : []),
    ["Eingang", `${received(withdrawal.receivedAt)} Uhr`],
  ];
}

async function confirmation(ctx: Context) {
  const { withdrawal, shop, company } = ctx;
  await sendMail({
    to: withdrawal.email,
    fromName: shop.name,
    replyTo: company?.email ?? undefined,
    subject: `Eingangsbestätigung: dein Widerruf bei ${shop.name}`,
    ...render(
      "Dein Widerruf ist eingegangen",
      [
        `Wir haben deine Widerrufserklärung am ${received(withdrawal.receivedAt)} Uhr erhalten. Dies ist die Bestätigung über den Eingang; die Prüfung des Widerrufs steht noch aus.`,
        "Deine Erklärung:",
      ],
      contentLines(ctx),
    ),
  });
}

async function notification(ctx: Context) {
  const { withdrawal, company, order, ownerEmail } = ctx;
  const to = company?.email ?? ownerEmail;
  if (!to) return;
  await sendMail({
    to,
    replyTo: withdrawal.email,
    subject: `Widerruf eingegangen${order ? ` – Bestellung ${order.number}` : ""}`,
    ...render(
      "Widerruf über die Widerrufsfunktion",
      [
        order
          ? `Der Widerruf passt zu Bestellung ${order.number}. Bitte prüfen und erstatten (Bestellung im Admin öffnen).`
          : "Die Angaben passen zu keiner Bestellung (Nummer und E-Mail). Bitte prüfen und ggf. beim Kunden nachfragen.",
      ],
      contentLines(ctx),
      order
        ? { label: "Bestellung öffnen", url: `${env.APP_URL}/bestellungen/${order.id}` }
        : undefined,
    ),
  });
}

export async function sendWithdrawalMail(job: ClaimedJob): Promise<void> {
  const { template, withdrawalId } = job.payload as { template: string; withdrawalId: string };
  const ctx = await withTenant(db, job.tenantId, (tx) =>
    getWithdrawalMailContext(tx, withdrawalId),
  );
  if (ctx) {
    if (template === "withdrawal_confirmation") await confirmation(ctx);
    else if (template === "withdrawal_notification") await notification(ctx);
    else throw new Error(`Unbekannte Mail-Vorlage ${template}`);
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, { status: "done", result: { template } }),
  );
}
