import { Fragment } from "react";
import { parseLegalText } from "@wawisys/db/legal";

/** Rechtstext des Händlers als Überschriften, Absätze und Listen – nur Text, kein HTML. */
export function LegalText({ source }: { source: string }) {
  return (
    <div className="space-y-4 leading-relaxed">
      {parseLegalText(source).map((block, i) => {
        if (block.type === "h1")
          return (
            <h2 key={i} className="pt-2 font-display text-2xl font-semibold">
              {block.text}
            </h2>
          );
        if (block.type === "h2")
          return (
            <h3 key={i} className="pt-2 font-display text-lg font-semibold">
              {block.text}
            </h3>
          );
        if (block.type === "ul")
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {block.items.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          );
        return (
          <p key={i}>
            {block.text.split("\n").map((line, j) => (
              <Fragment key={j}>
                {j > 0 ? <br /> : null}
                {line}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
