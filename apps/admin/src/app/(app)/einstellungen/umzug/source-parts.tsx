import type { ImportReport } from "@/lib/jobs/shop-import";
import type { Provider } from "@/lib/importers";

/* Bausteine des Umzugs je Quelle – auf der Seite der Quelle und im Umzugs-Assistenten (U4) */

export function Report({ report }: { report: ImportReport }) {
  const dry = report.mode === "dryrun";
  const rows: [string, string][] = [
    [
      "Artikel",
      `${report.products.created} ${dry ? "neu" : "angelegt"}, ${report.products.updated} ${dry ? "vorhanden" : "aktualisiert"}, ${report.products.failed} mit Fehlern (von ${report.products.total})`,
    ],
    [
      "Bilder",
      dry
        ? `${report.images.added} zu laden`
        : `${report.images.added} geladen, ${report.images.skipped} schon da, ${report.images.failed} fehlgeschlagen`,
    ],
    [
      "Kunden",
      report.customers.error ??
        (dry
          ? `${report.customers.created} mit E-Mail, ${report.customers.skipped} ohne`
          : `${report.customers.created} angelegt, ${report.customers.existing} schon vorhanden, ${report.customers.skipped} ohne E-Mail`),
    ],
  ];
  if (report.sets?.total)
    rows.splice(1, 0, [
      "Sets",
      dry
        ? `${report.sets.total} (Inhalt wird am Ende zugeordnet)`
        : `${report.sets.total} übernommen${report.sets.incomplete ? `, ${report.sets.incomplete} ohne vollständigen Inhalt` : ""}`,
    ]);
  if (!dry) rows.push(["Weiterleitungen", String(report.redirects)]);
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {report.errors.length ? (
        <details open className="rounded-control border border-danger/40 p-3">
          <summary className="cursor-pointer font-medium text-danger">
            {report.errors.length} Fehler
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {report.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {report.warnings.length ? (
        <details className="rounded-control border border-border p-3">
          <summary className="cursor-pointer font-medium">
            {report.warnings.length} Hinweise
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            {report.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function Instructions({ provider }: { provider: Provider }) {
  if (provider === "billbee") {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Billbee: Einstellungen → Billbee API: API einschalten und ein{" "}
          <strong>API-Passwort</strong> festlegen (nicht das Login-Passwort).
        </li>
        <li>Deinen Billbee-Benutzernamen (E-Mail) und das API-Passwort hier eintragen.</li>
        <li>
          Billbee kennt keine Varianten: jede SKU wird ein eigener Artikel. Billbee erlaubt 2 Abrufe
          je Sekunde – große Kataloge brauchen etwas Zeit.
        </li>
      </ol>
    );
  }
  if (provider === "plenty") {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          Die REST-API gibt es ab Vertrag <strong>Expand</strong> (nicht bei Lite und Lite+).
        </li>
        <li>
          In plentyONE: Einrichtung → Einstellungen → Benutzer → Konten → Neu: Benutzer „wawisys“
          (mind. 5 Zeichen, ohne Leerzeichen), Zugang <strong>Backend</strong>.
        </li>
        <li>
          Unter Rechte nur die REST-Rechte zum <strong>Ansehen</strong> setzen: Artikel, Kategorien,
          Lager, Steuersätze (Einstellungen), Kontakte und Länder.
        </li>
        <li>
          Systemadresse (z. B. https://p12345.my.plentysystems.com), Benutzername und Passwort hier
          eintragen. plentyONE erlaubt 200 Abrufe je Minute – große Kataloge brauchen etwas Zeit.
        </li>
      </ol>
    );
  }
  if (provider === "weclapp") {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          In weclapp: Mein weclapp → Rollen: eine Rolle „wawisys Umzug“ mit <strong>Lesen</strong>{" "}
          für Artikel, Artikelkategorien, Lager und Kunden anlegen.
        </li>
        <li>Einen eigenen Benutzer mit dieser Rolle anlegen und damit anmelden.</li>
        <li>
          Meine Einstellungen → API: Token erzeugen, kopieren und hier mit deiner weclapp-Adresse
          einfügen. Ein neues Token macht das alte dieses Benutzers ungültig.
        </li>
      </ol>
    );
  }
  if (provider === "shopware") {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Shopware: Einstellungen → System → Benutzer &amp; Rechte → Rollen: eine Rolle „wawisys
          Umzug“ mit <strong>Lesen</strong> für Produkte, Kategorien, Medien und Kunden anlegen.
        </li>
        <li>Einstellungen → System → Integrationen → Integration hinzufügen, Rolle zuweisen.</li>
        <li>Zugangs-ID (SWIA…) und Sicherheitsschlüssel kopieren und hier einfügen.</li>
        <li>Der Shop muss über https erreichbar sein.</li>
      </ol>
    );
  }
  if (provider === "woocommerce") {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          In WordPress: WooCommerce → Einstellungen → Erweitert → REST-API → Schlüssel hinzufügen.
        </li>
        <li>
          Beschreibung „wawisys Umzug“, Berechtigung <strong>Lesen</strong>, Schlüssel erzeugen.
        </li>
        <li>Consumer Key (ck_…) und Consumer Secret (cs_…) kopieren und hier einfügen.</li>
        <li>Der Shop muss über https erreichbar sein; Permalinks nicht auf „Einfach“.</li>
      </ol>
    );
  }
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>Im Shopify Dev Dashboard (dev.shopify.com) eine App anlegen, z. B. „wawisys Umzug“.</li>
      <li>
        Unter Zugriff (Admin API) nur Leserechte wählen:{" "}
        <span className="font-mono">read_products</span>,{" "}
        <span className="font-mono">read_inventory</span> und für Kunden{" "}
        <span className="font-mono">read_customers</span> (dafür im Dev Dashboard auch den Zugriff
        auf Kundendaten freigeben).
      </li>
      <li>Version veröffentlichen und die App auf deinem Shop installieren.</li>
      <li>In den App-Einstellungen Client-ID und Client-Secret kopieren und hier einfügen.</li>
    </ol>
  );
}
