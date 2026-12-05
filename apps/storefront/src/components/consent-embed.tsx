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

export function ConsentEmbed({ kind, id }: { kind: EmbedKind; id: string }) {
  const [loaded, setLoaded] = useState(false);
  const p = PROVIDERS[kind];
  if (loaded)
    return (
      <div className={`${p.ratio} w-full overflow-hidden rounded-card`}>
        <iframe
          src={p.src(id)}
          title={kind === "maps" ? `Karte: ${id}` : `Video von ${p.name}`}
          className="size-full border-0"
          loading="lazy"
          allow="encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  return (
    <div
      className={`${p.ratio} flex w-full flex-col items-center justify-center gap-3 rounded-card border border-border bg-surface-2 p-4 text-center text-sm`}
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
