import { describe, expect, it } from "vitest";
import { headerMenu } from "./header-menu";

const link = (label: string, href = `/kategorie/${label.toLowerCase()}`) => ({
  label,
  href,
  external: false,
  children: [],
});
const all = link("Alle Artikel", "/alle");

describe("Menü der Kopfzeile", () => {
  it("kurzes Menü bleibt, mit Suchfeld", () => {
    const links = [link("Salz"), link("Gewürze"), all];
    expect(headerMenu(links)).toEqual({ links, searchField: true });
  });

  it("mittleres Menü bleibt, die Suche wird zur Lupe", () => {
    const links = [...Array.from({ length: 6 }, (_, i) => link(`Kategorie ${i}`)), all];
    expect(headerMenu(links)).toEqual({ links, searchField: false });
  });

  it("zu breites Menü fasst Kategorien zusammen, andere Einträge bleiben", () => {
    const cats = Array.from({ length: 16 }, (_, i) => link(`Mähroboter-Teil ${i}`));
    const group = { ...link("Teile"), children: [link("Akku")] };
    const page = link("Über uns", "/ueber-uns");
    const menu = headerMenu([group, ...cats, all, page]);
    expect(menu.links.map((l) => l.label)).toEqual([
      "Teile",
      "Kategorien",
      "Alle Artikel",
      "Über uns",
    ]);
    expect(menu.links[1]!.children).toEqual(cats);
    expect(menu.searchField).toBe(true);
  });
});
