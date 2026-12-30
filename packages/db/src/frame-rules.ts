import { safeHref } from "./content-rules.js";

/*
 * Rahmen des Shops (Sprint Q8): Top-Leiste über der Kopfzeile und Aufbau der Fußzeile. Der Händler
 * pflegt beides im Bereich „Menü“; die Links der Fußzeile kommen weiter aus menu-rules.ts. Was
 * gespeichert ist und nicht passt, wird zum Standardwert – nie zu einem Fehler im Shop.
 */

/** Icons der Top-Leiste: Schlüssel → Bezeichnung im Admin; gezeichnet werden sie in den Apps */
export const TOPBAR_ICONS = {
  "": "Ohne Icon",
  truck: "Lieferwagen",
  package: "Paket",
  returns: "Rückgabe",
  shield: "Schutzschild",
  lock: "Schloss",
  card: "Zahlung",
  phone: "Telefon",
  mail: "E-Mail",
  chat: "Beratung",
  clock: "Uhr",
  pin: "Standort",
  star: "Stern",
  heart: "Herz",
  check: "Haken",
  percent: "Rabatt",
  gift: "Geschenk",
  leaf: "Blatt",
  wrench: "Werkzeug",
  search: "Lupe",
  info: "Hinweis",
} as const;
export type TopbarIcon = keyof typeof TOPBAR_ICONS;

export interface TopbarItem {
  icon: TopbarIcon;
  text: string;
  /** Leer = kein Link */
  href: string;
}

export interface Topbar {
  enabled: boolean;
  /** Laufschrift statt stehender Hinweise */
  moving: boolean;
  /** #rrggbb; null = Hauptfarbe des Shops */
  background: string | null;
  items: TopbarItem[];
}

export const SOCIAL_NETWORKS = {
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
  pinterest: "Pinterest",
  linkedin: "LinkedIn",
  whatsapp: "WhatsApp",
} as const;
export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;

export interface ShopFooter {
  /** Kurzer Text unter dem Namen */
  text: string;
  showAddress: boolean;
  showEmail: boolean;
  /** Überschriften der beiden Linkspalten (Fußzeile 1 und 2) */
  title1: string;
  title2: string;
  social: Partial<Record<SocialNetwork, string>>;
  /** Letzte Zeile; {jahr} und {shop} werden ersetzt */
  copyright: string;
}

export interface ShopFrame {
  topbar: Topbar;
  footer: ShopFooter;
}

export const FRAME_LIMITS = {
  topbarItems: 6,
  topbarText: 80,
  footerText: 300,
  footerTitle: 40,
  copyright: 120,
  href: 500,
} as const;

/** Startwert der Farbauswahl im Admin */
export const TOPBAR_COLOR_START = "#111827";

export const DEFAULT_FRAME: ShopFrame = {
  topbar: { enabled: false, moving: false, background: null, items: [] },
  footer: {
    text: "",
    showAddress: true,
    showEmail: true,
    title1: "Informationen",
    title2: "Service",
    social: {},
    copyright: "© {jahr} {shop}",
  },
};

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown, max: number, fallback = "") =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const href = (v: unknown) =>
  typeof v === "string" && v.trim() ? (safeHref(v.trim().slice(0, FRAME_LIMITS.href)) ?? "") : "";

export function resolveTopbar(raw: unknown): Topbar {
  const t = record(raw);
  return {
    enabled: bool(t.enabled, false),
    moving: bool(t.moving, false),
    background:
      typeof t.background === "string" && /^#[0-9a-f]{6}$/i.test(t.background)
        ? t.background.toLowerCase()
        : null,
    items: (Array.isArray(t.items) ? t.items : [])
      .map((i): TopbarItem => {
        const item = record(i);
        return {
          icon:
            typeof item.icon === "string" && Object.hasOwn(TOPBAR_ICONS, item.icon)
              ? (item.icon as TopbarIcon)
              : "",
          text: str(item.text, FRAME_LIMITS.topbarText),
          href: href(item.href),
        };
      })
      .filter((i) => i.text !== "")
      .slice(0, FRAME_LIMITS.topbarItems),
  };
}

export function resolveFooter(raw: unknown): ShopFooter {
  const f = record(raw);
  const d = DEFAULT_FRAME.footer;
  const social = record(f.social);
  return {
    text: str(f.text, FRAME_LIMITS.footerText),
    showAddress: bool(f.showAddress, d.showAddress),
    showEmail: bool(f.showEmail, d.showEmail),
    title1: str(f.title1, FRAME_LIMITS.footerTitle, d.title1),
    title2: str(f.title2, FRAME_LIMITS.footerTitle, d.title2),
    social: Object.fromEntries(
      (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[])
        .map((n) => [n, href(social[n])] as const)
        .filter(([, h]) => /^https?:\/\//.test(h)),
    ),
    // Nie leer: Die letzte Zeile nennt immer den Shop
    copyright: str(f.copyright, FRAME_LIMITS.copyright) || d.copyright,
  };
}

/** {jahr} und {shop} einsetzen */
export const copyrightLine = (template: string, shop: string, year: number): string =>
  template.replaceAll("{jahr}", String(year)).replaceAll("{shop}", shop);

/** Eingaben im Admin prüfen, bevor resolve… Unpassendes still verwirft – Meldung oder null */
export function checkTopbar(raw: unknown): string | null {
  const t = record(raw);
  const items = Array.isArray(t.items) ? t.items.map(record) : [];
  if (items.length > FRAME_LIMITS.topbarItems)
    return `Höchstens ${FRAME_LIMITS.topbarItems} Hinweise.`;
  for (const [i, item] of items.entries()) {
    if (!str(item.text, 1000)) return `Hinweis ${i + 1}: Text fehlt.`;
    if (str(item.text, 1000).length > FRAME_LIMITS.topbarText)
      return `Hinweis ${i + 1}: höchstens ${FRAME_LIMITS.topbarText} Zeichen.`;
    if (typeof item.href === "string" && item.href.trim() && !href(item.href))
      return `Hinweis ${i + 1}: Link muss mit https://, mailto: oder / beginnen.`;
  }
  if (t.enabled === true && items.length === 0)
    return "Bitte mindestens einen Hinweis eintragen oder die Leiste ausschalten.";
  return null;
}

export function checkFooter(raw: unknown): string | null {
  const social = record(record(raw).social);
  for (const [key, label] of Object.entries(SOCIAL_NETWORKS)) {
    const value = social[key];
    if (typeof value === "string" && value.trim() && !/^https?:\/\//.test(href(value)))
      return `${label}: Adresse muss mit https:// beginnen.`;
  }
  return null;
}
