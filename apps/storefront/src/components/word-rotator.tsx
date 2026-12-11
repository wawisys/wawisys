"use client";

import { useEffect, useState } from "react";

const INTERVAL_MS = 2200;

/**
 * Wechselndes Wort (Phase W, Wort-Wechsler). Screenreader lesen alle Wörter auf einmal (sr-only im
 * Abschnitt), das sichtbare Wort ist für sie ausgeblendet. Bei „weniger Bewegung“ steht das erste.
 */
export function WordRotator({ words }: { words: string[] }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (words.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % words.length), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [words.length]);
  return (
    <span aria-hidden className="inline-grid max-w-full text-brand">
      {words.map((word, i) => (
        <span
          key={`${i}-${word}`}
          className={`col-start-1 row-start-1 min-w-0 wrap-break-word hyphens-auto transition-all duration-500 motion-reduce:transition-none ${
            i === index ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          {word}
        </span>
      ))}
    </span>
  );
}
