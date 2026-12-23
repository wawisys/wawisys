/*
 * Umbenannte Blog-Adressen (alt → neu). next.config.ts leitet sie dauerhaft (308) weiter, damit
 * Links und Suchmaschinen-Einträge erhalten bleiben. Ohne Importe, weil die Konfiguration sie lädt.
 */
export const RENAMED_POSTS: Record<string, string> = {
  "wawisys-ist-da": "warenwirtschaft-und-online-shop",
  "umzug-zu-wawisys": "shop-umzug",
  "team-und-rollen": "rollen-und-rechte",
  "archiv-weclapp-plentyone": "alte-rechnungen-uebernehmen",
  "blog-start": "wawisys-blog",
};
