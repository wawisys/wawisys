import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { needsBanner, parseConsentConfig, privacySection } from "@wawisys/consent";
import {
  CONSENT_APP_ID,
  consentStats,
  getConsentSettings,
  getDesign,
  listConsentLog,
  listInstalledApps,
  withTenant,
} from "@wawisys/db";
import { Alert, buttonClass, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { askAgainAction } from "./actions";
import { ConsentForm } from "./consent-form";
import { PrivacyCard } from "./privacy-card";

export const metadata: Metadata = { title: "Cookie-Banner" };

const METHODS: Record<string, string> = {
  accept: "Alle akzeptiert",
  reject: "Optionale abgelehnt",
  custom: "Eigene Auswahl",
};

const when = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(d);

/** App „Cookie-Banner“: Einstellungen, Statistik und Protokoll (settings:write) */
export default async function CookieBannerPage() {
  const { tenant } = await requirePermission("settings:write");
  const data = await withTenant(db, tenant.tenantId, async (tx) => ({
    raw: await getConsentSettings(tx),
    installed: (await listInstalledApps(tx)).some((a) => a.appId === CONSENT_APP_ID),
    stats: await consentStats(tx, 30),
    recent: await listConsentLog(tx, { limit: 10 }),
    design: await getDesign(tx),
  }));
  const config = parseConsentConfig(data.raw ?? {});
  const live = data.installed && config.enabled;

  return (
    <>
      <PageHeader title="Cookie-Banner" />
      <div className="space-y-6">
        {!data.installed ? (
          <Alert tone="info">
            Die App ist nicht installiert – der Shop zeigt keinen Banner.{" "}
            <Link href="/apps/cookie-banner" className="font-medium underline">
              Unter Apps installieren
            </Link>
          </Alert>
        ) : (
          <Alert tone={live ? "success" : "info"}>
            {live
              ? `Der Banner ist im Shop aktiv (Version ${config.general.version}).`
              : "Die App ist installiert, der Banner aber ausgeschaltet."}
          </Alert>
        )}
        {live && !needsBanner(config) ? (
          <Alert tone="info">
            Noch ist kein Dienst eingetragen, der eine Einwilligung braucht – der Shop zeigt deshalb
            keinen Banner. Er erscheint, sobald du unten eine Kennung einträgst (oder die App
            „ChatGPT Ads“ ihren Pixel nutzt).
          </Alert>
        ) : null}

        <ConsentForm
          initial={config}
          brandColor={data.design?.live.brandColor ?? config.design.colors.primaryBg}
          shopName={tenant.name}
        />

        <PrivacyCard text={privacySection(config)} />

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-medium">Einwilligungen der letzten 30 Tage</h2>
            <a
              href="/einstellungen/cookie-banner/protokoll.csv"
              className={buttonClass("secondary")}
            >
              <Download aria-hidden className="size-4" />
              Protokoll als CSV
            </a>
          </div>
          {data.stats.total === 0 ? (
            <p className="text-sm text-muted">Noch keine Entscheidungen.</p>
          ) : (
            <dl className="grid grid-cols-3 gap-3 text-center text-sm">
              {(["accept", "reject", "custom"] as const).map((m) => (
                <div key={m} className="rounded-control border border-border p-3">
                  <dt className="text-muted">{METHODS[m]}</dt>
                  <dd className="text-xl font-semibold">{data.stats[m].pct} %</dd>
                  <dd className="text-muted">{data.stats[m].n}</dd>
                </div>
              ))}
            </dl>
          )}
          {data.recent.length > 0 ? (
            <ul className="divide-y divide-border text-sm">
              {data.recent.map((entry) => (
                <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{METHODS[entry.method] ?? entry.method}</span>
                  <span className="text-muted">
                    {when(entry.createdAt)} · Version {entry.version} · {entry.ipAnon || "–"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted">
            Gespeichert werden eine zufällige Kennung, die Auswahl, die gekürzte IP-Adresse und ein
            Hash der Browserkennung – kein Name, keine E-Mail. Ältere Einträge löscht wawisys nach
            der eingestellten Frist.
          </p>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">Alle Besucher erneut fragen</h2>
          <p className="text-sm text-muted">
            Zum Beispiel nach einer Änderung deiner Datenschutzerklärung. Bei geänderten Kategorien
            oder Diensten passiert das beim Speichern automatisch.
          </p>
          <form action={askAgainAction}>
            <ConfirmButton
              variant="secondary"
              question="Alle Besucher sehen den Banner beim nächsten Besuch erneut. Fortfahren?"
            >
              Erneut fragen
            </ConfirmButton>
          </form>
        </Card>
      </div>
    </>
  );
}
