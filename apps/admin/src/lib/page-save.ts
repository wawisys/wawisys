import {
  ContentError,
  getContentPage,
  getDesign,
  listContentPages,
  MAX_PAGE_TEMPLATES,
  saveContentPage,
  saveDraft,
  type DraftStamp,
  type ShopTheme,
  type Tx,
} from "@wawisys/db";
import { newSection, type SectionInstance } from "@wawisys/db/sections";
import { FIXED_TARGETS, type FixedTarget } from "./page-input";

/*
 * Seiten in den Entwurf schreiben (Phase W) – gemeinsam für den Seiten-Editor und Claude (MCP).
 * Beide prüfen vorher mit checkTemplate; veröffentlicht wird nur im Admin.
 */

type Templates = ShopTheme["templates"];

export interface SaveBy {
  by?: string;
  byClaude?: boolean;
  expected?: DraftStamp;
}

/**
 * Vorlage einer Landingpage setzen (null = entfernen, die Seite zeigt wieder ihren Text). Nur für
 * eigene Inhaltsseiten (RLS); Vorlagen gelöschter Seiten fallen dabei weg.
 */
export async function withPage(
  tx: Tx,
  templates: Templates,
  pageId: string,
  sections: SectionInstance[] | null,
): Promise<Templates | null> {
  const page = await getContentPage(tx, pageId);
  if (!page || page.kind !== "page") return null;
  const existing = new Set((await listContentPages(tx)).map((p) => p.id));
  const pages = Object.fromEntries(
    Object.entries(templates.pages).filter(([id]) => existing.has(id) && id !== pageId),
  );
  if (sections) pages[pageId] = sections;
  if (Object.keys(pages).length > MAX_PAGE_TEMPLATES)
    throw new ContentError(`Höchstens ${MAX_PAGE_TEMPLATES} Landingpages.`);
  return { ...templates, pages };
}

const isFixed = (target: string): target is FixedTarget =>
  (FIXED_TARGETS as readonly string[]).includes(target);

/**
 * Abschnitte einer Vorlage in den Entwurf schreiben (ohne Entwurf: auf Basis des Live-Designs).
 * null = Seite nicht gefunden. Liefert den neuen Stand des Entwurfs.
 */
export async function saveTemplate(
  tx: Tx,
  target: FixedTarget | string,
  sections: SectionInstance[] | null,
  options: SaveBy,
): Promise<{ stamp: string } | null> {
  const design = await getDesign(tx);
  if (!design) throw new ContentError("Kein Shop gefunden.");
  const base = design.draft ?? design.live;
  const templates = isFixed(target)
    ? { ...base.templates, [target]: sections ?? [] }
    : await withPage(tx, base.templates, target, sections);
  if (!templates) return null;
  await saveDraft(tx, design.shopId, { ...base, templates }, options);
  return { stamp: (await getDesign(tx))?.draftUpdatedAt?.toISOString() ?? "" };
}

/**
 * Neue Landingpage: Inhaltsseite als Entwurf (sie geht erst online, wenn die Person sie
 * veröffentlicht) und ihre Vorlage im Design-Entwurf. Ohne Abschnitte: Banner und Textblock.
 */
export async function createLandingPage(
  tx: Tx,
  tenantId: string,
  title: string,
  sections: SectionInstance[] | null,
  options: SaveBy,
) {
  const page = await saveContentPage(tx, tenantId, {
    kind: "page",
    title,
    body: "",
    status: "draft",
  });
  let start = sections;
  if (!start) {
    const hero = newSection("hero", "hero-1");
    hero.settings = { ...hero.settings, title };
    start = [hero, newSection("text", "text-1")];
  }
  await saveTemplate(tx, page.id, start, options);
  return page;
}
