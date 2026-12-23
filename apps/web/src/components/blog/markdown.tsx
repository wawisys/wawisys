import Link from "next/link";
import type { Block, Inline } from "@/lib/blog/markdown";

/** Gibt das kleine Blog-Markdown als React-Elemente aus – nie als HTML-Zeichenkette */
export function Markdown({ blocks }: { blocks: Block[] }) {
  return (
    <div className="flex flex-col gap-4 text-[1.0625rem] leading-relaxed">
      {blocks.map((block, index) => {
        switch (block.type) {
          case "h2":
            return (
              <h2 key={index} className="mt-6 text-2xl font-semibold tracking-tight">
                <Inlines parts={block.content} />
              </h2>
            );
          case "h3":
            return (
              <h3 key={index} className="mt-3 text-xl font-semibold">
                <Inlines parts={block.content} />
              </h3>
            );
          case "p":
            return (
              <p key={index} className="text-muted">
                <Inlines parts={block.content} />
              </p>
            );
          case "ul":
          case "ol": {
            const List = block.type;
            return (
              <List
                key={index}
                className={`flex flex-col gap-2 pl-6 text-muted ${block.type === "ul" ? "list-disc" : "list-decimal"} marker:text-brand`}
              >
                {block.items.map((item, i) => (
                  <li key={i} className="pl-1">
                    <Inlines parts={item} />
                  </li>
                ))}
              </List>
            );
          }
        }
      })}
    </div>
  );
}

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((part, index) => {
    if (part.type === "strong")
      return (
        <strong key={index} className="font-semibold text-text">
          {part.text}
        </strong>
      );
    if (part.type === "link") {
      const className = "font-medium text-brand underline underline-offset-2 hover:no-underline";
      return part.href.startsWith("/") ? (
        <Link key={index} href={part.href} className={className}>
          {part.text}
        </Link>
      ) : (
        <a key={index} href={part.href} className={className}>
          {part.text}
        </a>
      );
    }
    return part.text;
  });
}
