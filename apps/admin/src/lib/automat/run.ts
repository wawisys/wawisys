import { automatContact, automationTenants, automationTick, withTenant } from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { sendMail } from "../mail";
import { syncCampaignImages } from "./banners";
import { shopChecker } from "./shop-check";
import { aiTextWriter } from "./texts";

/* KI Automat (Sprint 3): Takt des Workers und Texte über das Gateway aus der Umgebung */

export function textWriter(tenantId: string) {
  return aiTextWriter(tenantId, {
    url: env.AI_GATEWAY_URL,
    token: env.AI_GATEWAY_TOKEN,
    task: env.AI_GATEWAY_TASK,
  });
}

/**
 * Alle paar Minuten: je Firma vorbereiten, wenn fällig, freigegebene Läufe live schalten, die
 * Shopseite prüfen, zur Mail-Zeit die Angebotsmail starten, Ende erkennen, Bilder. Wird ein
 * Angebot zurückgenommen, bekommt die Firma eine Mail (Sprint 6).
 */
export async function runAutomations(now = new Date()): Promise<number> {
  let n = 0;
  for (const tenantId of await automationTenants(db)) {
    try {
      const contact = await withTenant(db, tenantId, (tx) => automatContact(tx));
      if (!contact) continue;
      const alerts = await automationTick(
        db,
        tenantId,
        textWriter(tenantId),
        shopChecker(contact.shopSlug),
        now,
      );
      for (const alert of alerts) {
        if (!contact.to) continue;
        const link = `${env.APP_URL}/automat/protokoll`;
        await sendMail({
          to: contact.to,
          subject: alert.subject,
          text: `${alert.text}\n\nProtokoll: ${link}`,
          html: `<p>${alert.text
            .split("\n")
            .map((l) => l.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`))
            .join("<br>")}</p><p><a href="${link}">Protokoll ansehen</a></p>`,
        }).catch((error: unknown) =>
          console.error(
            `[automat] Meldung an ${tenantId} nicht verschickt:`,
            error instanceof Error ? error.message : error,
          ),
        );
      }
      // Bilder zum Banner: nach dem Vorschlag und bei jeder neuen Rabattstufe
      await syncCampaignImages(tenantId);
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
