"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, type FormEvent } from "react";
import type { ImportReport } from "@wawisys/db";
import { Alert, Button, Card, cn, Field, Input } from "@wawisys/ui";
import {
  importShopwareDesignAction,
  importSiteDesignAction,
  type SiteDesignState,
} from "./design-actions";

/*
 * Umzug, Schritt Design (Phase U): bisheriges Design übernehmen – von der Website (U1), aus einem
 * Theme-Export oder aus Shopware (U2) – oder mit der wawisys-Vorlage starten. Übernommen wird in
 * den Entwurf; veröffentlicht wird unter „Shop gestalten“.
 */

const MAX_EXPORT = 30 * 1024 * 1024;

export function DesignCard({
  defaultUrl,
  allowed,
  shopware,
  takeOnly = false,
  bare = false,
}: {
  /** Adresse eines schon verbundenen Shops */
  defaultUrl: string;
  /** Tarif Shop oder Team */
  allowed: boolean;
  /** Shopware 6 ist verbunden – Theme-Einstellungen direkt lesbar */
  shopware: boolean;
  /** Im Umzugs-Assistenten ist „übernehmen“ schon gewählt – ohne eigene Auswahl */
  takeOnly?: boolean;
  /** Ohne eigenen Rahmen (im Assistenten steht die Karte in einer anderen) */
  bare?: boolean;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<"take" | "template">(allowed ? "take" : "template");
  const [site, siteAction, sitePending] = useActionState<SiteDesignState, FormData>(
    importSiteDesignAction,
    {},
  );
  const [sw, swAction, swPending] = useActionState<SiteDesignState, FormData>(
    importShopwareDesignAction,
    {},
  );
  const [upload, setUpload] = useState<SiteDesignState>({});
  const [uploading, setUploading] = useState(false);
  // Angezeigt wird der Bericht des zuletzt gestarteten Wegs
  const [last, setLast] = useState<"site" | "shopware" | "upload" | null>(null);
  const report =
    (last === "site" ? site.report : last === "shopware" ? sw.report : upload.report) ?? null;

  async function uploadExport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLast("upload");
    const file = new FormData(event.currentTarget).get("export");
    if (!(file instanceof File) || file.size === 0)
      return setUpload({ error: "Bitte eine Datei wählen." });
    if (file.size > MAX_EXPORT)
      return setUpload({ error: "Die Datei darf höchstens 30 MB groß sein." });
    setUploading(true);
    try {
      const response = await fetch("/einstellungen/umzug/theme-export", {
        method: "PUT",
        body: file,
        headers: { "x-file-name": encodeURIComponent(file.name) },
      });
      const body = (await response.json().catch(() => null)) as SiteDesignState | null;
      setUpload(
        response.ok && body?.report
          ? { report: body.report }
          : { error: body?.error ?? "Hochladen fehlgeschlagen." },
      );
      if (response.ok) router.refresh();
    } catch {
      setUpload({ error: "Hochladen fehlgeschlagen. Bitte prüfe die Verbindung." });
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className={cn("space-y-4", bare && "border-0 bg-transparent p-0 sm:p-0")}>
      {takeOnly ? null : (
        <div>
          <h2 className="font-medium">Design</h2>
          <p className="text-sm text-muted">
            Soll dein Shop aussehen wie bisher, oder möchtest du mit der wawisys-Vorlage neu
            starten?
          </p>
        </div>
      )}
      <fieldset className={takeOnly ? "hidden" : "space-y-2"}>
        <legend className="sr-only">Design wählen</legend>
        {[
          {
            id: "take" as const,
            label: "Mein bisheriges Design übernehmen",
            text: allowed
              ? "Wir lesen Farben, Schriften, Ecken, Knopfstil und Logo aus deiner bisherigen Website oder einem Theme-Export und legen daraus einen Entwurf an."
              : "Gibt es ab dem Tarif Shop.",
          },
          {
            id: "template" as const,
            label: "Mit der wawisys-Vorlage starten",
            text: "Schlicht, schnell und geprüft – Farben, Schriften und Logo stellst du unter „Shop gestalten“ ein.",
          },
        ].map((option) => (
          <label
            key={option.id}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-border p-3 has-[:checked]:border-brand"
          >
            <input
              type="radio"
              name="design-choice"
              value={option.id}
              checked={choice === option.id}
              disabled={option.id === "take" && !allowed}
              onChange={() => setChoice(option.id)}
              className="mt-0.5 size-5 accent-brand"
            />
            <span>
              <span className="block font-medium">{option.label}</span>
              <span className="block text-sm text-muted">{option.text}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {choice === "template" ? (
        <Link
          href="/einstellungen/shop"
          className="inline-flex min-h-11 items-center rounded-control bg-brand px-4 text-sm font-medium text-brand-contrast"
        >
          Zu „Shop gestalten“
        </Link>
      ) : (
        <div className="space-y-6">
          <form action={siteAction} onSubmit={() => setLast("site")} className="space-y-3">
            <h3 className="text-sm font-medium">Von deiner Website</h3>
            <Field label="Adresse deines bisherigen Shops" htmlFor="site-url">
              <Input
                id="site-url"
                name="url"
                type="url"
                inputMode="url"
                placeholder="https://mein-shop.de"
                defaultValue={site.url ?? defaultUrl}
                required
              />
            </Field>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" name="owner" required className="mt-0.5 size-5 accent-brand" />
              <span>
                Die Website gehört mir bzw. meiner Firma, und ich darf ihr Design und Logo
                verwenden.
              </span>
            </label>
            {site.error ? <Alert tone="danger">{site.error}</Alert> : null}
            <Button type="submit" disabled={sitePending}>
              {sitePending ? "Liest die Website aus …" : "Design auslesen"}
            </Button>
          </form>

          <form onSubmit={uploadExport} className="space-y-3 border-t border-border pt-4">
            <h3 className="text-sm font-medium">Oder aus einem Theme-Export</h3>
            <p className="text-sm text-muted">
              Shopify: Onlineshop → Themes → „…“ → „Theme-Datei herunterladen“ (ZIP aus der Mail).
              WordPress: die <code>theme.json</code> deines Block-Themes. Außerdem Design-Tokens
              (JSON) aus Figma oder Tokens Studio.
            </p>
            <Field label="Datei (ZIP oder JSON, höchstens 30 MB)" htmlFor="theme-export">
              <input
                id="theme-export"
                name="export"
                type="file"
                accept=".zip,.json,application/zip,application/json"
                required
                className="block min-h-11 w-full text-sm"
              />
            </Field>
            {upload.error ? <Alert tone="danger">{upload.error}</Alert> : null}
            <Button type="submit" variant="primary" disabled={uploading}>
              {uploading ? "Liest den Export …" : "Export übernehmen"}
            </Button>
          </form>

          {shopware ? (
            <form
              action={swAction}
              onSubmit={() => setLast("shopware")}
              className="space-y-3 border-t border-border pt-4"
            >
              <h3 className="text-sm font-medium">Oder direkt aus Shopware</h3>
              <p className="text-sm text-muted">
                Liest die Theme-Einstellungen deines Verkaufskanals über die bestehende Verbindung.
              </p>
              {sw.error ? <Alert tone="danger">{sw.error}</Alert> : null}
              <Button type="submit" variant="primary" disabled={swPending}>
                {swPending ? "Liest Shopware …" : "Design aus Shopware übernehmen"}
              </Button>
            </form>
          ) : null}

          <p className="text-xs text-muted">
            Übernommen werden Gestaltungs-Einstellungen, kein fremdes HTML oder CSS – so bleibt dein
            Shop schnell, barrierearm und rechtssicher. Ergebnis ist ein Entwurf; live geht er erst,
            wenn du ihn veröffentlichst.
          </p>
        </div>
      )}

      {report ? <Report report={report} /> : null}
    </Card>
  );
}

function Report({ report }: { report: ImportReport }) {
  return (
    <div role="status" className="space-y-3 rounded-card border border-border p-3 text-sm">
      <p className="font-medium">Entwurf angelegt aus {report.source}</p>
      {(
        [
          ["Übernommen", report.applied],
          ["Angepasst", report.adjusted],
          ["Nicht möglich / Hinweise", report.unsupported],
        ] as const
      ).map(([title, lines]) =>
        lines.length > 0 ? (
          <div key={title}>
            <p className="font-medium">{title}</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      <Link
        href="/einstellungen/shop"
        className="inline-flex min-h-11 items-center rounded-control bg-brand px-4 font-medium text-brand-contrast"
      >
        Entwurf ansehen und veröffentlichen
      </Link>
    </div>
  );
}
