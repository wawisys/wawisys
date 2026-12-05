import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Repeat, Route } from "lucide-react";
import { getImportSource, listJobs, withTenant } from "@wawisys/db";
import { Badge, buttonClass, Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { PROVIDERS, type Provider } from "@/lib/importers";
import { limitsOf } from "@/lib/plan";
import { allowed, requirePermission } from "@/lib/session";
import { loadUmzugState } from "@/lib/umzug-state";
import { UMZUG_STEPS } from "@/lib/umzug-steps";
import { AutoRefresh } from "@/components/auto-refresh";
import { CONTENT_IMPORT_JOB, type ContentImportReport } from "@/lib/jobs/content-import";
import { ContentCard } from "./content-card";
import { DesignCard } from "./design-card";

export const metadata: Metadata = { title: "Umzug" };

const HINTS: Record<Provider, string> = {
  shopify: "App im Shopify Dev Dashboard, Client-ID und Secret",
  woocommerce: "REST-API-Schlüssel mit Leserechten aus WooCommerce",
  shopware: "Integration mit Leserechten aus Shopware 6 (fürs Design auch Themes)",
  plenty: "REST-Benutzer mit Leserechten (ab Vertrag Expand)",
  weclapp: "API-Token eines Benutzers mit Leserechten",
  billbee: "Benutzername und API-Passwort aus Billbee",
};

/** Auswahl der Quelle; jede Quelle hat ihre eigene Seite mit demselben Ablauf */
export default async function UmzugPage() {
  const context = await requirePermission("import:run");
  const { tenant } = context;
  const contentJob = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => (await listJobs(tx, CONTENT_IMPORT_JOB, 1))[0] ?? null,
  );
  const contentRunning = contentJob?.status === "queued" || contentJob?.status === "running";
  const connected = await withTenant(db, tenant.tenantId, async (tx) => {
    const result: Partial<Record<Provider, string>> = {};
    for (const provider of Object.keys(PROVIDERS) as Provider[]) {
      const source = await getImportSource(tx, provider);
      if (source) result[provider] = source.shopName ?? source.shopDomain;
    }
    return result;
  });
  // Schritt Design (Phase U): Adresse des verbundenen Shops vorschlagen
  const shopDomain = (["shopify", "woocommerce", "shopware"] as const)
    .map((p) => connected[p])
    .find(Boolean);
  const mayDesign = allowed(context, "shop:design");
  const maySubscriptions = allowed(context, "subscriptions:write");
  const designAllowed = mayDesign && (await limitsOf(tenant.tenantId)).limits.design;
  const wizard = await loadUmzugState(tenant.tenantId);
  const wizardDone = wizard.steps.filter((s) => s.done).length;
  const wizardStep = wizard.steps.find((s) => s.key === wizard.current)!;

  return (
    <>
      <PageHeader title="Umzug" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Artikel, Bilder, Bestand und Kunden aus deinem bisherigen Shop übernehmen – mit
          Weiterleitungen der alten Adressen, damit Suchmaschinen-Platzierungen erhalten bleiben.
          Aus Warenwirtschaften kommen Artikel, Bestand und Kunden. Für andere Quellen hilft der
          CSV-Import unter Artikel.
        </p>
        <Card className="flex flex-wrap items-center gap-4">
          <Route aria-hidden className="size-6 shrink-0 text-brand" />
          <div className="min-w-0 flex-1">
            <h2 className="font-medium">Umzugs-Assistent</h2>
            <p className="text-sm text-muted">
              {wizard.plan
                ? `${wizardDone} von ${UMZUG_STEPS.length} Schritten erledigt – als Nächstes: ${wizardStep.title}`
                : "Führt Schritt für Schritt durch den Umzug: verbinden, Probelauf, Design, Import, Vorschau, Abgleich am Umzugstag und Domain."}
            </p>
          </div>
          <Link href="/einstellungen/umzug/assistent" className={buttonClass("primary")}>
            {wizard.plan ? "Fortsetzen" : "Starten"}
          </Link>
        </Card>
        <h2 className="text-sm font-medium text-muted">Oder einzeln</h2>
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {(Object.keys(PROVIDERS) as Provider[]).map((provider) => (
              <li key={provider}>
                <Link
                  href={`/einstellungen/umzug/${provider}`}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-bg"
                >
                  <span className="flex-1">
                    <span className="block font-medium">{PROVIDERS[provider].label}</span>
                    <span className="block text-sm text-muted">
                      {connected[provider] ? `Verbunden: ${connected[provider]}` : HINTS[provider]}
                    </span>
                  </span>
                  {connected[provider] ? <Badge tone="brand">Verbunden</Badge> : null}
                  <ChevronRight aria-hidden className="size-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        {maySubscriptions ? (
          <Card className="flex flex-wrap items-center gap-4">
            <Repeat aria-hidden className="size-6 shrink-0 text-brand" />
            <div className="min-w-0 flex-1">
              <h2 className="font-medium">Abos umziehen</h2>
              <p className="text-sm text-muted">
                Laufende Kundenabos aus Seal Subscriptions, Recharge, Appstle oder Stripe per CSV
                übernehmen – mit Termin, Inhalt und Preis.
              </p>
            </div>
            <Link href="/abos/umzug" className={buttonClass("secondary")}>
              Abos umziehen
            </Link>
          </Card>
        ) : null}
        <ContentCard
          defaultUrl={
            shopDomain && shopDomain.includes(".")
              ? `https://${shopDomain.replace(/^https?:\/\//, "")}`
              : ""
          }
          running={contentRunning}
          report={(contentJob?.result as ContentImportReport | null) ?? null}
          failed={
            contentJob?.status === "failed" ? (contentJob.error ?? "unbekannter Fehler") : null
          }
        />
        {contentRunning ? <AutoRefresh intervalMs={3000} /> : null}
        {mayDesign ? (
          <DesignCard
            defaultUrl={
              shopDomain && shopDomain.includes(".")
                ? `https://${shopDomain.replace(/^https?:\/\//, "")}`
                : ""
            }
            allowed={designAllowed}
            shopware={Boolean(connected.shopware)}
          />
        ) : null}
      </div>
    </>
  );
}
