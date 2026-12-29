import type { MenuLink } from "@wawisys/db/menu";

/*
 * Kopfzeile am Rechner: eine Zeile neben Logo, Suche und Warenkorb. Die Breite wird aus den
 * Beschriftungen geschätzt – der Server kennt die echte nicht, und so springt beim Laden nichts.
 */

/** Platz für das Menü in Pixeln: mit Lupe bzw. mit offenem Suchfeld */
const ROOM = { icon: 780, field: 600 };
const CHAR = 7.5;
const GAP = 20;

export const menuWidth = (links: MenuLink[]) =>
  links.reduce((sum, l) => sum + l.label.length * CHAR + GAP, 0);

/**
 * Zu breites Menü: Kategorien ohne Untermenü wandern in einen Eintrag „Kategorien“, an die Stelle
 * der ersten. Passt es, bleibt alles, wie der Händler es angelegt hat.
 */
export function headerMenu(links: MenuLink[]): { links: MenuLink[]; searchField: boolean } {
  const loose = (l: MenuLink) => l.href.startsWith("/kategorie/") && l.children.length === 0;
  let shown = links;
  if (menuWidth(links) > ROOM.icon && links.filter(loose).length > 1) {
    const at = links.findIndex(loose);
    shown = links.flatMap((l, i) =>
      i === at
        ? [{ label: "Kategorien", href: "/alle", external: false, children: links.filter(loose) }]
        : loose(l)
          ? []
          : [l],
    );
  }
  return { links: shown, searchField: menuWidth(shown) <= ROOM.field };
}
