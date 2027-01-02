import { API_SCOPES, isApiScope, type CustomAppInstallation } from "@wawisys/db";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { removeInstallationAction } from "./eigene/actions";

const DATE = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

/** Apps von Entwicklern, denen diese Firma Zugriff gegeben hat (Sprint F1), samt Verlauf */
export function ConnectedApps({
  installations,
  canManage,
  openable,
}: {
  installations: CustomAppInstallation[];
  canManage: boolean;
  /** Verbindungen mit eigener Seite, die diese Person öffnen darf (F2) */
  openable: string[];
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
          </li>
        ))}
      </ul>
    </Card>
  );
}
