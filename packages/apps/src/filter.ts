import type { App, AppStatus, Category } from "./catalog";

export interface AppFilter {
  query: string;
  category: Category | "all";
  wirktIn: ("admin" | "shop")[];
  anbieter: ("wawisys" | "partner")[];
  /** „live“ schließt eingebaute Apps ein */
  status: ("live" | "installed" | "soon")[];
  kostenlos: boolean;
}

export const EMPTY_FILTER: AppFilter = {
  query: "",
  category: "all",
  wirktIn: [],
  anbieter: [],
  status: [],
  kostenlos: false,
};

/** Status für eine Firma: installierte Apps werden „installed“ */
export function statusOf(app: App, installed: ReadonlySet<string>): AppStatus {
  return installed.has(app.id) ? "installed" : app.status;
}

/** Ohne Suche und Filter – nur dann zeigt die Liste „Empfohlen“ */
export function isPlain(filter: AppFilter): boolean {
  return (
    filter.category === "all" &&
    filter.query.trim() === "" &&
    filter.wirktIn.length === 0 &&
    filter.anbieter.length === 0 &&
    filter.status.length === 0 &&
    !filter.kostenlos
  );
}

export function filterApps(
  apps: readonly App[],
  filter: AppFilter,
  installed: ReadonlySet<string> = new Set(),
): App[] {
  const q = filter.query.trim().toLowerCase();
  return apps.filter((app) => {
    const status = statusOf(app, installed);
    return (
      (filter.category === "all" || app.kategorie === filter.category) &&
      (q === "" || `${app.name} ${app.kurz}`.toLowerCase().includes(q)) &&
      (filter.wirktIn.length === 0 || app.wirktIn.some((w) => filter.wirktIn.includes(w))) &&
      (filter.anbieter.length === 0 || filter.anbieter.includes(app.anbieter)) &&
      (filter.status.length === 0 ||
        filter.status.includes(status === "builtin" ? "live" : status)) &&
      (!filter.kostenlos || app.preis === "kostenlos")
    );
  });
}

/** Anzahl je Kategorie (für die Chips), „all“ = alle */
export function countByCategory(apps: readonly App[]): Record<Category | "all", number> {
  const counts = { all: apps.length } as Record<Category | "all", number>;
  for (const app of apps) counts[app.kategorie] = (counts[app.kategorie] ?? 0) + 1;
  return counts;
}
