import Link from "next/link";
import { readableOn } from "@wawisys/db";
import { announcementSection, blocksOf, settingsOf } from "@wawisys/db/sections";
import { shopHref } from "./data";
import type { Renderer } from "./types";

/**
 * Laufband (W3): Hinweise nebeneinander; laufend als Endlosband (zweite Kopie nur für Sehende),
 * bei „weniger Bewegung“ stehend (globals.css). Schrift passend zum Hintergrund.
 */
export const renderAnnouncement: Renderer<"announcement"> = async (section, { base }) => {
  const s = settingsOf(announcementSection, section);
  const messages = blocksOf(announcementSection, section, "message").filter((m) =>
    m.settings.text.trim(),
  );
  if (messages.length === 0) return null;
  const style = s.background
    ? { background: s.background, color: readableOn(s.background) }
    : { background: "var(--color-brand)", color: "var(--color-brand-contrast)" };
  const list = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-10 px-5">
      {messages.map((m) => (
        <li key={m.id} className="whitespace-nowrap">
          {m.settings.link && !hidden ? (
            <Link
              href={shopHref(base, m.settings.link)}
              className="underline-offset-2 hover:underline"
            >
              {m.settings.text}
            </Link>
          ) : (
            m.settings.text
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <section
      data-wws="laufband"
      aria-label="Hinweise"
      className="overflow-hidden py-2 text-sm font-medium"
      style={style}
    >
      {s.moving ? (
        <div className="shop-marquee flex w-max">
          {list(false)}
          {list(true)}
        </div>
      ) : (
        <div className="flex justify-center overflow-x-auto">{list(false)}</div>
      )}
    </section>
  );
};
