import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle, ExternalLink } from "lucide-react";
import { schema, shopReadiness, withTenant } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";
import { IndexingForm, LiveForm } from "./live-form";

export const metadata: Metadata = { title: "Shop eröffnen" };

export default async function GoLivePage() {
  const { tenant } = await requirePermission("shop:publish");
  const { items, shop } = await withTenant(db, tenant.tenantId, async (tx) => ({
    items: await shopReadiness(tx),
    shop: (await tx.select().from(schema.shops))[0],
  }));
  const live = shop?.status === "live";
  const indexing = shop?.searchIndexing ?? true;
  const ready = items.every((i) => !i.required || i.done);
  const url = shop ? shopUrl(shop.slug) : null;

  return (
    <>
      <PageHeader title="Shop eröffnen" />
      <div className="space-y-6">
        <Card className="space-y-3">
          <p className="font-medium">
            {live ? "Dein Shop ist geöffnet." : "Dein Shop ist im Entwurf (Vorschau)."}
          </p>
          <p className="text-sm text-muted">
            {live
              ? indexing
                ? "Bestellungen sind echt, Suchmaschinen dürfen den Shop aufnehmen."
                : "Bestellungen sind echt, Suchmaschinen bleiben draußen (noindex)."
              : "Besucher sehen einen Vorschau-Hinweis, Bestellungen sind Testbestellungen, Suchmaschinen bleiben draußen."}
          </p>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
            >
              {url.replace(/^https?:\/\//, "")}
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          ) : null}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">Suchmaschinen</h2>
          <p className="text-sm text-muted">
            {indexing
              ? "Aufnahme eingeschaltet: Sobald der Shop geöffnet ist, dürfen Suchmaschinen alle Seiten, Artikel und Kategorien aufnehmen."
              : "Aufnahme ausgeschaltet: Alle Seiten, Artikel und Kategorien stehen auf noindex, auch wenn der Shop geöffnet ist."}
          </p>
          <IndexingForm indexing={indexing} />
        </Card>

        <Card className="space-y-4">
          <h2 className="font-medium">Vor dem Eröffnen</h2>
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.key} className="flex gap-3">
                {item.done ? (
                  <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
                ) : (
                  <Circle aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
                )}
                <div className="min-w-0 text-sm">
                  <Link href={item.href} className="font-medium hover:underline">
                    {item.label}
                  </Link>
                  {item.required ? null : <span className="text-muted"> (empfohlen)</span>}
                  <span className="sr-only">{item.done ? " – erledigt" : " – offen"}</span>
                  <p className="text-muted">{item.hint}</p>
                </div>
              </li>
            ))}
          </ul>
          <LiveForm live={live} ready={ready} />
          {!live && !ready ? (
            <p className="text-sm text-muted">
              Eröffnen geht, sobald alle Pflichtpunkte erledigt sind.
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
