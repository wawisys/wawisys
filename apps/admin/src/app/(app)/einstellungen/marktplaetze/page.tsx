import type { Metadata } from "next";
import Link from "next/link";
import {
  getMarketplaceConnection,
  listListings,
  withTenant,
  type EbayPolicies,
  type OttoShippingProfile,
} from "@wawisys/db";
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
import {
  OTTO_LOGIN_PATH,
  OTTO_REDIRECT_PATH,
  ottoConfigured,
  ottoDistributor,
  ottoMessage,
  ottoShippingProfilesFor,
} from "@/lib/otto";
import { requirePermission } from "@/lib/session";
import {
  connectAmazonAction,
  connectEbayAction,
  connectOttoAction,
  disconnectAmazonAction,
  disconnectEbayAction,
  disconnectOttoAction,
  setupEbayAction,
  syncAmazonAction,
  syncEbayAction,
  syncOttoAction,
} from "./actions";
import { OttoSettingsForm } from "./otto-form";
import { PolicyForm } from "./policy-form";
import { SalesForm } from "./sales-form";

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
  "otto-verbunden": {
    tone: "success",
    text: "OTTO ist verbunden. Wähle jetzt das Versandprofil und prüfe die Angaben zur Produktsicherheit.",
  },
  "otto-abgebrochen": { tone: "info", text: "Abgebrochen – bei OTTO wurde nichts freigegeben." },
  "otto-fehler": {
    tone: "danger",
    text: "Die Verbindung mit OTTO hat nicht geklappt. Bitte noch einmal versuchen.",
  },
  "otto-nicht-installiert": {
    tone: "danger",
    text: "OTTO kennt für dein Konto keine Installation der wawisys-App. Installiere sie zuerst über „Mit OTTO verbinden“.",
  },
  "otto-nicht-eingerichtet": {
    tone: "danger",
    text: "OTTO ist in dieser wawisys-Installation noch nicht eingerichtet.",
  },
  "otto-abgeglichen": { tone: "success", text: "Abgleich mit OTTO ist gelaufen." },
  "otto-getrennt": {
    tone: "info",
    text: "OTTO ist getrennt. Artikel bei OTTO bleiben online, bis du sie in OTTO Partner Connect abschaltest; deinstalliere dort auch die App.",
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
  const ottoReady = ottoConfigured();
  const { connection, listings, amazon, amazonListings, otto, ottoListings } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      connection: await getMarketplaceConnection(tx, "ebay"),
      listings: await listListings(tx, "ebay"),
      amazon: await getMarketplaceConnection(tx, "amazon"),
      amazonListings: await listListings(tx, "amazon"),
      otto: await getMarketplaceConnection(tx, "otto"),
      ottoListings: await listListings(tx, "otto"),
    }),
  );
  const ottoActive = ottoListings.filter((l) => l.status === "active").length;
  const ottoFailing = ottoListings.filter((l) => l.status === "error" || l.error).length;
  let ottoProfiles: OttoShippingProfile[] | null = null;
  let ottoProfileError: string | null = null;
  if (ottoReady && otto) {
    try {
      ottoProfiles = await ottoShippingProfilesFor(tenant.tenantId);
    } catch (error) {
      ottoProfileError = ottoMessage(error);
    }
  }
  const ottoContact = otto ? await ottoDistributor(tenant.tenantId, otto.settings) : null;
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
          Verkaufe deine Artikel zusätzlich auf eBay, Amazon und OTTO. Es gibt einen Bestand für
          alle Kanäle: Was im Shop verkauft wird, ist auf dem Marktplatz weg – und umgekehrt.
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
                  <Button type="submit" variant="primary">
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
              <SalesForm channel="ebay" label="eBay" enabled={connection.settings.sales === true} />
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <form action={syncEbayAction}>
                  <Button type="submit" variant="primary">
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
              <SalesForm channel="amazon" label="Amazon" enabled={amazon.settings.sales === true} />
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <form action={syncAmazonAction}>
                  <Button type="submit" variant="primary">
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

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">OTTO Market</h2>
            {otto ? (
              <Badge tone={otto.settings.shippingProfileId ? "brand" : "warning"}>
                {otto.settings.shippingProfileId ? "Verbunden" : "Verbunden · Einrichtung offen"}
              </Badge>
            ) : (
              <Badge>Nicht verbunden</Badge>
            )}
          </div>

          {!ottoReady ? (
            <Alert tone="info">
              OTTO ist in dieser wawisys-Installation noch nicht eingerichtet. Der Betreiber trägt
              dafür die App aus OTTO Partner Connect ein (Anleitung in docs/MARKTPLAETZE.md).
            </Alert>
          ) : null}

          {ottoReady && !otto ? (
            <div className="space-y-2">
              <p className="text-sm">
                Du installierst die wawisys-App in OTTO Partner Connect und meldest dich bei OTTO
                an. Danach überträgt wawisys Artikel, Bestand und Preise, holt Bestellungen und
                meldet den Versand. Dein OTTO-Passwort sieht wawisys nicht.
              </p>
              <div className="flex flex-wrap gap-2">
                <form action={connectOttoAction}>
                  <Button type="submit">Mit OTTO verbinden</Button>
                </form>
                <form action={connectOttoAction}>
                  <input type="hidden" name="installed" value="1" />
                  <Button type="submit" variant="primary">
                    App schon installiert – anmelden
                  </Button>
                </form>
              </div>
              <p className="text-xs text-muted">
                Voraussetzung: ein Verkäuferkonto bei OTTO Market mit Versandprofil. Artikel
                brauchen eine EAN, eine Marke aus OTTOs Markenliste und Bilder von mindestens 500
                Pixeln Breite.
              </p>
            </div>
          ) : null}

          {otto ? (
            <>
              <p className="text-sm">
                Verbunden mit <b>{otto.accountName || "deinem OTTO-Konto"}</b>.{" "}
                {ottoActive === 1 ? "1 aktives Angebot" : `${ottoActive} aktive Angebote`}
                {ottoFailing > 0 ? `, ${ottoFailing} mit Fehler` : ""}.{" "}
                {otto.lastSyncAt
                  ? `Zuletzt abgeglichen: ${formatDate(otto.lastSyncAt)}.`
                  : "Noch nicht abgeglichen."}
              </p>
              {otto.lastError ? (
                <Alert tone="danger">Beim letzten Abgleich: {otto.lastError}</Alert>
              ) : null}
              {ottoProfiles && ottoContact ? (
                ottoProfiles.length === 0 ? (
                  <Alert tone="info">
                    In deinem OTTO-Konto gibt es noch kein Versandprofil. Lege es in OTTO Partner
                    Connect an und lade diese Seite neu.
                  </Alert>
                ) : (
                  <OttoSettingsForm
                    profiles={ottoProfiles}
                    shippingProfileId={otto.settings.shippingProfileId ?? ""}
                    contact={ottoContact}
                  />
                )
              ) : ottoProfileError ? (
                <Alert tone="danger">Versandprofile nicht abrufbar: {ottoProfileError}</Alert>
              ) : null}
              <SalesForm channel="otto" label="OTTO" enabled={otto.settings.sales === true} />
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <form action={syncOttoAction}>
                  <Button type="submit" variant="primary">
                    Jetzt abgleichen
                  </Button>
                </form>
                <form action={disconnectOttoAction}>
                  <ConfirmButton
                    type="submit"
                    variant="secondary"
                    question="OTTO trennen? Artikel bei OTTO bleiben online, wawisys gleicht Bestand und Bestellungen aber nicht mehr ab."
                  >
                    Trennen
                  </ConfirmButton>
                </form>
              </div>
              <p className="text-sm text-muted">
                Artikel stellst du im Artikel unter „OTTO“ ein. wawisys gleicht alle fünf Minuten
                ab: Bestand und Preis zu OTTO, bezahlte Bestellungen zu wawisys, Versand mit
                Sendungs- und Retouren-Sendungsnummer zu OTTO.
              </p>
            </>
          ) : null}
        </Card>

        {ottoReady ? (
          <details className="text-sm text-muted">
            <summary className="min-h-11 cursor-pointer py-3">
              Angaben für OTTO Partner Connect (OTTO Market Apps)
            </summary>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Post-Installation-Redirect: <code>{`${env.APP_URL}${OTTO_LOGIN_PATH}`}</code>
              </li>
              <li>
                Authorization Callback: <code>{`${env.APP_URL}${OTTO_REDIRECT_PATH}`}</code>
              </li>
              <li>
                Bereiche (Scopes): Installation, PartnerId, Products, Availability, Orders,
                Shipments, Shipping Profiles
              </li>
              <li>
                Umgebung: {env.OTTO_ENVIRONMENT === "sandbox" ? "Sandbox (Test)" : "Produktion"}
              </li>
            </ul>
          </details>
        ) : null}
      </div>
    </>
  );
}
