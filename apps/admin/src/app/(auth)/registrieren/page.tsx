import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BILLING_LABELS, isBilling, isPlanId, planOf } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";
import { shopUrlTemplate } from "@/lib/urls";
import { LEGAL_URLS } from "@wawisys/legal";
import { SignupForm } from "./signup-form";
import { PublicTracking } from "@/components/public-tracking";

export const metadata: Metadata = { title: "Registrieren" };

type Props = { searchParams: Promise<{ plan?: string; billing?: string }> };

export default async function SignupPage({ searchParams }: Props) {
  const { plan, billing } = await searchParams;
  // Tarif aus dem Link der Website (wawisys.com/#preise); Unbekanntes wird ignoriert
  const tariff = isPlanId(plan) && isBilling(billing) ? { plan, billing } : undefined;
  if (await getSession()) {
    redirect(tariff ? `/einstellungen/tarif?plan=${tariff.plan}&billing=${tariff.billing}` : "/");
  }
  if (!env.SIGNUP_ENABLED) {
    return (
      <Card className="space-y-4">
        <h1 className="text-xl font-semibold">Registrierung geschlossen</h1>
        <p className="text-sm text-muted">
          Neue Konten entstehen hier nur über eine Einladung aus dem Team.
        </p>
        <Link href="/login" className="font-medium text-brand underline-offset-4 hover:underline">
          Zur Anmeldung
        </Link>
      </Card>
    );
  }
  // Beispieladresse mit Platzhalter, damit das Formular die echte Basis-Domain zeigt
  const exampleUrl = shopUrlTemplate();
  return (
    <PublicTracking>
      <Card className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Firma registrieren</h1>
          <p className="text-sm text-muted">
            {tariff
              ? `Tarif ${planOf(tariff.plan).name}, ${BILLING_LABELS[tariff.billing]} – das Abo schließt du nach der Bestätigung deiner E-Mail über PayPal ab.`
              : "In wenigen Minuten zum eigenen Shop."}
          </p>
        </div>
        <SignupForm exampleUrl={exampleUrl} tariff={tariff} cloudTerms={!env.SELF_HOSTED} />
        {/* Nur ein Hinweis, keine Einwilligung – die Verarbeitung beruht auf dem Vertrag */}
        {env.SELF_HOSTED ? null : (
          <p className="text-center text-xs text-muted">
            <a href={LEGAL_URLS.privacy} className="underline underline-offset-2">
              Informationen zum Datenschutz
            </a>
          </p>
        )}
        <p className="text-center text-sm text-muted">
          Schon registriert?{" "}
          <Link href="/login" className="font-medium text-brand underline-offset-4 hover:underline">
            Anmelden
          </Link>
        </p>
      </Card>
    </PublicTracking>
  );
}
