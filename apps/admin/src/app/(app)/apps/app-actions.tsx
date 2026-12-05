"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Alert, AppIcon, Button, buttonClass, PermissionList, type AppIconTone } from "@wawisys/ui";
import { installAppAction, notifyAppAction, uninstallAppAction } from "./actions";

export interface ActionApp {
  id: string;
  name: string;
  kuerzel: string;
  ton: AppIconTone;
  ziel?: string;
  permissions: { label: string; scope: string; access: "lesen" | "schreiben" }[];
}

type Mode =
  | { kind: "install"; canInstall: boolean }
  | { kind: "installed"; canUninstall: boolean; connectedVia?: string }
  | { kind: "builtin" }
  | { kind: "soon"; notified: boolean };

/**
 * Knöpfe der Detailseite; `compact` für die Sticky-Leiste am Handy (ohne Entfernen). Das Sheet
 * hängt hier und nicht an den Knöpfen – nach dem Installieren wechseln die Knöpfe auf
 * „installiert“, die Erfolgsmeldung soll trotzdem stehen bleiben.
 */
export function AppActions({
  app,
  mode,
  tenantName,
  compact = false,
}: {
  app: ActionApp;
  mode: Mode;
  tenantName: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ActionButtons app={app} mode={mode} compact={compact} onInstall={() => setOpen(true)} />
      {open ? (
        <InstallSheet app={app} tenantName={tenantName} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function ActionButtons({
  app,
  mode,
  compact,
  onInstall,
}: {
  app: ActionApp;
  mode: Mode;
  compact: boolean;
  onInstall: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: (id: string) => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action(app.id);
      if (!result.ok) return setError(result.error ?? "Das hat nicht geklappt.");
      router.refresh();
    });
  }

  if (mode.kind === "builtin") {
    return (
      <Link href={app.ziel ?? "/mehr"} className={buttonClass("primary")}>
        Einrichten
      </Link>
    );
  }

  if (mode.kind === "soon") {
    return mode.notified ? (
      <span className="inline-flex min-h-11 items-center gap-2 text-sm text-muted">
        <Check aria-hidden className="size-4" /> Wir sagen Bescheid
      </span>
    ) : (
      <>
        <Button variant="secondary" disabled={pending} onClick={() => run(notifyAppAction)}>
          Benachrichtigen, wenn verfügbar
        </Button>
        {error ? <ErrorText text={error} /> : null}
      </>
    );
  }

  if (mode.kind === "installed") {
    return (
      <>
        {app.ziel ? (
          <Link href={app.ziel} className={buttonClass("primary")}>
            Öffnen
          </Link>
        ) : null}
        {!compact && mode.canUninstall && !mode.connectedVia ? (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`${app.name} entfernen? Die Freigabe endet sofort.`)) {
                run(uninstallAppAction);
              }
            }}
          >
            Entfernen
          </Button>
        ) : null}
        {!compact && mode.connectedVia ? (
          <p className="w-full text-sm text-muted">
            Verbunden über {mode.connectedVia} – trennen kannst du dort.
          </p>
        ) : null}
        {error ? <ErrorText text={error} /> : null}
      </>
    );
  }

  if (!mode.canInstall) {
    return <p className="text-sm text-muted">Installieren dürfen Inhaber und Verwaltung.</p>;
  }

  return <Button onClick={onInstall}>Installieren</Button>;
}

function ErrorText({ text }: { text: string }) {
  return (
    <p role="alert" className="w-full text-sm text-danger">
      {text}
    </p>
  );
}

/** Installieren: am Handy als Blatt von unten, ab md als Dialog */
function InstallSheet({
  app,
  tenantName,
  onClose,
}: {
  app: ActionApp;
  tenantName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const titleId = useId();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await installAppAction(app.id);
      if (!result.ok) return setError(result.error);
      setDone(true);
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center">
      <button
        type="button"
        aria-label="Schließen"
        className="absolute inset-0 bg-ink/40"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-md space-y-5 rounded-t-card bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lg md:rounded-card"
      >
        <div aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-border md:hidden" />
        {done ? (
          <div className="space-y-4 text-center">
            <div
              aria-hidden
              className="mx-auto grid size-12 place-items-center rounded-full bg-brand-soft text-brand-text"
            >
              <Check className="size-6" />
            </div>
            <h2 id={titleId} className="text-lg font-semibold">
              {app.name} ist installiert
            </h2>
            <p className="text-sm text-muted">Du findest sie unter Einstellungen → Apps.</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              {app.ziel ? (
                <Link href={app.ziel} className={buttonClass("primary")} data-autofocus>
                  Öffnen
                </Link>
              ) : null}
              <Button variant="secondary" onClick={onClose}>
                Fertig
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <AppIcon label={app.kuerzel} tone={app.ton} />
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-lg font-semibold">
                  {app.name} installieren
                </h2>
                <p className="text-sm text-muted">
                  in <b className="text-text">{tenantName}</b>
                </p>
              </div>
              <button
                type="button"
                aria-label="Schließen"
                className={buttonClass("ghost", "min-h-9 px-2")}
                onClick={onClose}
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
            <div>
              <p className="mb-1 text-sm text-muted">Die App bekommt diese Rechte:</p>
              <PermissionList items={app.permissions} />
            </div>
            <p className="rounded-control bg-surface-2 p-3 text-sm text-muted">
              Eine App bekommt nie mehr Rechte als du selbst. Entfernen kannst du sie jederzeit
              unter Einstellungen → Apps – die Freigabe endet dann sofort.
            </p>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={onClose}>
                Abbrechen
              </Button>
              <Button onClick={confirm} disabled={pending} data-autofocus>
                {pending ? "Wird installiert …" : "Erlauben und installieren"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
