import { FONT_PAIRS, HOME_LAYOUTS, type ThemeVersion } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { restoreVersionAction } from "./actions";

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(d);

/** Die letzten veröffentlichten Designs; „In den Entwurf laden“ – live erst nach dem Veröffentlichen */
export function VersionsList({ versions }: { versions: ThemeVersion[] }) {
  if (versions.length === 0) return null;
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-medium">Frühere Versionen</h2>
        <p className="text-sm text-muted">
          Die letzten {versions.length} veröffentlichten Designs. Eine Version wird in den Entwurf
          geladen – du prüfst sie in der Vorschau und veröffentlichst sie wieder.
        </p>
      </div>
      <ul className="divide-y divide-border">
        {versions.map((version, index) => (
          <li key={version.id} className="flex flex-wrap items-center gap-3 py-3">
            <span
              aria-hidden
              className="size-6 flex-none rounded-full border border-border"
              style={{ background: version.theme.brandColor }}
            />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">
                {when(version.publishedAt)}
                {index === 0 ? " · im Shop" : ""}
              </p>
              <p className="text-muted">
                {HOME_LAYOUTS[version.theme.homeLayout].label} ·{" "}
                {FONT_PAIRS[version.theme.fontPair].label}
                {version.publishedBy ? ` · ${version.publishedBy}` : ""}
                {version.byClaude ? " · Entwurf per Claude" : ""}
              </p>
            </div>
            {index > 0 ? (
              <form action={restoreVersionAction}>
                <input type="hidden" name="versionId" value={version.id} />
                <ConfirmButton
                  variant="secondary"
                  question="Diese Version in den Entwurf laden? Ein offener Entwurf wird ersetzt."
                >
                  In den Entwurf laden
                </ConfirmButton>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
