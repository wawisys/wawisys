import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Images } from "lucide-react";
import { getDesign, withTenant } from "@wawisys/db";
import { Alert, buttonClass } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { limitsOf } from "@/lib/plan";
import { allowed, requirePermission } from "@/lib/session";
import { PlanNotice } from "@/components/plan-notice";
import { shopUrl } from "@/lib/urls";
import { DesignStatus } from "./design-status";
import { EditorBanner } from "./editor-banner";
import { ThemeForm } from "./theme-form";
import { ImportCard } from "./import-card";
import { VersionsList } from "./versions-list";

export const metadata: Metadata = { title: "Shop gestalten" };

const HINTS = {
  veroeffentlicht: {
    tone: "success",
    text: "Veröffentlicht – der Shop zeigt jetzt das neue Design.",
  },
  verworfen: { tone: "info", text: "Entwurf verworfen. Der Shop ist unverändert." },
  geladen: {
    tone: "info",
    text: "Version in den Entwurf geladen. Prüfe sie in der Vorschau und veröffentliche sie.",
  },
  "kein-entwurf": { tone: "info", text: "Es gibt keinen offenen Entwurf." },
  pruefen: {
    tone: "danger",
    text: "Der Entwurf lässt sich so nicht veröffentlichen – bitte die Farben prüfen und speichern.",
  },
  geaendert: {
    tone: "danger",
    text: "Nicht veröffentlicht: Der Entwurf wurde geändert, während du die Seite offen hattest. Sieh dir unten an, wer was geändert hat, prüfe die Vorschau und veröffentliche dann.",
  },
  fehler: { tone: "danger", text: "Das hat nicht geklappt. Bitte die Seite neu laden." },
} as const;

export default async function ShopDesignPage({
  searchParams,
}: {
  searchParams: Promise<{ hinweis?: string }>;
}) {
  const context = await requirePermission("shop:design");
  const { tenant } = context;
  const { limits } = await limitsOf(tenant.tenantId);
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  const { hinweis } = await searchParams;
  const hint =
    hinweis && Object.hasOwn(HINTS, hinweis) ? HINTS[hinweis as keyof typeof HINTS] : null;
  if (!design) return <PageHeader title="Shop gestalten" />;

  // Das Formular zeigt den Entwurf, sonst das veröffentlichte Design
  const theme = design.draft ?? design.live;
  // Stand des Entwurfs, den diese Seite zeigt – Speichern und Veröffentlichen prüfen dagegen
  const stamp = design.draftUpdatedAt?.toISOString() ?? "";
  return (
    <>
      <PageHeader title="Shop gestalten">
        <div className="flex flex-wrap gap-2">
          <Link href="/einstellungen/shop/medien" className={buttonClass("secondary")}>
            <Images aria-hidden className="size-4" />
            Medien
          </Link>
          <a
            href={shopUrl(design.slug)}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("secondary")}
          >
            Shop ansehen
            <ExternalLink aria-hidden className="size-4" />
          </a>
        </div>
      </PageHeader>
      <div className="space-y-6">
        {hint ? <Alert tone={hint.tone}>{hint.text}</Alert> : null}
        <EditorBanner />
        <p className="text-sm text-muted">
          Unten stellst du Farben, Schrift und Form für den ganzen Shop ein; Abschnitte, Texte und
          Bilder gestaltest du im Shop-Editor. Logo und Firmenangaben im Fuß kommen aus dem
          Firmenprofil.
        </p>
        <DesignStatus design={design} stamp={stamp} />
        {limits.design ? <ImportCard /> : null}
        <ThemeForm
          theme={theme}
          stamp={stamp}
          designAllowed={limits.design}
          planHint={
            <PlanNotice canChange={allowed(context, "billing:write")}>
              Mehr Gestaltung – eigene Farben für Text, Kopf- und Fußzeile, mehr Schriften und
              eigene Schrift, Knopf- und Kartenstil, Banner-Höhe – gibt es ab dem Tarif Shop.
            </PlanNotice>
          }
        />
        <VersionsList versions={design.versions} />
      </div>
    </>
  );
}
