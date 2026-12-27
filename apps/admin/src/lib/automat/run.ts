import { automationTenants, automationTick } from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { aiTextWriter } from "./texts";

/* KI Automat (Sprint 3): Takt des Workers und Texte über das Gateway aus der Umgebung */

export function textWriter(tenantId: string) {
  return aiTextWriter(tenantId, {
    url: env.AI_GATEWAY_URL,
    token: env.AI_GATEWAY_TOKEN,
    task: env.AI_GATEWAY_TASK,
  });
}

/** Stündlich: je Firma vorbereiten, wenn fällig, freigegebene Läufe live schalten, Ende erkennen */
export async function runAutomations(now = new Date()): Promise<number> {
  let n = 0;
  for (const tenantId of await automationTenants(db)) {
    try {
      await automationTick(db, tenantId, textWriter(tenantId), now);
      n++;
    } catch (error) {
      console.error(
        `[automat] Lauf für ${tenantId} fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return n;
}
