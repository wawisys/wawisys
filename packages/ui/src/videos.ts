/*
 * Videos von wawisys auf YouTube (Kanal @lensuh). Das Vorschaubild liegt in public/videos/ der Apps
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

/** Vorschaubild aus public/videos/ */
export function videoPoster(video: WawisysVideo): string {
  return `/videos/${video.id}.jpg`;
}

/** Adresse auf YouTube (zum Teilen und für Suchmaschinen) */
export function videoUrl(video: WawisysVideo): string {
  return `https://www.youtube.com/watch?v=${video.id}`;
}
