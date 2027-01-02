"use client";

import { useState } from "react";

/*
 * Interaktiver Inhalt einer App (Sprint F3), z. B. ein Größenrechner. Wie bei Videos lädt erst der
 * Klick etwas vom Anbieter. Der Rahmen hat keinen Zugriff auf den Shop, seine Cookies oder den
 * Warenkorb (sandbox ohne allow-same-origin).
 */
export function AppEmbed({
  url,
  label,
  height,
  provider,
  privacyUrl,
}: {
  url: string;
  label: string;
  height: number;
  provider: string;
  privacyUrl: string | null;
}) {
  const [loaded, setLoaded] = useState(false);
  if (loaded)
    return (
      <iframe
        src={url}
        title={label}
        sandbox="allow-scripts allow-forms allow-popups"
        referrerPolicy="no-referrer"
        className="w-full rounded-card border border-border bg-surface"
        style={{ height }}
      />
    );
  return (
    <div className="space-y-3 rounded-card border border-border bg-surface-2 p-4 text-sm">
      <button
        type="button"
        onClick={() => setLoaded(true)}
        className="shop-button min-h-11 rounded-button px-5 font-medium"
      >
        {label}
      </button>
      <p className="text-muted">
        Dieser Inhalt kommt von {provider} ({new URL(url).host}). Beim Laden werden Daten, z. B.
        deine IP-Adresse, an den Anbieter übertragen.
        {privacyUrl ? (
          <>
            {" "}
            <a
              href={privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block py-1 underline"
            >
              Datenschutz des Anbieters
            </a>
          </>
        ) : null}
      </p>
    </div>
  );
}
