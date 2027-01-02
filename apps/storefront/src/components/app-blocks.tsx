import type { BlockPosition, ShopAppBlock } from "@wawisys/db";
import { AppEmbed } from "./app-embed";
import { ContentBody } from "./content-body";

/**
 * Blöcke verbundener Apps auf der Artikelseite (Sprint F3). Die App liefert nur Daten; Aussehen und
 * Markup kommen vom Shop, fremder Code landet nie in der Seite.
 */
export function AppBlocks({
  blocks,
  position,
  base,
  center,
}: {
  blocks: ShopAppBlock[];
  position: BlockPosition;
  base: string;
  center: boolean;
}) {
  return blocks
    .filter((b) => b.position === position)
    .map(({ installationId, developerName, privacyUrl, content }) => (
      <section
        key={installationId}
        data-app-block=""
        className={`mt-12 max-w-2xl space-y-4 break-words ${center ? "mx-auto" : ""}`}
      >
        {content.title ? (
          <h2 className="font-display text-xl font-semibold">{content.title}</h2>
        ) : null}
        {content.text ? <ContentBody source={content.text} base={base} /> : null}
        {content.table ? (
          // Breite Tabellen rollen in sich, nicht die Seite
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label={content.title ?? "Tabelle"}
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border">
                  {content.table.columns.map((c, i) => (
                    <th key={i} scope="col" className="py-2 pr-4 font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {content.table.rows.map((row, i) => (
                  <tr key={i} className="border-b border-border">
                    {row.map((cell, j) => (
                      <td key={j} className="py-2 pr-4">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {content.embed ? (
          <AppEmbed {...content.embed} provider={developerName} privacyUrl={privacyUrl} />
        ) : null}
      </section>
    ));
}
