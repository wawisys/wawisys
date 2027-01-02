import {
  API_SCOPES,
  BLOCK_POSITIONS,
  isApiScope,
  type AppBlockStatus,
  type CustomAppInstallation,
} from "@wawisys/db";
import { Badge, Button, buttonClass, Card } from "@wawisys/ui";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import {
  refreshBlocksAction,
  removeInstallationAction,
  setBlockPositionAction,
} from "./eigene/actions";

const DATE = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

/** Apps von Entwicklern, denen diese Firma Zugriff gegeben hat (Sprint F1), samt Verlauf */
export function ConnectedApps({
  installations,
  canManage,
  openable,
  blocks,
}: {
  installations: CustomAppInstallation[];
  canManage: boolean;
  /** Verbindungen mit eigener Seite, die diese Person öffnen darf (F2) */
  openable: string[];
  /** Stand der Shop-Blöcke je Verbindung (F3) */
  blocks: Map<string, AppBlockStatus>;
}) {
  if (installations.length === 0) return null;
  return (
    <Card className="mb-6 p-0 sm:p-0">
      <h2 className="px-4 pt-4 font-medium">Verbundene Apps von Entwicklern</h2>
      <ul className="divide-y divide-border">
        {installations.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="break-words">
                <span className="font-medium">{i.appName}</span>
                <span className="text-muted"> von {i.developerName}</span>{" "}
                {i.removedAt ? (
                  <Badge>entfernt</Badge>
                ) : i.connectedAt ? null : (
                  <Badge>wird eingerichtet</Badge>
                )}
              </p>
              <p className="text-xs text-muted">
                {i.scopes.map((s) => (isApiScope(s) ? API_SCOPES[s] : s)).join(", ")}
              </p>
              <p className="text-xs text-muted">
                verbunden {DATE.format(i.installedAt)}
                {i.removedAt
                  ? ` · entfernt ${DATE.format(i.removedAt)}`
                  : i.lastUsedAt
                    ? ` · zuletzt benutzt ${DATE.format(i.lastUsedAt)}`
                    : ""}
              </p>
            </div>
            {openable.includes(i.id) ? (
              <Link href={`/apps/seite/${i.id}`} className={buttonClass("primary")}>
                Öffnen
              </Link>
            ) : null}
            {canManage && !i.removedAt ? (
              <form action={removeInstallationAction}>
                <input type="hidden" name="id" value={i.id} />
                <ConfirmButton
                  variant="secondary"
                  question={`„${i.appName}“ entfernen? Der Zugang endet sofort.`}
                >
                  Entfernen
                </ConfirmButton>
              </form>
            ) : null}
            {i.blockUrl && !i.removedAt ? (
              <ShopBlock installation={i} status={blocks.get(i.id)} canManage={canManage} />
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const TIME = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

/** Block der App auf der Artikelseite (F3): Platz wählen, Stand sehen, neu laden */
function ShopBlock({
  installation: i,
  status,
  canManage,
}: {
  installation: CustomAppInstallation;
  status: AppBlockStatus | undefined;
  canManage: boolean;
}) {
  const field = `block-${i.id}`;
  return (
    <div className="w-full space-y-2 rounded-control bg-surface-2 p-3" data-shop-block="">
      {canManage ? (
        <div className="flex flex-wrap items-end gap-2">
          <form action={setBlockPositionAction} className="flex min-w-0 flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={i.id} />
            <div className="min-w-0 space-y-1">
              <label htmlFor={field} className="text-sm font-medium">
                Block im Shop
              </label>
              <select
                id={field}
                name="position"
                key={i.blockPosition ?? "aus"}
                defaultValue={i.blockPosition ?? ""}
                className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
              >
                <option value="">Nicht zeigen</option>
                {Object.entries(BLOCK_POSITIONS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="secondary">
              Speichern
            </Button>
          </form>
          {i.blockPosition && status ? (
            <form action={refreshBlocksAction}>
              <input type="hidden" name="id" value={i.id} />
              <Button type="submit" variant="secondary">
                Neu laden
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
      <p className="text-xs text-muted">
        {!i.blockPosition
          ? "Der Block steht nicht im Shop."
          : !status
            ? "Noch nichts geladen. Öffne einen Artikel im Shop, nach einigen Sekunden erscheint der Block beim nächsten Aufruf."
            : `${status.shown} Artikel mit Block${
                status.lastFetchedAt ? `, zuletzt geladen ${TIME.format(status.lastFetchedAt)}` : ""
              }${status.pending > 0 ? `, ${status.pending} werden geladen` : ""}.`}
      </p>
      {i.blockPosition && status?.error ? (
        <p className="break-words text-xs text-danger">Letzter Fehler der App: {status.error}</p>
      ) : null}
    </div>
  );
}
