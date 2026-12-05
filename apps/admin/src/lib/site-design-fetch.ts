import { eq, schema, withTenant, type ImportReport } from "@wawisys/db";
import { ImageError, storeLogo } from "@wawisys/media";
import { db } from "./db";
import { importDesign, ImportError } from "./design-import-run";
import { safeFetch } from "./safe-fetch";
import { extractDesign, parseCss, parseHtml } from "./site-design";
import { STORAGE_ROOT, tenantDir } from "./storage";

/*
 * Design von einer Website übernehmen (Phase U, U1): Startseite und ihre Stylesheets laden,
 * auslesen (site-design.ts), als Entwurf mit Bericht speichern (importDesign). Geladen wird über
 * safeFetch – keine internen Ziele, jede Weiterleitung neu geprüft, feste Grenzen für Größe,
 * Anzahl und Zeit, kein JavaScript. Das Logo kommt nur mit, wenn die Firma noch keins hat.
 */

const MAX_HTML = 2 * 1024 * 1024;
const MAX_CSS = 1.5 * 1024 * 1024;
const MAX_CSS_TOTAL = 6 * 1024 * 1024;
const MAX_SHEETS = 12;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 10_000;
const MAX_LOGO = 2 * 1024 * 1024;
const USER_AGENT = "wawisys-Umzug/1.0 (+https://wawisys.com)";

/** „alter-shop.de“ → „https://alter-shop.de/“; null bei Unsinn */
export function normalizeSiteUrl(input: string): URL | null {
  const text = input.trim();
  if (!text || text.length > 300) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

/** Laden mit Weiterleitungen (jede Stufe wieder über safeFetch) und Größengrenze */
async function load(
  url: string,
  max: number,
): Promise<{ url: string; body: Buffer; type: string }> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await safeFetch(current, {
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/css,image/*;q=0.8,*/*;q=0.5" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new ImportError(`Weiterleitung ohne Ziel bei ${current}.`);
      const next = new URL(location, current);
      if (next.protocol === "http:") next.protocol = "https:";
      current = next.href;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new ImportError(`${new URL(current).host} antwortet mit ${res.status}.`);
    }
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > max) {
      await res.body?.cancel();
      throw new ImportError(`Datei zu groß: ${current}`);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body?.getReader();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw new ImportError(`Datei zu groß: ${current}`);
      }
      chunks.push(value);
    }
    return {
      url: current,
      body: Buffer.concat(chunks),
      type: res.headers.get("content-type") ?? "",
    };
  }
  throw new ImportError("Zu viele Weiterleitungen.");
}

export interface LoadedSite {
  url: string;
  page: ReturnType<typeof parseHtml>;
  sheets: string[];
  skipped: number;
}

export async function loadSite(start: URL): Promise<LoadedSite> {
  let home: Awaited<ReturnType<typeof load>>;
  try {
    home = await load(start.href, MAX_HTML);
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError(
      `${start.host} ist nicht erreichbar. Stimmt die Adresse, und ist die Seite öffentlich (ohne Passwort)?`,
    );
  }
  if (!/html/i.test(home.type))
    throw new ImportError("Unter dieser Adresse liegt keine Webseite (kein HTML).");
  const page = parseHtml(home.body.toString("utf8"), home.url);
  const sheets = [...page.inlineCss];
  const queue = [...page.stylesheets];
  const seen = new Set<string>();
  let total = 0;
  let skipped = 0;
  while (queue.length > 0 && seen.size < MAX_SHEETS) {
    const href = queue.shift()!;
    if (seen.has(href)) continue;
    seen.add(href);
    try {
      const css = await load(href, MAX_CSS);
      total += css.body.length;
      if (total > MAX_CSS_TOTAL) break;
      const text = css.body.toString("utf8");
      sheets.push(text);
      // @import eine Ebene tief, relativ zum Stylesheet
      for (const imported of parseCss(text).imports) {
        try {
          queue.push(new URL(imported, css.url).href);
        } catch {
          /* ungültige Adresse übergehen */
        }
      }
    } catch {
      skipped++;
    }
  }
  skipped += queue.length;
  return { url: home.url, page, sheets, skipped };
}

/** Logo laden und als Firmenlogo speichern – nur, wenn es noch keins gibt */
async function takeLogo(
  tenantId: string,
  url: string,
): Promise<{ taken: boolean; message: string }> {
  const [profile] = await withTenant(db, tenantId, (tx) =>
    tx.select({ logoPath: schema.companyProfiles.logoPath }).from(schema.companyProfiles),
  );
  if (profile?.logoPath)
    return {
      taken: false,
      message: `Logo gefunden (${url}) – dein bisheriges Logo im Firmenprofil bleibt.`,
    };
  try {
    const file = await load(url, MAX_LOGO);
    const logoPath = await storeLogo(STORAGE_ROOT, tenantDir(tenantId), file.body);
    await withTenant(db, tenantId, (tx) =>
      tx
        .update(schema.companyProfiles)
        .set({ logoPath })
        .where(eq(schema.companyProfiles.tenantId, tenantId)),
    );
    return { taken: true, message: "Logo übernommen und im Firmenprofil hinterlegt" };
  } catch (error) {
    if (error instanceof ImageError || error instanceof ImportError)
      return {
        taken: false,
        message: `Logo gefunden (${url}), aber nicht übernehmbar (z. B. SVG) – bitte im Firmenprofil hochladen.`,
      };
    return {
      taken: false,
      message: `Logo gefunden (${url}), aber nicht ladbar – bitte im Firmenprofil hochladen.`,
    };
  }
}

/**
 * Website auslesen und als Entwurf speichern. Tarif (Shop/Team) und Rechte prüft der Aufrufer,
 * ebenso die Bestätigung, dass die Website der Firma gehört.
 */
export async function importSiteDesign(input: {
  tenantId: string;
  url: URL;
  by: { claude: true } | { claude: false; name: string };
}): Promise<{ report: ImportReport; url: string }> {
  const site = await loadSite(input.url);
  const design = extractDesign(site.page, site.sheets);
  const notes = [...design.notes];
  if (site.skipped > 0)
    notes.push(`${site.skipped} Stylesheets nicht geladen (Grenze oder nicht erreichbar)`);
  const applied: string[] = [];
  if (design.logo) {
    const logo = await takeLogo(input.tenantId, design.logo);
    (logo.taken ? applied : notes).unshift(logo.message);
  }
  if (site.page.ogImage) notes.push("Bannerbild: unter Shop gestalten ein eigenes Bild hochladen");
  const host = new URL(site.url).host;
  const { report } = await importDesign({
    tenantId: input.tenantId,
    source: `Website ${host}`,
    tokens: design.tokens,
    theme: design.theme,
    notes,
    applied,
    by: input.by,
  });
  return { report, url: site.url };
}
