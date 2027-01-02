/*
 * Videos von wawisys auf YouTube (Kanal @wawisys). Das Vorschaubild liegt in public/videos/ der Apps
 * (web und admin), damit vor dem Klick nichts von Google geladen wird.
 */

export interface WawisysVideo {
  /** YouTube-ID */
  id: string;
  title: string;
  /** Kurzbeschreibung für Suchmaschinen (VideoObject) */
  description: string;
  /** Hochgeladen (ISO 8601) */
  uploadDate: string;
  /** Länge (ISO 8601) */
  duration: string;
}

export const VIDEO_SHOP_OPENING: WawisysVideo = {
  id: "KDI_HOyyEu0",
  title: "Online-Shop eröffnen: 7 Pflichtpunkte bis zum Start (Anleitung)",
  description:
    "Anleitung in gut einer Minute: welche Pflichtpunkte vor dem Start eines Online-Shops erledigt sein müssen und wie die Prüfliste in wawisys dabei hilft.",
  uploadDate: "2026-12-28T06:03:29-08:00",
  duration: "PT1M9S",
};

export const VIDEO_PRODUCT_CREATE: WawisysVideo = {
  id: "-1SPYZmnGjY",
  title: "Artikel im Online-Shop anlegen: Varianten, Bilder und Bestand",
  description:
    "Anleitung in gut einer Minute: einen Artikel mit Varianten, Bildern und Preis anlegen, den Bestand als Wareneingang einbuchen und das Ergebnis im Shop sehen.",
  uploadDate: "2026-12-29T05:45:32-08:00",
  duration: "PT1M9S",
};

export const VIDEO_SELF_HOSTING: WawisysVideo = {
  id: "lz6SO40V7nE",
  title: "Warenwirtschaft selbst hosten: wawisys mit Docker installieren",
  description:
    "Anleitung in gut 80 Sekunden: die Open-Source-Warenwirtschaft mit Online-Shop von GitHub laden und mit Docker Compose auf dem eigenen Linux-Server installieren.",
  uploadDate: "2026-12-29T10:29:31-08:00",
  duration: "PT1M23S",
};

export const VIDEO_SHOP_DESIGN: WawisysVideo = {
  id: "bU2ldhPTTjY",
  title: "Shop-Design anpassen ohne Code: Farben, Schrift und Banner",
  description:
    "Anleitung in unter einer Minute: Hauptfarbe, Schrift, Ecken und Banner des Online-Shops ändern, in der Handy-Vorschau prüfen und das neue Design veröffentlichen.",
  uploadDate: "2026-12-30T06:11:48-08:00",
  duration: "PT53S",
};

export const VIDEO_ORDER_PROCESSING: WawisysVideo = {
  id: "zNVJNhlYUfU",
  title: "Bestellung im Online-Shop abwickeln: Zahlung, Versand, Rechnung",
  description:
    "Anleitung in unter einer Minute: vom Kauf im Shop über den Zahlungseingang bis zu Versand, Mail mit Rechnung und Ausbuchung aus dem Bestand.",
  uploadDate: "2026-12-29T11:28:02-08:00",
  duration: "PT54S",
};

export const VIDEO_SEO: WawisysVideo = {
  id: "NR1deqID7PY",
  title: "SEO für deinen Online-Shop: Titel, Beschreibung und Search Console",
  description:
    "Anleitung in unter einer Minute: SEO-Befunde finden, Suchbegriff, Titel und Meta-Beschreibung eines Artikels eintragen und den Shop mit der Google Search Console verbinden.",
  uploadDate: "2027-01-01T21:49:12-08:00",
  duration: "PT57S",
};

/** Vorschaubild aus public/videos/ */
export function videoPoster(video: WawisysVideo): string {
  return `/videos/${video.id}.jpg`;
}

/** Adresse auf YouTube (zum Teilen und für Suchmaschinen) */
export function videoUrl(video: WawisysVideo): string {
  return `https://www.youtube.com/watch?v=${video.id}`;
}
