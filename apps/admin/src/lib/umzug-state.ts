import {
  getDesign,
  getImportSource,
  getMigrationPlan,
  listDomains,
  listJobs,
  schema,
  withTenant,
  type ImportSource,
  type Job,
  type MigrationPlan,
} from "@wawisys/db";
import { db } from "./db";
import { isProvider, PROVIDERS, type Provider } from "./importers";
import { CONTENT_IMPORT_JOB } from "./jobs/content-import";
import { SHOP_IMPORT_JOB } from "./jobs/shop-import";
import { currentStep, umzugSteps, type UmzugFacts, type UmzugStep } from "./umzug-steps";

/* Stand des Umzugs-Assistenten (U4) aus der Datenbank – für die Seite und für Claude (MCP). */

export interface UmzugState {
  plan: MigrationPlan | null;
  provider: Provider | null;
  source: ImportSource | null;
  facts: UmzugFacts;
  steps: UmzugStep[];
  current: UmzugStep["key"];
  /** Laufender Job der Artikel bzw. der Inhalte */
  shopJob: Job | null;
  contentJob: Job | null;
  /** Adresse des bisherigen Shops, soweit bekannt (Design, Seiten) */
  siteUrl: string;
  shopSlug: string | null;
}

/**
 * Fertiger Lauf, der auch etwas gelesen hat. Ein Lauf, der gleich zu Beginn scheitert (falscher
 * Zugang, keine Sitemap), endet ebenfalls mit „done“ – nur mit 0 Artikeln bzw. 0 Seiten.
 */
function finished(job: Job, mode?: string): boolean {
  if (job.status !== "done") return false;
  if (mode && (job.payload as { mode?: string }).mode !== mode) return false;
  const result = (job.result ?? {}) as {
    products?: { total?: number };
    pages?: number;
    posts?: number;
  };
  return job.type === CONTENT_IMPORT_JOB
    ? (result.pages ?? 0) + (result.posts ?? 0) > 0
    : (result.products?.total ?? 0) > 0;
}

const at = (job: Job | undefined) => job?.finishedAt ?? null;

export async function loadUmzugState(tenantId: string): Promise<UmzugState> {
  return withTenant(db, tenantId, async (tx) => {
    const plan = await getMigrationPlan(tx);
    const provider = plan?.provider && isProvider(plan.provider) ? plan.provider : null;
    const source = provider ? await getImportSource(tx, provider) : null;
    const shopJobs = (await listJobs(tx, SHOP_IMPORT_JOB, 30)).filter(
      (j) => (j.payload as { provider?: string }).provider === provider,
    );
    const contentJobs = await listJobs(tx, CONTENT_IMPORT_JOB, 30);
    const design = await getDesign(tx);
    const domains = await listDomains(tx);
    const [shop] = await tx.select().from(schema.shops);

    // Eigenes Design: seit Beginn des Assistenten übernommen (im Entwurf) oder veröffentlicht
    const designImported = Boolean(
      design &&
      plan &&
      (design.draftLog.some((e) => e.report && new Date(e.at) > plan.createdAt) ||
        design.versions.some((v) => v.publishedAt > plan.createdAt)),
    );
    const facts: UmzugFacts = {
      provider,
      kind: provider ? PROVIDERS[provider].kind : null,
      connected: Boolean(source),
      dryrunAt: at(shopJobs.find((j) => finished(j))),
      importAt: at(shopJobs.find((j) => finished(j, "import"))),
      designChoice: plan?.designChoice ?? null,
      designImported,
      contentSkipped: plan?.contentSkipped ?? false,
      contentImportAt: at(contentJobs.find((j) => finished(j, "import"))),
      previewConfirmedAt: plan?.previewConfirmedAt ?? null,
      domainReady: domains.some((d) => d.dnsStatus === "verified" && d.sslStatus === "active"),
      live: shop?.status === "live",
    };
    const steps = umzugSteps(facts);
    const running = (j: Job | undefined) =>
      j && (j.status === "queued" || j.status === "running") ? j : null;
    const contentUrl = (contentJobs[0]?.payload as { url?: string } | undefined)?.url;
    const domain = source?.shopDomain ?? "";
    return {
      plan,
      provider,
      source,
      facts,
      steps,
      current: currentStep(steps),
      shopJob: running((await listJobs(tx, SHOP_IMPORT_JOB, 1))[0]),
      contentJob: contentJobs[0] ?? null,
      siteUrl:
        contentUrl ??
        (facts.kind === "shop" && domain.includes(".")
          ? `https://${domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
          : ""),
      shopSlug: shop?.slug ?? null,
    };
  });
}
