import { listShopSlugs } from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";

/*
 * Jeder Shop bekommt eine eigene Subdomain <slug>.wawisys.com als Ingress bei mittwald – eine
 * Wildcard *.wawisys.com lässt das mStudio nicht zu (ENTSCHEIDUNGEN.md, Punkt 8). mittwald legt
 * dazu DNS und Let's-Encrypt-Zertifikat selbst an; erreichbar ist der Shop nach 1–2 Minuten.
 *
 * Abgleich statt Einzelaufträgen: Nach jeder Shop-Anlage und regelmäßig (instrumentation.ts)
 * werden fehlende Ingresses angelegt. Fällt ein Aufruf aus, holt der nächste Lauf ihn nach.
 */

const API = "https://api.mittwald.de/v2";
const PORT = "3000/tcp";

interface Config {
  token: string;
  projectId: string;
  containerId: string;
  baseHost: string;
}

export function mittwaldConfig(): Config | null {
  const { MITTWALD_API_TOKEN, MITTWALD_PROJECT_ID, MITTWALD_STOREFRONT_CONTAINER_ID } = env;
  if (!MITTWALD_API_TOKEN || !MITTWALD_PROJECT_ID || !MITTWALD_STOREFRONT_CONTAINER_ID) return null;
  return {
    token: MITTWALD_API_TOKEN,
    projectId: MITTWALD_PROJECT_ID,
    containerId: MITTWALD_STOREFRONT_CONTAINER_ID,
    baseHost: new URL(env.SHOPS_BASE_URL).hostname,
  };
}

type Fetch = typeof fetch;

export async function request(config: Config, path: string, init: RequestInit, fetchImpl: Fetch) {
  return fetchImpl(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });
}

/** Alle Ingresses, die schon auf den Storefront-Container zeigen. */
async function existingIngresses(
  config: Config,
  fetchImpl: Fetch,
): Promise<{ id: string; hostname: string }[]> {
  const ingresses: { id: string; hostname: string }[] = [];
  const limit = 500;
  for (let page = 0; ; page++) {
    const query = new URLSearchParams({
      projectId: config.projectId,
      containerId: config.containerId,
      limit: String(limit),
      page: String(page),
    });
    const res = await request(config, `/ingresses?${query}`, { method: "GET" }, fetchImpl);
    if (!res.ok) throw new Error(`mittwald: Ingresses lesen fehlgeschlagen (${res.status})`);
    const list = (await res.json()) as { id: string; hostname: string }[];
    ingresses.push(...list);
    if (list.length < limit) return ingresses;
  }
}

async function existingHostnames(config: Config, fetchImpl: Fetch): Promise<Set<string>> {
  const list = await existingIngresses(config, fetchImpl);
  return new Set(list.map((ingress) => ingress.hostname.toLowerCase()));
}

/**
 * ID des Ingress für diesen Hostnamen auf dem Storefront-Container, falls es ihn schon gibt –
 * etwa von Hand angelegt, weil mittwald beim Umzug einer Domain die DNS-Zone erst mit einem
 * Ingress wieder erzeugt.
 */
export async function findIngress(
  config: Config,
  hostname: string,
  fetchImpl: Fetch = fetch,
): Promise<string | null> {
  const wanted = hostname.toLowerCase();
  const list = await existingIngresses(config, fetchImpl);
  return list.find((ingress) => ingress.hostname.toLowerCase() === wanted)?.id ?? null;
}

/** Ingress anlegen; gibt die ID zurück (null, wenn es ihn schon gab) */
export async function createIngress(
  config: Config,
  hostname: string,
  fetchImpl: Fetch = fetch,
): Promise<string | null> {
  const res = await request(
    config,
    "/ingresses",
    {
      method: "POST",
      body: JSON.stringify({
        hostname,
        projectId: config.projectId,
        paths: [
          { path: "/", target: { container: { id: config.containerId, portProtocol: PORT } } },
        ],
      }),
    },
    fetchImpl,
  );
  // 409: gibt es schon (z. B. von Hand angelegt) – dann ist nichts zu tun
  if (res.status === 409) return null;
  if (res.ok) return ((await res.json()) as { id: string }).id;
  const body = (await res.json().catch(() => ({}))) as { message?: string };
  throw new Error(
    `mittwald: ${hostname} anlegen fehlgeschlagen (${res.status}) ${body.message ?? ""}`,
  );
}

export type { Config as MittwaldConfig };

export interface SyncResult {
  created: string[];
  failed: string[];
}

/** Legt für jeden Slug ohne Ingress einen an. Fehler einzelner Hosts brechen den Lauf nicht ab. */
export async function syncShopDomains(
  slugs: string[],
  config: Config,
  fetchImpl: Fetch = fetch,
): Promise<SyncResult> {
  const existing = await existingHostnames(config, fetchImpl);
  const result: SyncResult = { created: [], failed: [] };
  for (const slug of slugs) {
    const hostname = `${slug}.${config.baseHost}`;
    if (existing.has(hostname)) continue;
    try {
      await createIngress(config, hostname, fetchImpl);
      result.created.push(hostname);
    } catch (error) {
      result.failed.push(hostname);
      console.error(error instanceof Error ? error.message : error);
    }
  }
  return result;
}

/** Abgleich aller Shops aus der Datenbank; ohne mittwald-Konfiguration ein No-op. */
export async function syncAllShopDomains(): Promise<SyncResult | null> {
  const config = mittwaldConfig();
  if (!config) return null;
  const result = await syncShopDomains(await listShopSlugs(db), config);
  if (result.created.length > 0)
    console.log(`Shop-Subdomains angelegt: ${result.created.join(", ")}`);
  return result;
}

/** Nach einer Shop-Anlage: Abgleich anstoßen, ohne die Antwort aufzuhalten. */
export function scheduleShopDomainSync(): void {
  syncAllShopDomains().catch((error) =>
    console.error(
      "[shop-domains] Abgleich fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    ),
  );
}
