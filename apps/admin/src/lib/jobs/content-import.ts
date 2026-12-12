import path from "node:path";
import {
  findImportRef,
  finishJob,
  getContentPage,
  LEGAL_IMPORT_NOTE,
  saveContentPage,
  saveImportRef,
  saveRedirect,
  updateJobProgress,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { contentPath as shopPath } from "@wawisys/db/content";
import {
  blogPath,
  contentPath,
  contentSitemap,
  extractMain,
  htmlToContent,
  isWordPress,
  legalPage,
  parseSitemap,
  wordpressContent,
} from "@wawisys/import";
import { ImageError, MAX_UPLOAD_BYTES, pickWidth, storeImage } from "@wawisys/media";
import { keptSlug } from "../content-slug";
import { db } from "../db";
import { safeFetch } from "../safe-fetch";
import { STORAGE_ROOT, tenantDir } from "../storage";

/*
 * Umzug von Seiten und Blog (Phase U, U3b). Quelle ist die Adresse des alten Shops:
 * - WordPress/WooCommerce: öffentliche REST-API (vollständiger Inhalt, Datum).
 * - Sonst (Shopify, Shopware, jedes CMS): die Sitemap; aus jeder Seite nur der Hauptinhalt.
 * Alles wird Entwurf zum Prüfen; Rechtsseiten mit Hinweis. „import“ legt Entwürfe, Zuordnungen
 * (Abgleich beim zweiten Lauf) und Weiterleitungen der alten Adressen an; „dryrun“ zählt nur.
 * Geladen wird über safeFetch, mit Grenzen für Anzahl, Größe und Zeit.
 */

export const CONTENT_IMPORT_JOB = "content_import";

const MAX_PAGES = 300;
const MAX_IMAGES_PER_PAGE = 20;
const MAX_HTML = 3 * 1024 * 1024;
const USER_AGENT = "wawisys-Umzug/1.0 (+https://wawisys.com)";
const PROVIDER = "content";

export interface ContentImportReport {
  mode: "dryrun" | "import";
  site: string;
  via: "wordpress" | "sitemap";
  startedAt: string;
  finishedAt?: string;
  pages: number;
  posts: number;
  legal: string[];
  created: number;
  updated: number;
  images: { added: number; failed: number };
  redirects: number;
  warnings: string[];
}

interface Item {
  kind: "page" | "post";
  /** Alte Adresse (Pfad) */
  path: string;
  title: string;
  html: string;
  excerpt: string;
  date: Date | null;
  /** Adresse der Seite – Basis für relative Links und Bilder */
  url: string;
}

/** Laden mit Weiterleitungen (jede Stufe über safeFetch) und Größengrenze */
async function fetchText(url: string): Promise<{ text: string; url: string } | null> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const res = await safeFetch(current, {
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) return null;
      current = new URL(location, current).href;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_HTML) return null;
    return { text: buf.toString("utf8"), url: current };
  }
  return null;
}

/** Fetch für den WordPress-Leser – über safeFetch, Weiterleitungen nicht folgen */
const wpFetch = ((input: string | URL, init?: RequestInit) =>
  safeFetch(input, {
    ...init,
    headers: { ...init?.headers, "User-Agent": USER_AGENT },
  })) as typeof fetch;

async function* fromWordPress(base: string): AsyncGenerator<Item> {
  for (const kind of ["page", "post"] as const) {
    for await (const batch of wordpressContent(base, kind, wpFetch, MAX_PAGES)) {
      for (const e of batch)
        yield {
          kind,
          path: e.path,
          title: e.title,
          html: e.html,
          excerpt: e.excerpt,
          date: e.date,
          url: new URL(e.path, base).href,
        };
    }
  }
}

async function* fromSitemap(base: string, warn: (m: string) => void): AsyncGenerator<Item> {
  const start = await fetchText(new URL("/sitemap.xml", base).href);
  if (!start) {
    warn("Keine sitemap.xml gefunden – ohne Sitemap lassen sich die Seiten nicht finden.");
    return;
  }
  const { pages, sitemaps } = parseSitemap(start.text);
  const urls = [...pages];
  for (const child of sitemaps.filter(contentSitemap).slice(0, 10)) {
    const xml = await fetchText(child);
    if (xml) urls.push(...parseSitemap(xml.text).pages);
  }
  const origin = new URL(start.url).origin;
  const seen = new Set<string>();
  for (const raw of urls) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.origin !== origin || !contentPath(url.pathname) || seen.has(url.pathname)) continue;
    seen.add(url.pathname);
    if (seen.size > MAX_PAGES) {
      warn(`Mehr als ${MAX_PAGES} Seiten – der Rest bleibt außen vor.`);
      return;
    }
    const page = await fetchText(url.href);
    if (!page) {
      warn(`${url.pathname}: nicht ladbar`);
      continue;
    }
    const main = extractMain(page.text);
    if (!main.title) continue;
    yield {
      kind: blogPath(url.pathname) ? "post" : "page",
      path: url.pathname,
      title: main.title,
      html: main.html,
      excerpt: main.description,
      date: main.date,
      url: page.url,
    };
  }
}

/** Bild laden und speichern – Pfad unter /media oder null */
async function storeRemoteImage(tenantId: string, url: string): Promise<string | null> {
  const res = await safeFetch(url, {
    redirect: "follow",
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_UPLOAD_BYTES) return null;
  const image = await storeImage(
    STORAGE_ROOT,
    path.posix.join(tenantDir(tenantId), "content"),
    buf,
  );
  return `/media/${image.basePath}-${pickWidth(image, 1200)}.webp`;
}

export async function runContentImport(job: ClaimedJob): Promise<void> {
  const { mode, url } = job.payload as { mode: "dryrun" | "import"; url: string };
  const tenantId = job.tenantId;
  const base = new URL(url).href;
  const via = (await isWordPress(base, wpFetch)) ? "wordpress" : "sitemap";
  const report: ContentImportReport = {
    mode,
    site: new URL(base).host,
    via,
    startedAt: new Date().toISOString(),
    pages: 0,
    posts: 0,
    legal: [],
    created: 0,
    updated: 0,
    images: { added: 0, failed: 0 },
    redirects: 0,
    warnings: [],
  };
  const warn = (m: string) => {
    if (report.warnings.length < 100) report.warnings.push(m);
  };
  const items = via === "wordpress" ? fromWordPress(base) : fromSitemap(base, warn);

  for await (const item of items) {
    // Systemseiten (Warenkorb, Kasse, Konto …) gibt es im neuen Shop schon
    if (!contentPath(item.path)) continue;
    if (item.kind === "post") report.posts++;
    else report.pages++;
    const legal = legalPage(item.path, item.title);
    if (legal) report.legal.push(item.title);
    const converted = htmlToContent(item.html, item.url);
    if (!converted.body && converted.images.length === 0) {
      warn(`${item.path}: kein Inhalt gefunden`);
      continue;
    }
    if (mode === "dryrun") {
      report.images.added += Math.min(converted.images.length, MAX_IMAGES_PER_PAGE);
      continue;
    }

    // Bilder in den eigenen Speicher; nicht ladbare fallen aus dem Text
    let body = converted.body;
    for (const [i, src] of converted.images.entries()) {
      let local: string | null = null;
      if (i < MAX_IMAGES_PER_PAGE) {
        try {
          local = await storeRemoteImage(tenantId, src);
        } catch (error) {
          if (!(error instanceof ImageError)) warn(`${item.path}: Bild ${src} nicht ladbar`);
        }
      }
      if (local) report.images.added++;
      else report.images.failed++;
      body = local
        ? body.replace(`(wws-image:${i})`, `(${local})`)
        : body.replace(new RegExp(`\\n?!\\[[^\\]]*\\]\\(wws-image:${i}\\)\\n?`), "\n");
    }

    await withTenant(db, tenantId, async (tx) => {
      const existingId = await findImportRef(tx, PROVIDER, item.kind, item.path);
      const existing = existingId ? await getContentPage(tx, existingId) : null;
      const page = await saveContentPage(
        tx,
        tenantId,
        {
          kind: item.kind,
          title: item.title.slice(0, 120),
          // Beim Abgleich die Adresse behalten, die der Händler vielleicht geändert hat
          slug: keptSlug(existing?.slug, item.path.split("/").filter(Boolean).at(-1) ?? item.title),
          body: body.replace(/\n{3,}/g, "\n\n").trim(),
          excerpt: item.excerpt,
          // Immer Entwurf: der Händler prüft und veröffentlicht; schon Veröffentlichtes bleibt online
          status: existing?.status ?? "draft",
          menu: existing?.menu ?? "none",
          // Ursprüngliches Datum, damit der Blog beim Veröffentlichen seine Reihenfolge behält
          publishedAt: item.date,
          source: via === "wordpress" ? "WordPress" : report.site,
          note: legal
            ? `${LEGAL_IMPORT_NOTE} – nicht veröffentlichen. Rechtstexte gehören unter Einstellungen → Rechtstexte; den Text dort prüfen und übernehmen.`
            : "Aus dem Umzug übernommen – bitte prüfen und dann veröffentlichen.",
        },
        existing?.id ?? null,
      );
      if (existing) report.updated++;
      else report.created++;
      await saveImportRef(tx, tenantId, {
        provider: PROVIDER,
        kind: item.kind,
        externalId: item.path,
        internalId: page.id,
      });
      // Alte Adresse → neue (Rechtsseiten nicht: die haben feste Adressen im Shop)
      if (!legal) {
        await saveRedirect(tx, tenantId, {
          fromPath: item.path,
          toPath: shopPath(item.kind, page.slug),
          source: PROVIDER,
        });
        report.redirects++;
      }
      await updateJobProgress(tx, job.id, { processed: report.created + report.updated });
    });
  }

  report.finishedAt = new Date().toISOString();
  if (report.pages + report.posts === 0)
    warn(
      via === "wordpress"
        ? "WordPress meldet keine veröffentlichten Seiten oder Beiträge."
        : "In der Sitemap stehen keine Inhaltsseiten.",
    );
  await withTenant(db, tenantId, (tx) =>
    finishJob(tx, job.id, { status: "done", result: report as unknown as Record<string, unknown> }),
  );
}
