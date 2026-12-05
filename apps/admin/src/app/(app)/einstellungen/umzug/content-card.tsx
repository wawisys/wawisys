"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Button, Card, cn, Field, Input } from "@wawisys/ui";
import type { ContentImportReport } from "@/lib/jobs/content-import";
import { startContentImportAction, type ContentImportState } from "./content-actions";

/*
 * Umzug von Seiten und Blog (U3b): WordPress über die REST-API, sonst über die Sitemap. Alles
 * kommt als Entwurf unter „Content“; alte Adressen leiten weiter.
 */
export function ContentCard({
  defaultUrl,
  running,
  report,
  failed,
  bare = false,
}: {
  defaultUrl: string;
  running: boolean;
  report: ContentImportReport | null;
  failed: string | null;
  /** Ohne eigenen Rahmen (im Assistenten steht die Karte in einer anderen) */
  bare?: boolean;
}) {
  const [state, action, pending] = useActionState<ContentImportState, FormData>(
    startContentImportAction,
    {},
  );
  return (
    <Card className={cn("space-y-4", bare && "border-0 bg-transparent p-0 sm:p-0")}>
      <div>
        <h2 className="font-medium">Seiten und Blog</h2>
        <p className="text-sm text-muted">
          Holt „Über uns“, FAQ, Blogbeiträge und andere Inhaltsseiten aus deinem bisherigen Shop –
          aus WordPress/WooCommerce direkt, aus Shopify, Shopware und anderen Systemen über die
          Sitemap. Bilder kommen mit, Videos werden zur Zwei-Klick-Lösung. Alles landet als Entwurf
          unter „Content“; die alten Adressen leiten auf die neuen weiter. Rechtsseiten (Impressum,
          AGB, Datenschutz) kommen nur als Entwurf mit Hinweis.
        </p>
      </div>
      <form action={action} className="space-y-3">
        <Field label="Adresse deines bisherigen Shops" htmlFor="content-url">
          <Input
            id="content-url"
            name="url"
            type="url"
            inputMode="url"
            placeholder="https://mein-shop.de"
            defaultValue={defaultUrl}
            required
          />
        </Field>
        {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            name="mode"
            value="dryrun"
            variant="secondary"
            disabled={pending || running}
          >
            Probelauf
          </Button>
          <Button type="submit" name="mode" value="import" disabled={pending || running}>
            Übernehmen
          </Button>
        </div>
      </form>
      {running ? (
        <Alert tone="info">Läuft … das kann bei vielen Seiten einige Minuten dauern.</Alert>
      ) : null}
      {failed ? <Alert tone="danger">Abgebrochen: {failed}</Alert> : null}
      {report && !running ? (
        <div role="status" className="space-y-2 rounded-card border border-border p-3 text-sm">
          <p className="font-medium">
            {report.mode === "dryrun" ? "Probelauf" : "Übernommen"} von {report.site} (
            {report.via === "wordpress" ? "WordPress" : "Sitemap"})
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted">
            <li>
              {report.pages} Seiten, {report.posts} Blogbeiträge
            </li>
            {report.mode === "import" ? (
              <li>
                {report.created} neu, {report.updated} abgeglichen · {report.images.added} Bilder
                {report.images.failed ? ` (${report.images.failed} nicht ladbar)` : ""} ·{" "}
                {report.redirects} Weiterleitungen
              </li>
            ) : (
              <li>etwa {report.images.added} Bilder</li>
            )}
            {report.legal.length > 0 ? (
              <li>Rechtsseiten (nur Entwurf): {report.legal.join(", ")}</li>
            ) : null}
          </ul>
          {report.warnings.length > 0 ? (
            <details>
              <summary className="min-h-11 cursor-pointer py-2">
                {report.warnings.length} Hinweise
              </summary>
              <ul className="list-disc pl-5 text-muted">
                {report.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          ) : null}
          {report.mode === "import" ? (
            <Link href="/inhalte" className="font-medium underline">
              Zu „Content“ – prüfen und veröffentlichen
            </Link>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
