"use client";

import { useState } from "react";
import type { EmbedKind } from "@wawisys/db/content";

/*
 * Zwei-Klick-Einbettung (Phase U, U3): Bis zum Klick lädt nichts von YouTube, Vimeo oder Google –
 * erst der Klick lädt den Inhalt (Einwilligung je Inhalt, nichts wird gespeichert). YouTube ohne
 * Cookies (youtube-nocookie.com), Vimeo mit dnt=1.
 */

const PROVIDERS: Record<
  EmbedKind,
  { name: string; label: string; privacy: string; src: (id: string) => string; ratio: string }
> = {
  youtube: {
    name: "YouTube (Google Ireland Limited)",
    label: "Video laden",
    privacy: "https://policies.google.com/privacy",
    src: (id) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`,
    ratio: "aspect-video",
  },
  vimeo: {
    name: "Vimeo (Vimeo.com, Inc., USA)",
    label: "Video laden",
    privacy: "https://vimeo.com/privacy",
    src: (id) => `https://player.vimeo.com/video/${encodeURIComponent(id)}?dnt=1`,
    ratio: "aspect-video",
  },
  maps: {
    name: "Google Maps (Google Ireland Limited)",
    label: "Karte laden",
    privacy: "https://policies.google.com/privacy",
    src: (q) => `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`,
    ratio: "aspect-[4/3]",
  },
};

interface EmbedProps {
  kind: EmbedKind;
  id: string;
  /**
   * Vorschaubild vom eigenen Server (Sprint Q10, /media/_video/…). Mit Vorschaubild zeigt die
   * Fläche das Bild mit Abspiel-Knopf und kurzem Hinweis, nach dem Tipp startet das Video gleich.
   */
  poster?: string;
  /** Füllt die umgebende Fläche (Galerie) statt eines eigenen Seitenverhältnisses */
  fill?: boolean;
  /** Beschreibung für Screenreader */
  title?: string;
}

export function ConsentEmbed({ kind, id, poster, fill = false, title }: EmbedProps) {
  const [loaded, setLoaded] = useState(false);
  const [posterOk, setPosterOk] = useState(true);
  const p = PROVIDERS[kind];
  const box = fill ? "size-full" : `${p.ratio} w-full rounded-card`;
  if (loaded) {
    // Nach dem Tipp gleich abspielen – der Tipp war die Einwilligung
    const src =
      poster && kind !== "maps"
        ? `${p.src(id)}${kind === "vimeo" ? "&" : "?"}autoplay=1`
        : p.src(id);
    return (
      <div className={`${box} overflow-hidden`}>
        <iframe
          src={src}
          title={title || (kind === "maps" ? `Karte: ${id}` : `Video von ${p.name}`)}
          className="size-full border-0"
          loading="lazy"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }
  if (poster)
    return (
      <div data-video-vorschau className={`${box} relative overflow-hidden bg-surface-2`}>
        {posterOk ? (
          // eslint-disable-next-line @next/next/no-img-element -- Vorschaubild aus /media/_video
          <img
            src={poster}
            alt=""
            loading="lazy"
            onError={() => setPosterOk(false)}
            className="absolute inset-0 size-full object-cover"
          />
        ) : null}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-text/45 p-4 text-center">
          <button
            type="button"
            onClick={() => setLoaded(true)}
            aria-label={title ? `Video abspielen: ${title}` : "Video abspielen"}
            className="shop-button flex min-h-12 items-center gap-2 rounded-button px-5 font-medium"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-current">
              <path d="M8 5v14l11-7z" />
            </svg>
            Video abspielen
          </button>
          <p className="max-w-sm text-xs text-surface">
            Beim Abspielen werden Daten an {p.name} übertragen.{" "}
            <a href={p.privacy} target="_blank" rel="noopener noreferrer" className="underline">
              Datenschutz
            </a>
          </p>
        </div>
      </div>
    );
  return (
    <div
      className={`${box} flex flex-col items-center justify-center gap-3 border border-border bg-surface-2 p-4 text-center text-sm`}
    >
      <p className="max-w-md text-muted">
        Hier ist ein Inhalt von {p.name} eingebunden. Beim Laden werden Daten an den Anbieter
        übertragen.{" "}
        <a href={p.privacy} target="_blank" rel="noopener noreferrer" className="underline">
          Datenschutz des Anbieters
        </a>
      </p>
      <button
        type="button"
        onClick={() => setLoaded(true)}
        className="shop-button min-h-11 rounded-button px-5 font-medium"
      >
        {p.label}
      </button>
    </div>
  );
}
