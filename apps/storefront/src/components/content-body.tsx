import Link from "next/link";
import { Fragment } from "react";
import { parseContent, type Inline } from "@wawisys/db/content";
import { ConsentEmbed } from "./consent-embed";

/*
 * Text einer Inhaltsseite oder eines Beitrags (U3) als React-Elemente – nur die Blöcke des
 * eigenen Formats, kein HTML. Eigene Pfade bekommen das Präfix des Shops (lokal /s/<slug>).
 */
function Inlines({ parts, base }: { parts: Inline[]; base: string }) {
  return parts.map((part, i) => {
    if (part.type === "bold") return <strong key={i}>{part.text}</strong>;
    if (part.type === "link")
      return part.href.startsWith("/") ? (
        <Link key={i} href={`${base}${part.href}`} className="text-brand underline">
          {part.text}
        </Link>
      ) : (
        <a
          key={i}
          href={part.href}
          className="text-brand underline"
          {...(part.href.startsWith("http")
            ? { rel: "noopener noreferrer", target: "_blank" }
            : {})}
        >
          {part.text}
        </a>
      );
    return <Fragment key={i}>{part.text}</Fragment>;
  });
}

export function ContentBody({ source, base }: { source: string; base: string }) {
  return (
    <div className="space-y-5 leading-relaxed">
      {parseContent(source).map((block, i) => {
        switch (block.type) {
          case "h2":
            return (
              <h2 key={i} className="pt-2 font-display text-2xl font-semibold">
                {block.text}
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} className="pt-1 font-display text-xl font-semibold">
                {block.text}
              </h3>
            );
          case "ul":
          case "ol": {
            const List = block.type;
            return (
              <List
                key={i}
                className={`space-y-1 pl-5 ${block.type === "ul" ? "list-disc" : "list-decimal"}`}
              >
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inlines parts={item} base={base} />
                  </li>
                ))}
              </List>
            );
          }
          case "img":
            return (
              // eslint-disable-next-line @next/next/no-img-element -- Bild aus dem eigenen Speicher, ohne Bildoptimierung
              <img
                key={i}
                src={block.src}
                alt={block.alt}
                loading="lazy"
                className="w-full rounded-card"
              />
            );
          case "embed":
            return <ConsentEmbed key={i} kind={block.kind} id={block.id} />;
          default:
            return (
              <p key={i}>
                {block.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 ? <br /> : null}
                    <Inlines parts={line} base={base} />
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
