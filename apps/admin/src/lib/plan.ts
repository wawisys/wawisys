import { tenantLimits, withTenant, type TenantLimits } from "@wawisys/db";
import { db } from "./db";

/*
 * Was der Tarif einer Firma erlaubt (Sprint T2). Grenzen für Artikel und Nutzer prüft die
 * Datenbank-Schicht selbst; hier die Freischaltungen, die nur die Admin-App kennt.
 */

export function limitsOf(tenantId: string): Promise<TenantLimits> {
  return withTenant(db, tenantId, (tx) => tenantLimits(tx));
}

export const API_PLAN_MESSAGE =
  "REST-API, API-Schlüssel und Webhooks gibt es ab dem Tarif Shop (Einstellungen → Abo-Tarif).";

export const CLAUDE_PLAN_MESSAGE =
  "Die Claude-Anbindung gibt es ab dem Tarif Shop. Der Inhaber kann unter Einstellungen → Abo-Tarif in app.wawisys.com wechseln.";
