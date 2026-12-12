import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  CONTENT_LIMITS,
  CONTENT_SLUG_MAX,
  contentPath,
  parseContent,
  plainText,
} from "../content-rules.js";
import {
  defaultMenu,
  withRequired,
  type MenuItem,
  type MenuLocation,
  type MenuSources,
} from "../menu-rules.js";
import { contentPages, shopMenus } from "../schema/index.js";
import { slugify } from "../slug.js";

/*
 * Inhaltsseiten und Blog (Phase U, U3). Alle Funktionen erwarten withTenant. Der Shop sieht nur
 * Veröffentlichtes; der Admin alles.
 */

export type ContentPage = typeof contentPages.$inferSelect;
export type ContentKind = ContentPage["kind"];

export class ContentError extends Error {}

export interface ContentInput {
  kind: ContentKind;
  title: string;
  /** Leer = aus dem Titel */
  slug?: string;
  body: string;
  excerpt?: string;
  status: "draft" | "published";
  menu?: "none" | "header" | "footer";
  source?: string;
  note?: string;
  /** Ursprüngliches Datum (Umzug) – gilt beim ersten Veröffentlichen statt „jetzt“ */
  publishedAt?: Date | null;
}

async function freeSlug(
  tx: Tx,
  kind: ContentKind,
  base: string,
  exceptId: string | null,
): Promise<string> {
  const root = slugify(base, CONTENT_SLUG_MAX) || (kind === "post" ? "beitrag" : "seite");
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root.slice(0, CONTENT_SLUG_MAX - 4).replace(/-+$/, "")}-${n}`;
    const [hit] = await tx
      .select({ id: contentPages.id })
      .from(contentPages)
      .where(
        and(
          eq(contentPages.kind, kind),
          eq(contentPages.slug, slug),
          exceptId ? ne(contentPages.id, exceptId) : undefined,
        ),
      );
    if (!hit) return slug;
  }
}

/** Erstes Bild des Textes als Titelbild */
function firstImage(body: string): string | null {
  const img = parseContent(body).find((b) => b.type === "img");
  return img?.type === "img" ? img.src : null;
}

export async function saveContentPage(
  tx: Tx,
  tenantId: string,
  input: ContentInput,
  id: string | null = null,
  now = new Date(),
): Promise<ContentPage> {
  const title = input.title.trim();
  if (!title || title.length > CONTENT_LIMITS.title)
    throw new ContentError(`Titel: 1 bis ${CONTENT_LIMITS.title} Zeichen.`);
  if (input.body.length > CONTENT_LIMITS.body) throw new ContentError("Der Text ist zu lang.");
  const current = id
    ? (await tx.select().from(contentPages).where(eq(contentPages.id, id)))[0]
    : undefined;
  if (id && !current) throw new ContentError("Seite nicht gefunden.");
  // Eine gewünschte Adresse, die schon vergeben ist, bekommt eine Nummer angehängt
  const slug = await freeSlug(tx, input.kind, input.slug?.trim() || title, id);
  const values = {
    kind: input.kind,
    slug,
    title,
    body: input.body.replace(/\r\n/g, "\n"),
    excerpt: (input.excerpt?.trim() || plainText(input.body)).slice(0, CONTENT_LIMITS.excerpt),
    coverPath: firstImage(input.body),
    status: input.status,
    // Erstes Veröffentlichen setzt das Datum, danach bleibt es (Blog-Reihenfolge)
    publishedAt:
      current?.publishedAt ?? input.publishedAt ?? (input.status === "published" ? now : null),
    // Ohne Angabe bleibt die alte Einstellung (Standardmenü, Phase N); das Formular setzt sie nicht mehr
    menu: input.kind === "page" ? (input.menu ?? current?.menu ?? "none") : "none",
    source: input.source ?? current?.source ?? "",
    note: input.note ?? current?.note ?? "",
    updatedAt: now,
  };
  if (current) {
    const [row] = await tx
      .update(contentPages)
      .set(values)
      .where(eq(contentPages.id, current.id))
      .returning();
    return row!;
  }
  const [row] = await tx
    .insert(contentPages)
    .values({ tenantId, ...values })
    .returning();
  return row!;
}

/** Hinweis an Rechtsseiten aus dem Umzug – die gehören unter Rechtstexte, nicht online */
export const LEGAL_IMPORT_NOTE = "Rechtsseite aus dem Umzug";

/**
 * Mehrere Seiten oder Beiträge auf einmal veröffentlichen oder zurück in den Entwurf. Rechtsseiten
 * aus dem Umzug bleiben beim Veröffentlichen außen vor (skipped). Das erste Veröffentlichen setzt
 * das Datum wie bei einer einzelnen Seite.
 */
export async function setContentStatus(
  tx: Tx,
  ids: string[],
  status: "draft" | "published",
  now = new Date(),
): Promise<{ changed: number; skipped: number }> {
  if (ids.length === 0) return { changed: 0, skipped: 0 };
  const rows = await tx
    .select({ id: contentPages.id, status: contentPages.status, note: contentPages.note })
    .from(contentPages)
    .where(inArray(contentPages.id, ids.slice(0, 1000)));
  const legal = (note: string) => note.startsWith(LEGAL_IMPORT_NOTE);
  const skipped = status === "published" ? rows.filter((r) => legal(r.note)).length : 0;
  const change = rows
    .filter((r) => r.status !== status && !(status === "published" && legal(r.note)))
    .map((r) => r.id);
  if (change.length === 0) return { changed: 0, skipped };
  await tx
    .update(contentPages)
    .set({
      status,
      updatedAt: now,
      ...(status === "published"
        ? {
            publishedAt: sql`coalesce(${contentPages.publishedAt}, ${now.toISOString()}::timestamptz)`,
          }
        : {}),
    })
    .where(inArray(contentPages.id, change));
  return { changed: change.length, skipped };
}

export async function deleteContentPage(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .delete(contentPages)
    .where(eq(contentPages.id, id))
    .returning({ id: contentPages.id });
  return rows.length > 0;
}

export async function getContentPage(tx: Tx, id: string): Promise<ContentPage | null> {
  const [row] = await tx.select().from(contentPages).where(eq(contentPages.id, id));
  return row ?? null;
}

/** Admin: alle Seiten und Beiträge, Seiten zuerst, Beiträge neueste zuerst */
export async function listContentPages(tx: Tx): Promise<ContentPage[]> {
  return tx
    .select()
    .from(contentPages)
    .orderBy(
      asc(contentPages.kind),
      asc(contentPages.position),
      desc(contentPages.publishedAt),
      desc(contentPages.updatedAt),
    );
}

/* ---------------- Shop ---------------- */

const published = (kind: ContentKind) =>
  and(eq(contentPages.kind, kind), eq(contentPages.status, "published"));

export async function getPublishedContent(
  tx: Tx,
  kind: ContentKind,
  slug: string,
  /** Auch Entwürfe – nur für den Seiten-Editor (Phase W), der eine neue Landingpage zeigt */
  drafts = false,
): Promise<ContentPage | null> {
  const [row] = await tx
    .select()
    .from(contentPages)
    .where(
      and(drafts ? eq(contentPages.kind, kind) : published(kind), eq(contentPages.slug, slug)),
    );
  return row ?? null;
}

export async function listPublishedPosts(tx: Tx, limit = 50): Promise<ContentPage[]> {
  return tx
    .select()
    .from(contentPages)
    .where(published("post"))
    .orderBy(desc(contentPages.publishedAt))
    .limit(limit);
}

export interface ContentLink {
  title: string;
  path: string;
  menu: "header" | "footer";
}

/** Links für Kopf- und Fußzeile; „Blog“ in der Fußzeile, sobald es Beiträge gibt */
export async function contentLinks(tx: Tx): Promise<ContentLink[]> {
  const pages = await tx
    .select({ title: contentPages.title, slug: contentPages.slug, menu: contentPages.menu })
    .from(contentPages)
    .where(and(published("page"), ne(contentPages.menu, "none")))
    .orderBy(asc(contentPages.position), asc(contentPages.title));
  const [post] = await tx
    .select({ id: contentPages.id })
    .from(contentPages)
    .where(published("post"))
    .limit(1);
  return [
    ...pages.map((p) => ({
      title: p.title,
      path: contentPath("page", p.slug),
      menu: p.menu as "header" | "footer",
    })),
    ...(post ? [{ title: "Blog", path: "/blog", menu: "footer" as const }] : []),
  ];
}

/** Sitemap: alle veröffentlichten Seiten und Beiträge */
export async function listContentSitemap(tx: Tx): Promise<{ path: string; updatedAt: Date }[]> {
  const rows = await tx
    .select({ kind: contentPages.kind, slug: contentPages.slug, updatedAt: contentPages.updatedAt })
    .from(contentPages)
    .where(eq(contentPages.status, "published"));
  return rows.map((r) => ({
    path: contentPath(r.kind, r.slug),
    updatedAt: r.updatedAt,
  }));
}

/* Menüs (Phase N, N2) */

/** Gespeicherte Menüs; fehlt ein Ort, gilt dort das Standardmenü */
export async function getShopMenus(tx: Tx): Promise<Partial<Record<MenuLocation, MenuItem[]>>> {
  const rows = await tx.select().from(shopMenus);
  return Object.fromEntries(rows.map((r) => [r.location, r.items]));
}

export async function saveShopMenu(
  tx: Tx,
  tenantId: string,
  location: MenuLocation,
  items: MenuItem[],
): Promise<void> {
  await tx
    .insert(shopMenus)
    .values({ tenantId, location, items })
    .onConflictDoUpdate({
      target: [shopMenus.tenantId, shopMenus.location],
      set: { items, updatedAt: new Date() },
    });
}

/** Zurück zum Standardmenü */
export async function resetShopMenu(tx: Tx, location: MenuLocation): Promise<void> {
  await tx.delete(shopMenus).where(eq(shopMenus.location, location));
}

/** Veröffentlichte Seiten und Beiträge für Menüs; Kategorien kommen aus listStorefrontCategories */
export async function menuContent(tx: Tx): Promise<Pick<MenuSources, "pages" | "posts">> {
  const rows = await tx
    .select({
      id: contentPages.id,
      kind: contentPages.kind,
      title: contentPages.title,
      slug: contentPages.slug,
      menu: contentPages.menu,
    })
    .from(contentPages)
    .where(eq(contentPages.status, "published"))
    .orderBy(asc(contentPages.position), asc(contentPages.title));
  return {
    pages: rows.filter((r) => r.kind === "page"),
    posts: rows.filter((r) => r.kind === "post"),
  };
}

/** Menüs für den Shop bzw. als Startpunkt im Editor: gespeichert (mit Pflichteinträgen) oder Standard */
export async function shopMenuItems(
  tx: Tx,
  sources: MenuSources,
): Promise<Record<MenuLocation, { items: MenuItem[]; custom: boolean }>> {
  const saved = await getShopMenus(tx);
  const pick = (location: MenuLocation) => {
    const items = saved[location];
    return items
      ? { items: withRequired(location, items), custom: true }
      : { items: defaultMenu(location, sources), custom: false };
  };
  return { header: pick("header"), footer: pick("footer"), footer2: pick("footer2") };
}
