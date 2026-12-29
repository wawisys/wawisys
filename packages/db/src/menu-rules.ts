import { contentPath, safeHref } from "./content-rules.js";
import { LEGAL_PAGES, WITHDRAW_PATH } from "./legal-rules.js";

/*
 * Menüs des Shops (Phase N, N2): Kopfzeile, Fußzeile 1 und Fußzeile 2, vom Händler zusammengestellt.
 * Ein Eintrag verweist auf eine Kategorie, Seite, einen Beitrag, den Blog, „Alle Artikel“,
 * „Alle Bewertungen“ (R4), eine
 * Rechtsseite, die Vertragsfunktionen (Widerruf, Kündigung, Mein Abo) oder einen eigenen Link. Die
 * Kopfzeile erlaubt eine Ebene Untermenü. Gibt es kein gespeichertes Menü, gilt das Standardmenü.
 * Pflichteinträge – die Rechtsseiten in Fußzeile 1, „Vertrag widerrufen“ und „Verträge hier
 * kündigen“ in Fußzeile 2 – lassen sich verschieben, aber nicht löschen oder umbenennen; fehlen sie,
 * hängt withRequired sie an. Reine Funktionen; Speichern in queries/content.ts.
 */

export const MENU_LOCATIONS = ["header", "footer", "footer2"] as const;
export type MenuLocation = (typeof MENU_LOCATIONS)[number];

export const MENU_LOCATION_LABELS: Record<MenuLocation, string> = {
  header: "Kopfzeile",
  footer: "Fußzeile 1",
  footer2: "Fußzeile 2",
};

export const MENU_KINDS = [
  "category",
  "page",
  "post",
  "blog",
  "all",
  "reviews",
  "link",
  "legal",
  "withdraw",
  "cancel",
  "account",
] as const;
export type MenuKind = (typeof MENU_KINDS)[number];

export type LegalKey = keyof typeof LEGAL_PAGES;

export interface MenuItem {
  /** Kennung im Editor (Verschieben, Löschen) */
  id: string;
  kind: MenuKind;
  /** ID der Kategorie, Seite oder des Beitrags; bei „legal“ der Schlüssel der Rechtsseite */
  ref?: string;
  /** Eigene Beschriftung; leer = Name der Kategorie bzw. Titel der Seite */
  label?: string;
  /** Nur bei „link“: http(s), mailto oder eigener Pfad */
  href?: string;
  /** Untermenü (nur Kopfzeile, eine Ebene) */
  children?: MenuItem[];
}

export const MENU_LIMITS = {
  // Untermenüs bis 40 Einträge (z. B. alle Kategorien); der Shop zeigt ab 9 zwei Spalten
  header: { items: 12, children: 40 },
  footer: { items: 20, children: 0 },
  footer2: { items: 10, children: 0 },
  label: 40,
} as const;

/** Bezeichnungen für Admin und Fehlermeldungen */
export const MENU_KIND_LABELS: Record<MenuKind, string> = {
  category: "Kategorie",
  page: "Seite",
  post: "Beitrag",
  blog: "Blog",
  all: "Alle Artikel",
  reviews: "Alle Bewertungen",
  link: "Eigener Link",
  legal: "Rechtsseite",
  withdraw: "Widerruf",
  cancel: "Kündigung",
  account: "Mein Abo",
};

/** Pflichteinträge je Ort – gesetzlich vorgeschrieben, Wortlaut fest */
const REQUIRED: Record<MenuLocation, Pick<MenuItem, "kind" | "ref">[]> = {
  header: [],
  footer: (Object.keys(LEGAL_PAGES) as LegalKey[]).map((ref) => ({ kind: "legal", ref })),
  footer2: [{ kind: "withdraw" }, { kind: "cancel" }],
};

/** Eintrag mit festem Wortlaut: nicht löschen, nicht umbenennen */
export function isLocked(item: Pick<MenuItem, "kind">): boolean {
  return item.kind === "legal" || item.kind === "withdraw" || item.kind === "cancel";
}

const same = (a: Pick<MenuItem, "kind" | "ref">, b: Pick<MenuItem, "kind" | "ref">) =>
  a.kind === b.kind && (a.ref ?? "") === (b.ref ?? "");

/** Fehlende Pflichteinträge hinten anhängen (gespeicherte Menüs aus der Zeit davor, Fehler) */
export function withRequired(location: MenuLocation, items: MenuItem[]): MenuItem[] {
  const present = items.flatMap((i) => [i, ...(i.children ?? [])]);
  const missing = REQUIRED[location].filter((r) => !present.some((p) => same(p, r)));
  return [...items, ...missing.map((r) => ({ id: `${r.kind}${r.ref ? `-${r.ref}` : ""}`, ...r }))];
}

/** Was der Shop gerade verlinken kann */
export interface MenuSources {
  categories: { id: string; name: string; slug: string }[];
  /** Nur veröffentlichte; `menu` = alte Einstellung je Seite (für das Standardmenü) */
  pages: { id: string; title: string; slug: string; menu: "none" | "header" | "footer" }[];
  posts: { id: string; title: string; slug: string }[];
  /** Shop hat Abos: dann „Verträge hier kündigen“ und „Mein Abo“ */
  subscriptions: boolean;
  /** Bewertungen im Shop an: dann „Alle Bewertungen“ (R4) */
  reviews?: boolean;
}

export interface MenuLink {
  label: string;
  /** Pfad im Shop (ohne Shop-Präfix) oder volle Adresse bei externen Links */
  href: string;
  external: boolean;
  children: MenuLink[];
}

/**
 * Standardmenü: Kopfzeile mit Kategorien, Alle Artikel und Seiten; Fußzeile 1 mit Seiten, Blog und
 * den Rechtsseiten; Fußzeile 2 mit Widerruf, Kündigung und Mein Abo.
 */
export function defaultMenu(location: MenuLocation, sources: MenuSources): MenuItem[] {
  const pages = (where: "header" | "footer") =>
    sources.pages
      .filter((p) => p.menu === where)
      .map((p): MenuItem => ({ id: `page-${p.id}`, kind: "page", ref: p.id }));
  if (location === "footer2")
    return [
      { id: "withdraw", kind: "withdraw" },
      { id: "cancel", kind: "cancel" },
      { id: "account", kind: "account" },
    ];
  if (location === "footer") {
    return withRequired("footer", [
      ...pages("footer"),
      ...(sources.posts.length > 0 ? [{ id: "blog", kind: "blog" as const }] : []),
    ]);
  }
  const categories = sources.categories.map((c): MenuItem => ({
    id: `category-${c.id}`,
    kind: "category",
    ref: c.id,
  }));
  const rest: MenuItem[] = [{ id: "all", kind: "all" }, ...pages("header")];
  if (categories.length + rest.length <= MENU_LIMITS.header.items) return [...categories, ...rest];
  // Zu viele für die oberste Ebene: wie im Shop unter „Kategorien“ (führt zu Alle Artikel) –
  // so bleibt oben Platz für eigene Einträge, und das Menü lässt sich unverändert speichern
  return [
    {
      id: "categories",
      kind: "all",
      label: "Kategorien",
      children: categories.slice(0, MENU_LIMITS.header.children),
    },
    ...rest,
  ];
}

function resolveOne(item: MenuItem, sources: MenuSources): Omit<MenuLink, "children"> | null {
  const own = item.label?.trim();
  switch (item.kind) {
    case "category": {
      const c = sources.categories.find((x) => x.id === item.ref);
      return c ? { label: own || c.name, href: `/kategorie/${c.slug}`, external: false } : null;
    }
    case "page": {
      const p = sources.pages.find((x) => x.id === item.ref);
      return p
        ? { label: own || p.title, href: contentPath("page", p.slug), external: false }
        : null;
    }
    case "post": {
      const p = sources.posts.find((x) => x.id === item.ref);
      return p ? { label: own || p.title, href: `/blog/${p.slug}`, external: false } : null;
    }
    case "blog":
      return sources.posts.length > 0
        ? { label: own || "Blog", href: "/blog", external: false }
        : null;
    case "all":
      return { label: own || "Alle Artikel", href: "/alle", external: false };
    case "reviews":
      return sources.reviews
        ? { label: own || "Alle Bewertungen", href: "/bewertungen", external: false }
        : null;
    case "link": {
      const href = item.href ? safeHref(item.href) : null;
      if (!href || !own) return null;
      return { label: own, href, external: !href.startsWith("/") };
    }
    // Feste Wortlaute: eigene Beschriftung zählt hier nicht
    case "legal": {
      const page = LEGAL_PAGES[item.ref as LegalKey];
      return page ? { label: page.title, href: `/${page.path}`, external: false } : null;
    }
    case "withdraw":
      return { label: "Vertrag widerrufen", href: `/${WITHDRAW_PATH}`, external: false };
    case "cancel":
      return sources.subscriptions
        ? { label: "Verträge hier kündigen", href: "/kuendigen", external: false }
        : null;
    case "account":
      return sources.subscriptions
        ? { label: own || "Mein Abo", href: "/abo", external: false }
        : null;
  }
}

/**
 * Menü für den Shop: Einträge, deren Ziel fehlt (Seite offline, Kategorie ohne sichtbare Artikel),
 * fallen weg; ihr Untermenü rückt eine Ebene hoch, damit nichts verschwindet.
 */
export function resolveMenu(items: MenuItem[], sources: MenuSources): MenuLink[] {
  const out: MenuLink[] = [];
  for (const item of items) {
    const children = (item.children ?? [])
      .map((child) => resolveOne(child, sources))
      .filter((c): c is Omit<MenuLink, "children"> => c !== null)
      .map((c) => ({ ...c, children: [] }));
    const link = resolveOne(item, sources);
    if (link) out.push({ ...link, children });
    else out.push(...children);
  }
  return out;
}

/** Aufbau prüfen (nach dem Zod-Schema im Admin) – deutsche Meldung oder null */
export function checkMenu(location: MenuLocation, items: MenuItem[]): string | null {
  const limits = MENU_LIMITS[location];
  const where = MENU_LOCATION_LABELS[location];
  if (items.length > limits.items) return `Höchstens ${limits.items} Einträge in der ${where}.`;
  const present = items.flatMap((i) => [i, ...(i.children ?? [])]);
  const missing = REQUIRED[location].find((r) => !present.some((p) => same(p, r)));
  if (missing) return `Pflichteintrag fehlt in der ${where}: ${requiredName(missing)}.`;
  if (location !== "footer" && present.some((p) => p.kind === "legal"))
    return "Rechtsseiten gehören in die Fußzeile 1.";
  const check = (item: MenuItem, depth: number): string | null => {
    const name = item.label?.trim() || MENU_KIND_LABELS[item.kind];
    if ((item.label ?? "").length > MENU_LIMITS.label)
      return `„${name.slice(0, 20)}…“: Beschriftung höchstens ${MENU_LIMITS.label} Zeichen.`;
    if (["category", "page", "post", "legal"].includes(item.kind) && !item.ref)
      return `${MENU_KIND_LABELS[item.kind]} ohne Ziel – bitte auswählen oder entfernen.`;
    if (item.kind === "link") {
      if (!item.label?.trim()) return "Eigener Link ohne Beschriftung.";
      if (!item.href || !safeHref(item.href))
        return `„${name}“: Adresse muss mit https://, mailto: oder / beginnen.`;
    }
    const children = item.children ?? [];
    if (children.length > 0) {
      if (depth > 0 || limits.children === 0)
        return location === "header"
          ? "Untermenüs gehen nur eine Ebene tief."
          : `Die ${where} hat keine Untermenüs.`;
      if (children.length > limits.children)
        return `„${name}“: höchstens ${limits.children} Einträge im Untermenü.`;
      for (const child of children) {
        const error = check(child, depth + 1);
        if (error) return error;
      }
    }
    return null;
  };
  for (const item of items) {
    const error = check(item, 0);
    if (error) return error;
  }
  return null;
}

function requiredName(item: Pick<MenuItem, "kind" | "ref">): string {
  if (item.kind === "legal") return LEGAL_PAGES[item.ref as LegalKey]?.title ?? "Rechtsseite";
  return item.kind === "withdraw" ? "Vertrag widerrufen" : "Verträge hier kündigen";
}
