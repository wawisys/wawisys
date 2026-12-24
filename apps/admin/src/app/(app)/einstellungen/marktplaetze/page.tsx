import type { Metadata } from "next";
import Link from "next/link";
import { getMarketplaceConnection, listListings, withTenant, type EbayPolicies } from "@wawisys/db";
import { Alert, Badge, Button, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { formatDate } from "@/components/order-badges";
import { PageHeader } from "@/components/page-header";
import { AMAZON_LOGIN_PATH, AMAZON_REDIRECT_PATH, amazonConfigured } from "@/lib/amazon";
import { db } from "@/lib/db";
import {
  EBAY_DELETION_PATH,
  EBAY_REDIRECT_PATH,
  ebayConfigured,
  ebayMessage,
  ebayPoliciesFor,
} from "@/lib/ebay";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import {
  connectAmazonAction,
  connectEbayAction,
  disconnectAmazonAction,
  disconnectEbayAction,
  setupEbayAction,
  syncAmazonAction,
  syncEbayAction,
} from "./actions";
import { PolicyForm } from "./policy-form";

export const metadata: Metadata = { title: "Marktplätze" };

const HINTS: Record<string, { tone: "success" | "info" | "danger"; text: string }> = {
  "ebay-verbunden": { tone: "success", text: "eBay ist verbunden. Wähle jetzt die Richtlinien." },
  "ebay-eingerichtet": {
    tone: "success",
    text: "Versandort und Richtlinien bei eBay sind eingerichtet.",
  },
  "ebay-verbunden-unvollstaendig": {
    tone: "info",
    text: "eBay ist verbunden, aber der Versandort fehlt noch: Ergänze unter Einstellungen → Firma Straße, PLZ, Ort und Telefon und tippe dann auf „Versandort einrichten“.",
  },
  "ebay-abgebrochen": { tone: "info", text: "Abgebrochen – bei eBay wurde nichts freigegeben." },
  "ebay-fehler": {
    tone: "danger",
    text: "Die Verbindung mit eBay hat nicht geklappt. Bitte noch einmal versuchen.",
  },
  "ebay-nicht-eingerichtet": {
    tone: "danger",
    text: "eBay ist in dieser wawisys-Installation noch nicht eingerichtet.",
  },
  "ebay-abgeglichen": { tone: "success", text: "Abgleich mit eBay ist gelaufen." },
  "ebay-getrennt": {
    tone: "info",
    text: "eBay ist getrennt. Laufende Angebote bei eBay bleiben bestehen, bis du sie dort beendest.",
  },
  "amazon-verbunden": {
    tone: "success",
    text: "Amazon ist verbunden. Stelle Artikel jetzt im Artikel unter „Amazon“ ein.",
  },
  "amazon-abgebrochen": {
    tone: "info",
    text: "Abgebrochen – bei Amazon wurde nichts freigegeben.",
  },
  "amazon-fehler": {
    tone: "danger",
    text: "Die Verbindung mit Amazon hat nicht geklappt. Bitte noch einmal versuchen.",
  },
  "amazon-nicht-de": {
    tone: "danger",
    text: "Dieses Amazon-Konto verkauft nicht auf Amazon.de. wawisys verbindet nur Amazon.de.",
  },
  "amazon-nicht-eingerichtet": {
    tone: "danger",
    text: "Amazon ist in dieser wawisys-Installation noch nicht eingerichtet.",
  },
  "amazon-abgeglichen": { tone: "success", text: "Abgleich mit Amazon ist gelaufen." },
  "amazon-getrennt": {
    tone: "info",
    text: "Amazon ist getrennt. Angebote bei Amazon bleiben bestehen, bis du sie in Seller Central löschst.",
  },
};

/** Amazon verlangt die Erneuerung der Freigabe nach einem Jahr – 30 Tage vorher erinnern */
function renewSoon(expires: Date): boolean {
  return expires.getTime() - Date.now() < 30 * 24 * 60 * 60 * 1000;
}

export default async function MarketplacesPage({
  searchParams,
}: {
  searchParams: Promise<{ hinweis?: string }>;
}) {
  const { tenant } = await requirePermission("settings:write");
  const { hinweis } = await searchParams;
  const hint = hinweis ? HINTS[hinweis] : undefined;
  const configured = ebayConfigured();
  const amazonReady = amazonConfigured();
  const { connection, listings, amazon, amazonListings } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      connection: await getMarketplaceConnection(tx, "ebay"),
      listings: await listListings(tx, "ebay"),
      amazon: await getMarketplaceConnection(tx, "amazon"),
      amazonListings: await listListings(tx, "amazon"),
    }),
  );
  const amazonActive = amazonListings.filter((l) => l.status === "active").length;
  const amazonFailing = amazonListings.filter((l) => l.status === "error" || l.error).length;
  let policies: EbayPolicies | null = null;
  let policyError: string | null = null;
  if (configured && connection) {
    try {
      policies = await ebayPoliciesFor(tenant.tenantId);
    } catch (error) {
      policyError = ebayMessage(error);
    }
  }
  const active = listings.filter((l) => l.status === "active").length;
  const failing = listings.filter((l) => l.status === "error" || l.error).length;
  const settings = connection?.settings ?? {};
  const ready = Boolean(
    settings.merchantLocationKey &&
    settings.fulfillmentPolicyId &&
    settings.paymentPolicyId &&
    settings.returnPolicyId,
  );

  return (
    <>
      <PageHeader title="Marktplätze" />
      <div className="space-y-6">
        {hint ? <Alert tone={hint.tone}>{hint.text}</Alert> : null}
        <p className="text-sm text-muted">
          Verkaufe deine Artikel zusätzlich auf eBay und Amazon. Es gibt einen Bestand für alle
          Kanäle: Was im Shop verkauft wird, ist auf dem Marktplatz weg – und umgekehrt.
          Bestellungen vom Marktplatz landen als normale Bestellungen in wawisys.
        </p>

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">eBay.de</h2>
            {connection ? (
              <Badge tone={ready ? "brand" : "warning"}>
                {ready ? "Verbunden" : "Verbunden · Einrichtung offen"}
              </Badge>
            ) : (
              <Badge>Nicht verbunden</Badge>
            )}
          </div>

          {!configured ? (
            <Alert tone="info">
              eBay ist in dieser wawisys-Installation noch nicht eingerichtet. Der Betreiber trägt
              dafür den Schlüsselsatz aus dem eBay Developers Program ein (Anleitung in
              docs/MARKTPLAETZE.md).
            </Alert>
          ) : null}

          {configured && !connection ? (
            <form action={connectEbayAction} className="space-y-2">
              <p className="text-sm">
                Du meldest dich bei eBay an und erlaubst wawisys, Angebote einzustellen, Bestände zu
                ändern und Bestellungen zu lesen. Dein eBay-Passwort sieht wawisys nicht.
              </p>
              <Button type="submit">Mit eBay verbinden</Button>
              <p className="text-xs text-muted">
                Voraussetzung: ein eBay-Konto als gewerblicher Verkäufer mit Geschäftsrichtlinien
                für Versand, Zahlung und Rücknahme.
              </p>
            </form>
          ) : null}

          {connection ? (
            <>
              <p className="text-sm">
                Verbunden mit <b>{connection.accountName || "deinem eBay-Konto"}</b>.{" "}
                {active === 1 ? "1 aktives Angebot" : `${active} aktive Angebote`}
                {failing > 0 ? `, ${failing} mit Fehler` : ""}.{" "}
                {connection.lastSyncAt
                  ? `Zuletzt abgeglichen: ${formatDate(connection.lastSyncAt)}.`
                  : "Noch nicht abgeglichen."}
              </p>
              {connection.lastError ? (
                <Alert tone="danger">Beim letzten Abgleich: {connection.lastError}</Alert>
              ) : null}
              {!settings.merchantLocationKey ? (
                <form action={setupEbayAction} className="space-y-2">
                  <Alert tone="info">
                    Der Versandort bei eBay fehlt. wawisys legt ihn aus der Firmenadresse an
                    (Straße, PLZ, Ort, Telefon unter{" "}
                    <Link href="/einstellungen/firma" className="font-medium text-brand underline">
                      Einstellungen → Firma
                    </Link>
                    ).
                  </Alert>
                  <Button type="submit" variant="secondary">
                    Versandort einrichten
                  </Button>
                </form>
              ) : null}
              {policies ? (
                policies.fulfillment.length + policies.payment.length + policies.return.length ===
                0 ? (
                  <Alert tone="info">
                    In deinem eBay-Konto gibt es noch keine Geschäftsrichtlinien. Lege bei eBay
                    unter Konto → Geschäftsrichtlinien je eine für Versand, Zahlung und Rücknahme an
                    und lade diese Seite neu.
                  </Alert>
                ) : (
                  <PolicyForm policies={policies} settings={settings} />
                )
              ) : policyError ? (
                <Alert tone="danger">Richtlinien nicht abrufbar: {policyError}</Alert>
              ) : null}
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <form action={syncEbayAction}>
                  <Button type="submit" variant="secondary">
                    Jetzt abgleichen
                  </Button>
                </form>
                <form action={disconnectEbayAction}>
                  <ConfirmButton
                    type="submit"
                    variant="secondary"
                    question="eBay trennen? Angebote bei eBay bleiben bestehen, wawisys gleicht Bestand und Bestellungen aber nicht mehr ab."
                  >
                    Trennen
                  </ConfirmButton>
                </form>
              </div>
              <p className="text-sm text-muted">
                Artikel stellst du im Artikel unter „eBay“ ein. wawisys gleicht alle fünf Minuten
                ab: Bestand und Preis zu eBay, bezahlte Bestellungen zu wawisys, Versand mit
                Sendungsnummer zu eBay.
              </p>
            </>
          ) : null}
        </Card>

        {configured ? (
          <details className="text-sm text-muted">
            <summary className="min-h-11 cursor-pointer py-3">
              Angaben für das eBay Developers Program
            </summary>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Rücksprung-Adresse (RuName, „auth accepted URL“):{" "}
                <code>{`${env.APP_URL}${EBAY_REDIRECT_PATH}`}</code>
              </li>
              <li>
                Endpunkt für Kontolöschungen: <code>{`${env.APP_URL}${EBAY_DELETION_PATH}`}</code>
              </li>
              <li>
                Umgebung: {env.EBAY_ENVIRONMENT === "sandbox" ? "Sandbox (Test)" : "Produktion"}
              </li>
            </ul>
          </details>
        ) : null}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Amazon.de</h2>
            {amazon ? <Badge tone="brand">Verbunden</Badge> : <Badge>Nicht verbunden</Badge>}
          </div>

          {!amazonReady ? (
            <Alert tone="info">
              Amazon ist in dieser wawisys-Installation noch nicht eingerichtet. Der Betreiber trägt
              dafür die App aus dem Solution Provider Portal von Amazon ein (Anleitung in
              docs/MARKTPLAETZE.md).
            </Alert>
          ) : null}

          {amazonReady && !amazon ? (
            <form action={connectAmazonAction} className="space-y-2">
              <p className="text-sm">
                Du meldest dich in Seller Central an und gibst wawisys frei: Angebote zu vorhandenen
                Amazon-Produkten, Bestand und Preis, Bestellungen und Versand. Dein Amazon-Passwort
                sieht wawisys nicht.
              </p>
              <Button type="submit">Mit Amazon verbinden</Button>
              <p className="text-xs text-muted">
                Voraussetzung: ein professionelles Verkäuferkonto bei Amazon.de mit Versandvorlage.
                Angebote hängen sich an Produkte, die es bei Amazon schon gibt (per EAN).
              </p>
            </form>
          ) : null}

          {amazon ? (
            <>
              <p className="text-sm">
                Verbunden mit <b>{amazon.accountName || "deinem Amazon-Konto"}</b>.{" "}
                {amazonActive === 1 ? "1 aktives Angebot" : `${amazonActive} aktive Angebote`}
                {amazonFailing > 0 ? `, ${amazonFailing} mit Fehler` : ""}.{" "}
                {amazon.lastSyncAt
                  ? `Zuletzt abgeglichen: ${formatDate(amazon.lastSyncAt)}.`
                  : "Noch nicht abgeglichen."}
              </p>
              {amazon.lastError ? (
                <Alert tone="danger">Beim letzten Abgleich: {amazon.lastError}</Alert>
              ) : null}
              {amazon.refreshTokenExpiresAt && renewSoon(amazon.refreshTokenExpiresAt) ? (
                <Alert tone="info">
                  Amazon verlangt, die Freigabe einmal im Jahr zu erneuern – sie läuft am{" "}
                  {formatDate(amazon.refreshTokenExpiresAt)} ab. Trenne und verbinde dafür neu.
                </Alert>
              ) : null}
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <form action={syncAmazonAction}>
                  <Button type="submit" variant="secondary">
                    Jetzt abgleichen
                  </Button>
                </form>
                <form action={disconnectAmazonAction}>
                  <ConfirmButton
                    type="submit"
                    variant="secondary"
                    question="Amazon trennen? Angebote bei Amazon bleiben bestehen, wawisys gleicht Bestand und Bestellungen aber nicht mehr ab."
                  >
                    Trennen
                  </ConfirmButton>
                </form>
              </div>
              <p className="text-sm text-muted">
                Artikel stellst du im Artikel unter „Amazon“ ein. wawisys gleicht alle fünf Minuten
                ab: Bestand und Preis zu Amazon, Bestellungen zu wawisys, Versand mit Sendungsnummer
                zu Amazon.
              </p>
            </>
          ) : null}
        </Card>

        {amazonReady ? (
          <details className="text-sm text-muted">
            <summary className="min-h-11 cursor-pointer py-3">
              Angaben für das Solution Provider Portal von Amazon
            </summary>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Anmelde-Adresse (OAuth Login URI):{" "}
                <code>{`${env.APP_URL}${AMAZON_LOGIN_PATH}`}</code>
              </li>
              <li>
                Rücksprung-Adresse (OAuth Redirect URI):{" "}
                <code>{`${env.APP_URL}${AMAZON_REDIRECT_PATH}`}</code>
              </li>
              <li>App-Stand: {env.AMAZON_APP_DRAFT ? "Entwurf (Test)" : "Veröffentlicht"}</li>
            </ul>
          </details>
        ) : null}
      </div>
    </>
  );
}
