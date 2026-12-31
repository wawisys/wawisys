import { createDb } from "@wawisys/db";
import { writeTypenschild } from "./typenschild";

/*
 * Demo-Shop für die Tests: App „Cookie-Banner“ installiert, Matomo (Statistik), Google (Statistik,
 * mit Ads-Conversion beim Kauf) und Meta (Werbung) eingetragen. Läuft gegen die Entwicklungs-DB als Besitzer-Rolle; räumt am
 * Ende wieder auf.
 */
export const E2E_CONFIG = {
  enabled: true,
  integrations: {
    matomoUrl: "https://stats.example.de",
    matomoSiteId: "7",
    gtagIds: ["G-E2ETEST"],
    gtagAdsConversion: "AW-123456789/E2Ekauf",
    metaPixelId: "123456",
    // Tag Manager in „Werbe-Cookies“ (Standard): lädt nur mit Einwilligung in Marketing
    gtmId: "GTM-E2ETEST",
  },
};

const OWNER =
  process.env.MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys";

export default async function globalSetup() {
  // Fake-Kamera der Kamera-Suche (Sprint Q9)
  await writeTypenschild();
  const db = createDb(OWNER, { max: 1 });
  const [tenant] = await db.$client<{ id: string }[]>`select id from tenants where slug = 'demo'`;
  if (!tenant) throw new Error("Demo-Shop fehlt – zuerst pnpm db:seed");
  const id = tenant.id;
  const installed = await db.$client`
    select 1 from app_installations
    where tenant_id = ${id} and app_id = 'cookie-banner' and uninstalled_at is null`;
  const before = await db.$client<{ config: unknown }[]>`
    select config from consent_settings where tenant_id = ${id}`;
  if (installed.length === 0)
    await db.$client`insert into app_installations (tenant_id, app_id, granted_permissions)
      values (${id}, 'cookie-banner', '{}')`;
  await db.$client`insert into consent_settings (tenant_id, config)
    values (${id}, ${JSON.stringify(E2E_CONFIG)}::jsonb)
    on conflict (tenant_id) do update set config = excluded.config`;
  await db.$client.end();

  // Danach den Stand von vorher wiederherstellen
  return async () => {
    const clean = createDb(OWNER, { max: 1 });
    if (before[0])
      await clean.$client`update consent_settings set config = ${JSON.stringify(before[0].config)}::jsonb
        where tenant_id = ${id}`;
    else await clean.$client`delete from consent_settings where tenant_id = ${id}`;
    if (installed.length === 0)
      await clean.$client`delete from app_installations
        where tenant_id = ${id} and app_id = 'cookie-banner' and uninstalled_at is null`;
    await clean.$client.end();
  };
}
