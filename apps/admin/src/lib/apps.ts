import {
  getImportSource,
  listAppEvents,
  listInstalledApps,
  listOAuthConnections,
  withTenant,
  type AppEvent,
} from "@wawisys/db";
import { db } from "./db";
import { PROVIDERS, type Provider } from "./importers";

/** Umzugsquelle → App im Katalog (packages/apps) */
const IMPORTER_APPS: Record<Provider, string> = {
  shopify: "shopify",
  woocommerce: "woocommerce",
  shopware: "shopware",
  plenty: "plentyone",
  weclapp: "weclapp",
  billbee: "billbee",
};

export interface TenantApps {
  /** Installiert: per Marktplatz oder schon verbunden (Umzugsquelle, Claude) */
  installed: string[];
  /** Nur über die Verbindung installiert – entfernt wird dort, nicht im Marktplatz */
  connected: string[];
}

/**
 * Was diese Firma installiert hat. Importer und Claude gelten als installiert, sobald eine
 * Umzugsquelle bzw. eine Claude-Verbindung existiert – niemand muss nachträglich installieren.
 */
export async function tenantApps(tenantId: string): Promise<TenantApps> {
  return withTenant(db, tenantId, async (tx) => {
    const rows = await listInstalledApps(tx);
    const connected: string[] = [];
    for (const provider of Object.keys(PROVIDERS) as Provider[]) {
      if (await getImportSource(tx, provider)) connected.push(IMPORTER_APPS[provider]);
    }
    if ((await listOAuthConnections(tx)).length > 0) connected.push("claude");
    const marketplace = rows.map((r) => r.appId);
    return {
      installed: [...new Set([...marketplace, ...connected])],
      connected: connected.filter((id) => !marketplace.includes(id)),
    };
  });
}

export async function appHistory(tenantId: string, appId: string): Promise<AppEvent[]> {
  return withTenant(db, tenantId, (tx) => listAppEvents(tx, appId, 20));
}
