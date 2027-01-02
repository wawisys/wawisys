import {
  automatContact,
  purchaseNumber,
  PurchaseError,
  recordReorderSend,
  reorderTenants,
  runReorder,
  withTenant,
  type ReorderRun,
} from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { escapeHtml, sendMail } from "../mail";
import { sendPurchaseOrder } from "../purchase-orders";

/*
 * KI Automat – Nachbestellen (Sprint M21): Prüfung des Tages, danach Bestellungen mit „Sofort
 * senden“ verschicken. Scheitert eine Mail, bleibt die Bestellung als Entwurf stehen. Wartet etwas
 * auf Freigabe oder ging etwas schief, bekommt die Firma eine Nachricht.
 */

export interface ReorderOutcome {
  created: number;
  sent: string[];
  waiting: string[];
  failed: string[];
}

export async function executeReorder(
  tenantId: string,
  tenantName: string,
  options: { now?: Date; force?: boolean } = {},
): Promise<ReorderOutcome | null> {
  const run: ReorderRun | null = await withTenant(db, tenantId, (tx) =>
    runReorder(tx, tenantId, options),
  );
  if (!run) return null;
  const outcome: ReorderOutcome = {
    created: run.orders.length,
    sent: [],
    waiting: [],
    failed: [...run.problems],
  };
  for (const order of run.orders) {
    const label = `${purchaseNumber(order.number)} bei ${order.supplierName}`;
    if (!order.send) {
      outcome.waiting.push(label);
      continue;
    }
    let result: { to: string } | { error: string };
    try {
      result = { to: await sendPurchaseOrder(tenantId, tenantName, order.id) };
      outcome.sent.push(label);
    } catch (error) {
      if (!(error instanceof PurchaseError))
        console.error("[nachbestellen] Versand:", error instanceof Error ? error.message : error);
      const message =
        error instanceof PurchaseError ? error.message : "Die Mail ließ sich nicht verschicken.";
      result = { error: message };
      outcome.failed.push(`${label}: ${message}`);
    }
    await withTenant(db, tenantId, (tx) => recordReorderSend(tx, tenantId, order, result));
  }
  return outcome;
}

/** Nachricht an die Firma; null, wenn es nichts zu tun gibt (Kopien der Bestellungen kommen eh) */
export function reorderNotice(o: ReorderOutcome): { subject: string; text: string } | null {
  if (o.waiting.length + o.failed.length === 0) return null;
  const list = (title: string, items: string[]) =>
    items.length > 0 ? [`${title}\n${items.map((i) => `- ${i}`).join("\n")}`] : [];
  return {
    subject:
      o.failed.length > 0
        ? "Nachbestellen: bitte prüfen"
        : o.waiting.length === 1
          ? "Nachbestellen: eine Bestellung wartet auf deine Freigabe"
          : `Nachbestellen: ${o.waiting.length} Bestellungen warten auf deine Freigabe`,
    text: [
      ...list("Wartet auf deine Freigabe:", o.waiting),
      ...list("Hat nicht geklappt:", o.failed),
      ...list("Schon verschickt:", o.sent),
    ].join("\n\n"),
  };
}

/** Worker, alle paar Minuten: jede Firma höchstens einmal am Tag. Gibt die Zahl neuer Bestellungen. */
export async function runReorders(now = new Date()): Promise<number> {
  let created = 0;
  for (const tenant of await reorderTenants(db)) {
    try {
      const outcome = await executeReorder(tenant.id, tenant.name, { now });
      if (!outcome) continue;
      created += outcome.created;
      const notice = reorderNotice(outcome);
      const contact = notice ? await withTenant(db, tenant.id, (tx) => automatContact(tx)) : null;
      if (!notice || !contact?.to) continue;
      const link = `${env.APP_URL}/automat/nachbestellen`;
      await sendMail({
        to: contact.to,
        subject: notice.subject,
        text: `${notice.text}\n\nAnsehen: ${link}`,
        html: `<p>${escapeHtml(notice.text).replace(/\n/g, "<br>")}</p><p><a href="${link}">Nachbestellen öffnen</a></p>`,
      });
    } catch (error) {
      console.error(
        `[nachbestellen] Lauf für ${tenant.id} fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return created;
}
