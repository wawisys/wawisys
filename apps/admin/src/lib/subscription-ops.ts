import {
  cancelByMerchant,
  getSubscriptionJson,
  pauseIndefinitely,
  pauseSubscription,
  personBehindToken,
  PortalError,
  resumeSubscription,
  schema,
  skipNextDelivery,
  withTenant,
  eq,
} from "@wawisys/db";
import { db } from "./db";

/*
 * Abo-Aktionen über REST-API und Claude (Sprint S9, Schritt 3) – dieselben Funktionen wie die
 * Knöpfe im Admin, im Namen der Person hinter dem Schlüssel bzw. Connector. Fehler, die der
 * Aufrufer beheben kann, kommen als SubscriptionOpError mit deutscher Meldung.
 */

export type SubscriptionOp =
  | { action: "pause"; until?: Date }
  | { action: "resume"; next?: Date }
  | { action: "skip" }
  | { action: "cancel"; mode: "next" | "now"; reason?: string };

export class SubscriptionOpError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "conflict" | "forbidden",
  ) {
    super(message);
  }
}

export async function runSubscriptionOp(
  tenantId: string,
  tokenId: string,
  contractId: string,
  op: SubscriptionOp,
  now = new Date(),
) {
  return withTenant(db, tenantId, async (tx) => {
    const userId = await personBehindToken(tx, tokenId);
    if (!userId) {
      throw new SubscriptionOpError(
        "Der Schlüssel gehört zu keiner Person mehr. Bitte einen neuen anlegen.",
        "forbidden",
      );
    }
    const [contract] = await tx
      .select()
      .from(schema.subscriptionContracts)
      .where(eq(schema.subscriptionContracts.id, contractId));
    if (!contract) throw new SubscriptionOpError("Abo nicht gefunden.", "not_found");
    const actor = { by: "merchant" as const, userId };
    try {
      switch (op.action) {
        case "pause":
          if (op.until) {
            await pauseSubscription(
              tx,
              tenantId,
              contract.email,
              contract.number,
              op.until,
              now,
              actor,
            );
          } else {
            await pauseIndefinitely(tx, tenantId, contract.id, userId);
          }
          break;
        case "resume":
          // Ohne Datum: zum bisherigen Termin, liegt der zurück, ab morgen
          await resumeSubscription(
            tx,
            tenantId,
            contract.id,
            userId,
            op.next ??
              (contract.nextAt && contract.nextAt > now
                ? contract.nextAt
                : new Date(now.getTime() + 24 * 60 * 60 * 1000)),
            now,
          );
          break;
        case "skip":
          await skipNextDelivery(tx, tenantId, contract.email, contract.number, now, actor);
          break;
        case "cancel":
          await cancelByMerchant(
            tx,
            tenantId,
            contract.id,
            userId,
            op.mode,
            (op.reason ?? "").slice(0, 2000),
            now,
          );
          break;
      }
    } catch (error) {
      if (error instanceof PortalError) throw new SubscriptionOpError(error.message, "conflict");
      throw error;
    }
    return getSubscriptionJson(tx, contract.id);
  });
}
