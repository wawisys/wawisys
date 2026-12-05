import type { Metadata } from "next";
import { listUserTenants } from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { db } from "@/lib/db";
import { consentClient, toQuery, verifiedConsentQuery } from "@/lib/oauth";
import { requireSession } from "@/lib/session";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Zugriff erlauben" };

/**
 * Zustimmung für eine OAuth-App (claude.ai-Connector, ENTSCHEIDUNGEN.md, Punkt 26): Firma wählen,
 * sehen, wohin der Zugang geht (Host der Weiterleitung), Warnung bei unbekannten Hosts. Der
 * Provider schickt die Anfrage signiert hierher; Seite und Aktion prüfen die Signatur.
 */
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireSession();
  const oauthQuery = toQuery(await searchParams).toString();
  const query = await verifiedConsentQuery(oauthQuery);
  const client = query ? await consentClient(query) : null;

  if (!client) {
    return (
      <Card className="space-y-4">
        <h1 className="text-xl font-semibold">Zugriff erlauben</h1>
        <Alert tone="danger">
          Diese Anfrage ist ungültig oder abgelaufen. Bitte die Verbindung in Claude neu starten.
        </Alert>
      </Card>
    );
  }
  const tenants = (await listUserTenants(db, session.user.id)).map((t) => ({
    id: t.tenantId,
    name: t.name,
  }));
  const unverified = client.trust.kind === "unknown";
  const name = client.name ?? "Eine Anwendung";

  return (
    <Card className="space-y-4">
      <h1 className="text-xl font-semibold">Zugriff erlauben</h1>
      {unverified ? (
        <Alert tone="danger">
          <strong>Nicht verifizierte Anwendung.</strong> Der Zugang geht an eine Adresse, die wir
          nicht kennen. Erlaube ihn nur, wenn du die Anwendung selbst eingerichtet hast.
        </Alert>
      ) : null}
      <p className="break-words">
        <strong>{name}</strong> möchte auf wawisys zugreifen – mit deinen Rechten in der gewählten
        Firma:
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        <li>Artikel, Bestand, Bestellungen und Umsätze lesen</li>
        <li>
          Artikel anlegen und ändern, Bestand buchen, Bestellungen als bezahlt oder versendet
          markieren
        </li>
        <li>Keine Stornos oder Erstattungen, keine Einstellungen</li>
      </ul>
      <div className="rounded-control border border-border p-3">
        <p className="text-sm text-muted">Der Zugang geht an</p>
        <p className="break-all font-mono text-base font-semibold">{client.trust.host}</p>
        <p className="mt-1 text-sm text-muted">
          {client.trust.kind === "known"
            ? "Adresse von Anthropic (Claude)"
            : client.trust.kind === "loopback"
              ? "Ein Programm auf diesem Gerät"
              : "Unbekannte Adresse"}
        </p>
      </div>
      {tenants.length === 0 ? (
        <Alert tone="danger">Du gehörst noch zu keiner Firma.</Alert>
      ) : (
        <ConsentForm oauthQuery={oauthQuery} tenants={tenants} unverified={unverified} />
      )}
      <p className="text-xs text-muted">
        Trennen kannst du die Verbindung jederzeit unter Einstellungen → API-Schlüssel.
      </p>
    </Card>
  );
}
