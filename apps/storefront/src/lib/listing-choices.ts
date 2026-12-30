import type { ListingTrait } from "@wawisys/db";

/* Filter über der Artikelliste (Sprint W7): Gerätemodelle und Kategorien mit Anzahl der Artikel. */

export interface Choice {
  value: string;
  name: string;
  count: number;
}

function choices(names: Map<string, string>, counts: Map<string, number>, keep?: string) {
  return [...names].flatMap(([value, name]): Choice[] => {
    const count = counts.get(value) ?? 0;
    return count > 0 || value === keep ? [{ value, name, count }] : [];
  });
}

/**
 * Wählbare Werte. Jede Gruppe zählt mit der Auswahl der anderen; was dann keinen Artikel mehr hat,
 * fällt weg. `brand`: nur Modelle, die damit beginnen, und ohne sie im Namen – so bleiben
 * Typnummern draußen, die nur für die Suche am Artikel stehen.
 */
export function listingChoices(
  traits: ListingTrait[],
  selected: { model?: string | undefined; category?: string | undefined },
  brand = "",
): { models: Choice[]; categories: Choice[] } {
  const prefix = brand.trim() ? `${brand.trim()} `.toLowerCase() : "";
  const models = new Map<string, string>();
  const categories = new Map<string, string>();
  const perModel = new Map<string, number>();
  const perCategory = new Map<string, number>();
  const add = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);

  for (const { category, models: fits } of traits) {
    if (category) categories.set(category.slug, category.name);
    if (category && (!selected.model || fits.includes(selected.model)))
      add(perCategory, category.slug);
    for (const model of new Set(fits)) {
      if (!model.toLowerCase().startsWith(prefix) || model.length <= prefix.length) continue;
      models.set(model, model.slice(prefix.length));
      if (!selected.category || category?.slug === selected.category) add(perModel, model);
    }
  }
  const sorted = new Map(
    [...models].sort((a, b) => a[1].localeCompare(b[1], "de", { numeric: true })),
  );
  return {
    models: choices(sorted, perModel, selected.model),
    categories: choices(categories, perCategory, selected.category),
  };
}
