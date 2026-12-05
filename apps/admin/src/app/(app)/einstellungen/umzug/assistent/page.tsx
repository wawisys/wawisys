import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle, CircleDot, ExternalLink } from "lucide-react";
import { getDesign, listDomains, listRedirects, withTenant } from "@wawisys/db";
import { Alert, Badge, Button, buttonClass, Card } from "@wawisys/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { billbeeAvailable, PROVIDERS, type Provider } from "@/lib/importers";
import type { ContentImportReport } from "@/lib/jobs/content-import";
import type { ImportReport } from "@/lib/jobs/shop-import";
import { limitsOf } from "@/lib/plan";
import { allowed, requirePermission } from "@/lib/session";
import { loadUmzugState, type UmzugState } from "@/lib/umzug-state";
import { contentNeeded, pickStep, UMZUG_STEPS, type UmzugStepKey } from "@/lib/umzug-steps";
import { shopUrl } from "@/lib/urls";
import { ConnectForm } from "../[anbieter]/forms";
import { startImportJobAction } from "../actions";
import { ContentCard } from "../content-card";
import { DesignCard } from "../design-card";
import { Instructions, Report } from "../source-parts";
import {
  chooseDesignAction,
  chooseProviderAction,
  confirmPreviewAction,
  resetUmzugAction,
  skipContentAction,
  syncAction,
} from "./actions";

export const metadata: Metadata = { title: "Umzugs-Assistent" };

/*
 * Umzugs-Assistent (Phase U, U4): System wählen → verbinden → Probelauf → Design → Import →
 * Vorschau → Abgleich am Umzugstag → Domain. Jeder Schritt nutzt die Bausteine des Umzugs; der
 * Fortschritt ergibt sich aus der Datenbank (lib/umzug-state.ts) und bleibt so erhalten.
 */

const PATH = "/einstellungen/umzug/assistent";
const stepHref = (key: UmzugStepKey) => `${PATH}?schritt=${key}`;

const dateTime = (d: Date) =>
  d.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

function Stepper({ state, active }: { state: UmzugState; active: UmzugStepKey }) {
  return (
    <ol className="space-y-1">
      {state.steps.map((step, i) => {
        const Icon = step.done ? CheckCircle2 : step.key === active ? CircleDot : Circle;
        const reachable = pickStep(state.steps, step.key) === step.key;
        const body = (
          <>
            <Icon
              aria-hidden
              className={`mt-0.5 size-5 shrink-0 ${step.done ? "text-success" : step.key === active ? "text-brand" : "text-muted"}`}
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">
                {i + 1}. {step.title}
              </span>
              <span className="block text-xs text-muted">{step.hint}</span>
            </span>
            <span className="sr-only">
              {step.done ? " – erledigt" : step.key === active ? " – aktuell" : " – offen"}
            </span>
          </>
        );
        const className = `flex min-h-11 gap-3 rounded-control px-2 py-1.5 ${step.key === active ? "bg-brand-soft" : ""}`;
        return (
          <li key={step.key}>
            {reachable ? (
              <Link
                href={stepHref(step.key)}
                aria-current={step.key === active ? "step" : undefined}
                className={`${className} hover:bg-bg`}
              >
                {body}
              </Link>
            ) : (
              <div className={`${className} opacity-60`}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Zurück und Weiter unter jedem Schritt */
function StepNav({ active, canNext }: { active: UmzugStepKey; canNext: boolean }) {
  const i = UMZUG_STEPS.indexOf(active);
  const prev = UMZUG_STEPS[i - 1];
  const next = UMZUG_STEPS[i + 1];
  return (
    <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
      {prev ? (
        <Link href={stepHref(prev)} className={buttonClass("ghost")}>
          Zurück
        </Link>
      ) : (
        <span />
      )}
      {next && canNext ? (
        <Link href={stepHref(next)} className={buttonClass("primary")}>
          Weiter
        </Link>
      ) : null}
    </div>
  );
}

function SystemStep({ state }: { state: UmzugState }) {
  const groups = [
    { kind: "shop", title: "Online-Shop" },
    { kind: "wawi", title: "Warenwirtschaft" },
  ] as const;
  return (
    <form action={chooseProviderAction} className="space-y-4">
      <p className="text-sm text-muted">
        Woher kommen deine Artikel? Aus einem Online-Shop ziehen auch Kunden, Seiten, Blog und auf
        Wunsch das Design mit; aus einer Warenwirtschaft Artikel, Bestand und Kunden.
      </p>
      {groups.map((group) => (
        <fieldset key={group.kind} className="space-y-2">
          <legend className="text-sm font-medium">{group.title}</legend>
          {(Object.keys(PROVIDERS) as Provider[])
            .filter((p) => PROVIDERS[p].kind === group.kind)
            .map((p) => (
              <label
                key={p}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-border p-3 has-[:checked]:border-brand"
              >
                <input
                  type="radio"
                  name="provider"
                  value={p}
                  required
                  defaultChecked={state.provider === p}
                  className="size-5 accent-brand"
                />
                <span className="font-medium">{PROVIDERS[p].label}</span>
              </label>
            ))}
        </fieldset>
      ))}
      <p className="text-sm text-muted">
        Anderes System? Der{" "}
        <Link href="/artikel/import" className="font-medium text-brand underline">
          CSV-Import
        </Link>{" "}
        übernimmt Artikel aus jeder Tabelle; Seiten und Design gehen dann über die Umzugsseite.
      </p>
      <Button type="submit">Weiter</Button>
    </form>
  );
}

function ConnectStep({ state }: { state: UmzugState }) {
  const provider = state.provider!;
  const label = PROVIDERS[provider].label;
  if (state.source) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{state.source.shopName ?? state.source.shopDomain}</p>
          <Badge tone="brand">Verbunden</Badge>
        </div>
        <p className="text-sm text-muted">
          Nur lesend – in {label} ändert sich nichts. Steuersätze und Kunden stellst du auf der{" "}
          <Link href={`/einstellungen/umzug/${provider}`} className="font-medium underline">
            Seite von {label}
          </Link>{" "}
          ein; dort lässt sich die Verbindung auch trennen.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <Instructions provider={provider} />
      {provider === "billbee" && !billbeeAvailable() ? (
        <Alert>
          Die Billbee-Anbindung wird gerade bei Billbee freigeschaltet. Bis dahin hilft der
          CSV-Export aus Billbee mit dem CSV-Import unter Artikel.
        </Alert>
      ) : (
        <ConnectForm provider={provider} />
      )}
    </div>
  );
}

function RunStatus({ state }: { state: UmzugState }) {
  const job = state.shopJob;
  if (!job) return null;
  const progress = job.progress as { processed?: number; total?: number };
  const own = (job.payload as { provider?: string }).provider === state.provider;
  const running = (job.payload as { mode?: string }).mode === "import" ? "Import" : "Probelauf";
  return (
    <p role="status" className="text-sm font-medium">
      {!own
        ? "Gerade läuft ein Umzug aus einer anderen Quelle – bitte warten."
        : `${running} läuft …${progress.total ? ` ${progress.processed ?? 0} von ${progress.total} Artikeln` : ""}`}
    </p>
  );
}

function LastReport({ state }: { state: UmzugState }) {
  const report = state.source?.lastReport as ImportReport | null | undefined;
  if (!report) return null;
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <p className="text-sm font-medium">
        {report.mode === "dryrun" ? "Letzter Probelauf" : "Letzter Import"}
        {report.finishedAt ? ` vom ${dateTime(new Date(report.finishedAt))}` : " (läuft)"}
      </p>
      <Report report={report} />
    </div>
  );
}

function DryrunStep({ state }: { state: UmzugState }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Der Probelauf liest alles aus {PROVIDERS[state.provider!].label} und zeigt, was übernommen
        würde – ohne etwas zu schreiben. Fehler und Hinweise siehst du hier, bevor es ernst wird.
      </p>
      {state.shopJob ? (
        <RunStatus state={state} />
      ) : (
        <form action={startImportJobAction}>
          <input type="hidden" name="provider" value={state.provider!} />
          <input type="hidden" name="mode" value="dryrun" />
          <Button type="submit" variant={state.facts.dryrunAt ? "secondary" : "primary"}>
            {state.facts.dryrunAt ? "Probelauf wiederholen" : "Probelauf starten"}
          </Button>
        </form>
      )}
      <LastReport state={state} />
    </div>
  );
}

async function DesignStep({ state, tenantId }: { state: UmzugState; tenantId: string }) {
  const context = await requirePermission("import:run");
  const mayDesign = allowed(context, "shop:design");
  const designAllowed = mayDesign && (await limitsOf(tenantId)).limits.design;
  const choice = state.facts.designChoice;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Soll dein Shop aussehen wie bisher, oder möchtest du mit der wawisys-Vorlage neu starten?
        Beides lässt sich später unter „Shop gestalten“ ändern.
      </p>
      <form action={chooseDesignAction} className="grid gap-2 sm:grid-cols-2">
        <button
          type="submit"
          name="choice"
          value="own"
          disabled={!designAllowed}
          aria-pressed={choice === "own"}
          className="min-h-11 rounded-control border border-border p-3 text-left disabled:opacity-60 aria-pressed:border-brand aria-pressed:bg-brand-soft"
        >
          <span className="block font-medium">Bisheriges Design übernehmen</span>
          <span className="block text-sm text-muted">
            {designAllowed
              ? "Farben, Schriften, Ecken, Knopfstil und Logo als Entwurf"
              : mayDesign
                ? "Gibt es ab dem Tarif Shop."
                : "Braucht das Recht „Shop gestalten“."}
          </span>
        </button>
        <button
          type="submit"
          name="choice"
          value="template"
          aria-pressed={choice === "template"}
          className="min-h-11 rounded-control border border-border p-3 text-left aria-pressed:border-brand aria-pressed:bg-brand-soft"
        >
          <span className="block font-medium">Mit der wawisys-Vorlage starten</span>
          <span className="block text-sm text-muted">Schlicht, schnell und geprüft</span>
        </button>
      </form>
      {choice === "own" && designAllowed ? (
        <>
          {state.facts.designImported ? (
            <Alert tone="success">
              Dein bisheriges Design liegt als Entwurf bereit. Veröffentlichen kannst du ihn unter{" "}
              <Link href="/einstellungen/shop" className="font-medium underline">
                Shop gestalten
              </Link>{" "}
              – am besten nach der Vorschau.
            </Alert>
          ) : null}
          <DesignCard
            defaultUrl={state.siteUrl}
            allowed
            shopware={state.provider === "shopware"}
            takeOnly
            bare
          />
        </>
      ) : null}
    </div>
  );
}

function ImportStep({ state }: { state: UmzugState }) {
  const shop = state.facts.kind === "shop";
  const contentJob = state.contentJob;
  const contentRunning = contentJob?.status === "queued" || contentJob?.status === "running";
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="font-medium">Artikel, Bilder{shop ? ", Kunden" : ", Bestand und Kunden"}</h3>
        <p className="text-sm text-muted">
          Übernimmt alles aus dem Probelauf. Wiederholbar: ein zweiter Lauf gleicht ab, ohne etwas
          doppelt anzulegen.
        </p>
        {state.shopJob ? (
          <RunStatus state={state} />
        ) : (
          <form action={startImportJobAction}>
            <input type="hidden" name="provider" value={state.provider!} />
            <input type="hidden" name="mode" value="import" />
            <ConfirmButton
              variant={state.facts.importAt ? "secondary" : "primary"}
              question="Import starten? Artikel, Bilder und Kunden werden übernommen bzw. aktualisiert."
            >
              {state.facts.importAt ? "Erneut abgleichen" : "Import starten"}
            </ConfirmButton>
          </form>
        )}
        <LastReport state={state} />
      </div>
      {shop ? (
        <div className="space-y-3 border-t border-border pt-4">
          {contentNeeded(state.facts) ? (
            <ContentCard
              bare
              defaultUrl={state.siteUrl}
              running={contentRunning}
              report={
                contentJob?.status === "done"
                  ? ((contentJob.result as ContentImportReport | null) ?? null)
                  : null
              }
              failed={
                contentJob?.status === "failed" ? (contentJob.error ?? "unbekannter Fehler") : null
              }
            />
          ) : null}
          <form action={skipContentAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="skip" value={state.facts.contentSkipped ? "off" : "on"} />
            {state.facts.contentSkipped ? (
              <p className="text-sm text-muted">Seiten und Blog werden nicht übernommen.</p>
            ) : null}
            <Button type="submit" variant="ghost">
              {state.facts.contentSkipped ? "Doch übernehmen" : "Seiten und Blog nicht übernehmen"}
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

async function PreviewStep({ state, tenantId }: { state: UmzugState; tenantId: string }) {
  const { redirects, draft } = await withTenant(db, tenantId, async (tx) => ({
    redirects: await listRedirects(tx, 5),
    draft: Boolean((await getDesign(tx))?.draft),
  }));
  const url = state.shopSlug ? shopUrl(state.shopSlug) : null;
  const external = "inline-flex min-h-11 items-center gap-1 font-medium text-brand hover:underline";
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Sieh dir deinen neuen Shop an, bevor er umzieht. Solange er nicht eröffnet ist, sehen
        Besucher einen Vorschau-Hinweis und Bestellungen sind Testbestellungen.
      </p>
      <ul className="space-y-1 text-sm">
        {url ? (
          <li>
            <a href={url} target="_blank" rel="noreferrer" className={external}>
              Shop öffnen <ExternalLink aria-hidden className="size-3.5" />
            </a>
            <span className="text-muted"> – Artikel, Bilder, Preise und Varianten prüfen</span>
          </li>
        ) : null}
        {draft ? (
          <li>
            <Link href="/einstellungen/shop" className={external}>
              Design-Entwurf ansehen
            </Link>
            <span className="text-muted"> – mit Vorschau-Link, dann veröffentlichen</span>
          </li>
        ) : null}
        {state.facts.contentImportAt ? (
          <li>
            <Link href="/inhalte" className={external}>
              Seiten und Blog
            </Link>
            <span className="text-muted"> – Entwürfe prüfen und veröffentlichen</span>
          </li>
        ) : null}
      </ul>
      {url && redirects.length > 0 ? (
        <div className="space-y-1">
          <p className="text-sm font-medium">Alte Adressen testen</p>
          <ul className="space-y-1 font-mono text-xs">
            {redirects.map((r) => (
              <li key={r.id}>
                <a
                  href={`${url}${r.fromPath}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center break-all text-brand hover:underline"
                >
                  {r.fromPath}
                </a>{" "}
                <span className="text-muted">→ {r.toPath}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {state.facts.previewConfirmedAt ? (
        <Alert tone="success">Geprüft am {dateTime(state.facts.previewConfirmedAt)}.</Alert>
      ) : null}
      <form action={confirmPreviewAction}>
        <Button type="submit" variant={state.facts.previewConfirmedAt ? "secondary" : "primary"}>
          {state.facts.previewConfirmedAt ? "Erneut als geprüft markieren" : "Alles geprüft"}
        </Button>
      </form>
    </div>
  );
}

function SyncStep({ state }: { state: UmzugState }) {
  const content = contentNeeded(state.facts);
  const contentRunning =
    state.contentJob?.status === "queued" || state.contentJob?.status === "running";
  const running = Boolean(state.shopJob) || contentRunning;
  const contentReport =
    state.contentJob?.status === "done"
      ? (state.contentJob.result as ContentImportReport | null)
      : null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Am Umzugstag, kurz bevor du die Domain umstellst: ein letzter Abgleich holt Artikel, Bestand
        und Kunden{content ? ", Seiten und Blog" : ""}, die seit dem Import neu sind oder sich
        geändert haben. Danach im alten Shop nichts mehr ändern.
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Artikel zuletzt</dt>
        <dd>{state.facts.importAt ? dateTime(state.facts.importAt) : "noch nicht"}</dd>
        {content ? (
          <>
            <dt className="text-muted">Seiten und Blog zuletzt</dt>
            <dd>
              {state.facts.contentImportAt ? dateTime(state.facts.contentImportAt) : "noch nicht"}
            </dd>
          </>
        ) : null}
        <dt className="text-muted">Vorschau geprüft</dt>
        <dd>
          {state.facts.previewConfirmedAt ? dateTime(state.facts.previewConfirmedAt) : "noch nicht"}
        </dd>
      </dl>
      {running ? (
        <p role="status" className="text-sm font-medium">
          Abgleich läuft …
        </p>
      ) : (
        <form action={syncAction}>
          <input type="hidden" name="provider" value={state.provider!} />
          {content && state.siteUrl ? (
            <input type="hidden" name="url" value={state.siteUrl} />
          ) : null}
          <ConfirmButton question="Jetzt abgleichen? Neue und geänderte Daten werden übernommen.">
            Jetzt abgleichen
          </ConfirmButton>
        </form>
      )}
      <LastReport state={state} />
      {content && contentReport && contentReport.pages + contentReport.posts === 0 ? (
        <Alert tone="danger">
          Seiten und Blog: nichts gefunden. {contentReport.warnings[0] ?? ""}
        </Alert>
      ) : null}
    </div>
  );
}

async function DomainStep({ state, tenantId }: { state: UmzugState; tenantId: string }) {
  const domains = await withTenant(db, tenantId, (tx) => listDomains(tx));
  const all = state.steps.every((s) => s.done);
  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          Deine Domain unter{" "}
          <Link href="/einstellungen/domains" className="font-medium text-brand underline">
            Domains
          </Link>{" "}
          eintragen, den TXT-Nachweis setzen und den A-Record auf wawisys umstellen.
        </li>
        <li>
          Unter{" "}
          <Link href="/einstellungen/livegang" className="font-medium text-brand underline">
            Shop eröffnen
          </Link>{" "}
          die Pflichtpunkte erledigen und eröffnen.
        </li>
        <li>Alte Adressen leiten danach automatisch auf die neuen Seiten.</li>
      </ol>
      {domains.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {domains.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{d.hostname}</span>
              {d.dnsStatus === "verified" && d.sslStatus === "active" ? (
                <Badge tone="brand">Aktiv</Badge>
              ) : (
                <Badge tone="warning">{d.lastError ? "Prüfung offen" : "Wird geprüft"}</Badge>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {all ? (
        <Alert tone="success">
          Umzug geschafft: Domain verbunden, Shop geöffnet. Die Verbindung zum alten System kannst
          du trennen, wenn du sie nicht mehr brauchst.
        </Alert>
      ) : null}
    </div>
  );
}

type Props = { searchParams: Promise<{ schritt?: string }> };

export default async function UmzugAssistentPage({ searchParams }: Props) {
  const { tenant } = await requirePermission("import:run");
  const { schritt } = await searchParams;
  const state = await loadUmzugState(tenant.tenantId);
  const active = pickStep(state.steps, schritt);
  const step = state.steps.find((s) => s.key === active)!;
  const index = UMZUG_STEPS.indexOf(active);
  const doneCount = state.steps.filter((s) => s.done).length;
  const running =
    Boolean(state.shopJob) ||
    state.contentJob?.status === "queued" ||
    state.contentJob?.status === "running";
  // Ohne System und Verbindung geht es nicht weiter; danach darf man vorspringen
  const canNext = active === "system" || active === "connect" ? step.done : true;

  return (
    <>
      <PageHeader title="Umzugs-Assistent" />
      {running ? <AutoRefresh intervalMs={3000} /> : null}
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Schritte des Umzugs" className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm text-muted">
              {doneCount} von {UMZUG_STEPS.length} erledigt
              {state.provider ? ` · von ${PROVIDERS[state.provider].label}` : ""}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full bg-brand"
                style={{ width: `${(doneCount / UMZUG_STEPS.length) * 100}%` }}
              />
            </div>
          </div>
          <details className="lg:hidden">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
              Alle Schritte
            </summary>
            <Stepper state={state} active={active} />
          </details>
          <div className="hidden lg:block">
            <Stepper state={state} active={active} />
          </div>
        </nav>
        <Card className="min-w-0 space-y-4">
          <div>
            <p className="text-sm text-muted">
              Schritt {index + 1} von {UMZUG_STEPS.length}
            </p>
            <h2 className="text-lg font-medium">{step.title}</h2>
          </div>
          {active === "system" ? <SystemStep state={state} /> : null}
          {active === "connect" ? <ConnectStep state={state} /> : null}
          {active === "dryrun" ? <DryrunStep state={state} /> : null}
          {active === "design" ? <DesignStep state={state} tenantId={tenant.tenantId} /> : null}
          {active === "import" ? <ImportStep state={state} /> : null}
          {active === "preview" ? <PreviewStep state={state} tenantId={tenant.tenantId} /> : null}
          {active === "sync" ? <SyncStep state={state} /> : null}
          {active === "domain" ? <DomainStep state={state} tenantId={tenant.tenantId} /> : null}
          {active === "system" ? null : <StepNav active={active} canNext={canNext} />}
        </Card>
      </div>
      {state.plan ? (
        <form action={resetUmzugAction} className="mt-6">
          <ConfirmButton
            variant="ghost"
            question="Assistent neu beginnen? Verbindungen und übernommene Daten bleiben."
          >
            Neu beginnen
          </ConfirmButton>
        </form>
      ) : null}
    </>
  );
}
