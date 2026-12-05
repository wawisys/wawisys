import { Bot, Eye, UserRound } from "lucide-react";
import { themeDiff, type DraftChange, type ImportReport, type ShopDesign } from "@wawisys/db";
import { Badge, Button, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { discardDraftAction, openPreviewAction, publishDraftAction } from "./actions";

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(d);

/** Bericht einer Übernahme aus Figma, Claude oder einer Token-Datei (Sprint G5) */
function ImportReportView({ report }: { report: ImportReport }) {
  const groups = [
    ["Übernommen", report.applied, "text-text"],
    ["Angepasst", report.adjusted, "text-warning-text"],
    ["Nicht möglich", report.unsupported, "text-muted"],
  ] as const;
  return (
    <details className="mt-1">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-text">
        Bericht der Übernahme ({report.applied.length} übernommen, {report.adjusted.length}{" "}
        angepasst, {report.unsupported.length} nicht möglich)
      </summary>
      <div className="space-y-2 pb-1">
        {groups.map(([title, items, tone]) =>
          items.length > 0 ? (
            <div key={title}>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
              <ul className={`list-disc pl-5 ${tone}`}>
                {items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </div>
    </details>
  );
}

/** Wer hat wann was am Entwurf geändert – neueste zuerst, Claude farbig abgesetzt */
function ChangeLog({ log }: { log: DraftChange[] }) {
  if (log.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Änderungen am Entwurf</h3>
      <ol className="divide-y divide-border rounded-control border border-border">
        {log.map((change, index) => {
          const Icon = change.claude ? Bot : UserRound;
          return (
            <li key={`${change.at}-${index}`} className="flex gap-3 px-3 py-2.5 text-sm">
              <Icon
                aria-hidden
                className={`mt-0.5 size-4 flex-none ${change.claude ? "text-info" : "text-muted"}`}
              />
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-medium">{change.by}</span>
                  {change.claude ? (
                    <Badge tone="info" className="ml-2">
                      per Claude
                    </Badge>
                  ) : null}
                  <span className="text-muted"> · {when(new Date(change.at))}</span>
                </p>
                <p className="text-muted">
                  {change.note ? `${change.note}. ` : ""}
                  {change.fields.length > 0 ? change.fields.join(", ") : "keine Änderung am Design"}
                </p>
                {change.report ? <ImportReportView report={change.report} /> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Oben auf „Shop gestalten“: Gibt es einen Entwurf, wer hat was geändert, und die drei Knöpfe */
export function DesignStatus({ design, stamp }: { design: ShopDesign; stamp: string }) {
  if (!design.draft) {
    return (
      <Card className="flex flex-wrap items-center gap-3">
        <Badge tone="brand">Veröffentlicht</Badge>
        <p className="text-sm text-muted">
          Kein offener Entwurf. Änderungen unten werden zuerst als Entwurf gespeichert – der Shop
          ändert sich erst, wenn du veröffentlichst.
        </p>
      </Card>
    );
  }
  const changes = themeDiff(design.live, design.draft);
  const latest = design.draftLog[0];
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone="warning">Entwurf</Badge>
        {design.draftByClaude ? <Badge tone="info">mit Claude</Badge> : null}
        {latest ? (
          <span className="text-sm">
            zuletzt geändert von <b>{latest.by}</b>, {when(new Date(latest.at))}
          </span>
        ) : design.draftUpdatedAt ? (
          <span className="text-sm">zuletzt geändert {when(design.draftUpdatedAt)}</span>
        ) : null}
      </div>
      <p className="text-sm">
        {changes.length > 0 ? (
          <>
            Anders als im Shop: <b>{changes.join(", ")}</b>.
          </>
        ) : (
          "Der Entwurf gleicht dem veröffentlichten Design."
        )}
      </p>
      <ChangeLog log={design.draftLog} />
      {design.draftByClaude ? (
        <p className="text-sm text-muted">
          Claude hat an diesem Entwurf gearbeitet. Schau ihn dir in der Vorschau an, bevor du ihn
          veröffentlichst.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {/* Gleicher Tab: „Vorschau beenden“ im Shop führt hierher zurück */}
        <form action={openPreviewAction}>
          <Button type="submit" variant="info">
            <Eye aria-hidden className="size-4" />
            Vorschau öffnen
          </Button>
        </form>
        <form action={publishDraftAction}>
          {/* Hat jemand (z. B. Claude) den Entwurf seitdem geändert, wird nicht veröffentlicht */}
          <input type="hidden" name="draftStamp" value={stamp} />
          <ConfirmButton question="Den Entwurf im Shop veröffentlichen? Alle Besucher sehen ihn sofort.">
            Veröffentlichen
          </ConfirmButton>
        </form>
        <form action={discardDraftAction}>
          <ConfirmButton
            variant="danger"
            question="Den Entwurf verwerfen? Der Shop bleibt, wie er ist."
          >
            Verwerfen
          </ConfirmButton>
        </form>
      </div>
      <p className="text-xs text-muted">
        Der Vorschau-Link gilt 24 Stunden und zeigt den Entwurf nur dir – Suchmaschinen sehen ihn
        nicht. Ändert jemand den Entwurf, während diese Seite offen ist, wird erst nach dem Neuladen
        veröffentlicht.
      </p>
    </Card>
  );
}
