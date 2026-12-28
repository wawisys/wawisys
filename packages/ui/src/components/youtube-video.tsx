"use client";

import { useState } from "react";
import { cn } from "../cn";
import { videoPoster, videoUrl, type WawisysVideo } from "../videos";

/*
 * YouTube-Video mit Vorschaubild (Zwei-Klick-Lösung): Bis zum Klick lädt nichts von YouTube oder
 * Google – das Bild kommt vom eigenen Server. Der Klick lädt den Player von youtube-nocookie.com
 * und startet das Video sofort. Die CSP der App muss frame-src für youtube-nocookie.com erlauben.
 */
export function YouTubeVideo({
  video,
  privacyHref,
  className,
}: {
  video: WawisysVideo;
  /** Link zur Datenschutzerklärung für den Hinweis unter dem Video */
  privacyHref: string;
  className?: string;
}) {
  const [playing, setPlaying] = useState(false);
  return (
    <figure className={cn("space-y-2", className)} data-video={video.id}>
      <div className="relative aspect-video overflow-hidden rounded-card border border-border bg-surface-2">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&modestbranding=1`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group absolute inset-0 size-full cursor-pointer"
            aria-label={`Video abspielen: ${video.title}`}
          >
            <img
              src={videoPoster(video)}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-brand text-brand-contrast shadow-lg transition group-hover:scale-105">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-1 size-8 fill-current">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </span>
          </button>
        )}
      </div>
      <figcaption className="text-sm text-muted">
        {video.title}.{" "}
        {playing ? null : (
          <>
            Beim Abspielen lädt YouTube (Google) das Video, dabei geht deine IP-Adresse an Google –{" "}
            <a href={privacyHref} className="underline">
              Datenschutz
            </a>
            . Oder direkt{" "}
            <a href={videoUrl(video)} className="underline" target="_blank" rel="noopener">
              auf YouTube ansehen
            </a>
            .
          </>
        )}
      </figcaption>
    </figure>
  );
}
