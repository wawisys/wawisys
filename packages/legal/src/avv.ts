import { OPERATOR, operatorLine } from "./company";
import { SUBPROCESSORS } from "./subprocessors";
import { LEGAL_VERSIONS, versionLabel } from "./versions";

/*
 * ENTWURF – vor Livegang anwaltlich prüfen lassen (LEGAL_TODO.md).
 *
 * Auftragsverarbeitungsvertrag nach Art. 28 DSGVO zwischen dem Händler und wawisys. Eigene
 * Formulierungen, entlang dessen, was die Anwendung tatsächlich tut – Anlage 1 beschreibt nur
 * Maßnahmen, die es gibt. Als Daten statt JSX, damit /avv auf wawisys.com und das PDF mit den
 * Händlerdaten im Admin denselben Text zeigen.
 */

export interface LegalSection {
  title: string;
  paragraphs: string[];
  items?: string[];
}

export interface AvvParty {
  name: string;
  /** Anschriftzeilen */
  address: string[];
}

export interface AvvDocument {
  title: string;
  version: string;
  parties: string[];
  sections: LegalSection[];
  annexes: LegalSection[];
}

/** Der AVV – mit Händlerdaten fürs PDF, ohne für die öffentliche Seite */
export function avvDocument(controller?: AvvParty): AvvDocument {
  const controllerLine = controller
    ? `${controller.name}, ${controller.address.filter(Boolean).join(", ")}`
    : "der Händler, der wawisys nutzt und diesen Vertrag mit den AGB angenommen hat";
  return {
    title: "Vertrag über die Auftragsverarbeitung (AVV)",
    version: versionLabel(LEGAL_VERSIONS.dpa),
    parties: [
      `Verantwortlicher: ${controllerLine} – im Folgenden „Händler“`,
      `Auftragsverarbeiter: ${operatorLine()}, vertreten durch den Geschäftsführer ${OPERATOR.geschaeftsfuehrer} – im Folgenden „wawisys“`,
    ],
    sections: [
      {
        title: "1. Gegenstand und Dauer",
        paragraphs: [
          "wawisys stellt dem Händler eine Warenwirtschaft mit Online-Shop bereit (AGB, Abschnitt 2). Dabei verarbeitet wawisys personenbezogene Daten, für die der Händler verantwortlich ist – vor allem Daten der Kunden seines Shops. Dieser Vertrag regelt diese Verarbeitung und ist Bestandteil der AGB.",
          "Der Vertrag gilt, solange der Händler wawisys nutzt, und darüber hinaus, bis die Daten nach Abschnitt 11 gelöscht oder zurückgegeben sind.",
        ],
      },
      {
        title: "2. Art und Zweck der Verarbeitung",
        paragraphs: [
          "wawisys speichert und verarbeitet die Daten ausschließlich, um die vom Händler genutzten Funktionen bereitzustellen:",
        ],
        items: [
          "Shop ausliefern, Warenkorb und Kasse führen, Bestellungen annehmen",
          "Bestellungen, Rechnungen und Lieferungen im Admin anzeigen und bearbeiten",
          "E-Mails an Kunden versenden (Bestellbestätigung, Versand, Rechnung, Widerruf)",
          "Kunden und Bestellungen über die API, Webhooks, Exporte und – wenn der Händler es einrichtet – Claude bereitstellen",
          "Daten aus dem bisherigen Shop oder der bisherigen Warenwirtschaft übernehmen, wenn der Händler einen Umzug startet",
          "Daten sichern, Fehler finden und Angriffe abwehren",
        ],
      },
      {
        title: "3. Art der Daten und Kreis der Betroffenen",
        paragraphs: [
          "Betroffen sind Kunden und Besucher des Shops des Händlers. Verarbeitet werden:",
        ],
        items: [
          "Name, Rechnungs- und Lieferanschrift, E-Mail-Adresse, Telefonnummer (sofern angegeben)",
          "Bestell- und Rechnungsdaten: Artikel, Mengen, Preise, Versandart, Sendungsnummer, Status",
          "Zahlungsreferenzen der Zahlungsanbieter (Kennung und Status der Zahlung, keine Karten- oder Kontodaten)",
          "Widerrufserklärungen und deren Inhalt",
          "Inhalt des Warenkorbs",
          "Server-Protokolle beim Aufruf des Shops (gekürzte IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browserkennung)",
        ],
      },
      {
        title: "4. Weisungen",
        paragraphs: [
          "wawisys verarbeitet die Daten nur auf dokumentierte Weisung des Händlers. Weisungen sind die AGB, dieser Vertrag und alles, was der Händler in wawisys einstellt oder auslöst – etwa eine Bestellung als versendet markieren, einen Kunden löschen oder einen Export starten. Weitere Weisungen erteilt der Händler in Textform.",
          "Hält wawisys eine Weisung für rechtswidrig, weist wawisys den Händler unverzüglich darauf hin und darf die Ausführung aussetzen, bis der Händler sie bestätigt oder ändert. Ist wawisys gesetzlich zu einer Verarbeitung verpflichtet, teilt wawisys das dem Händler vorher mit, sofern das Gesetz es nicht verbietet.",
          "wawisys nutzt die Daten nicht für eigene Zwecke – nicht für Werbung, nicht zum Weiterverkauf und nicht zum Training von KI-Modellen.",
        ],
      },
      {
        title: "5. Vertraulichkeit",
        paragraphs: [
          "Zugriff auf die Daten haben bei wawisys nur Personen, die ihn für den Betrieb brauchen. Sie sind zur Vertraulichkeit verpflichtet oder unterliegen einer gesetzlichen Verschwiegenheitspflicht.",
        ],
      },
      {
        title: "6. Sicherheit der Verarbeitung",
        paragraphs: [
          "wawisys trifft die technischen und organisatorischen Maßnahmen nach Art. 32 DSGVO, die in Anlage 1 beschrieben sind, und passt sie dem Stand der Technik an. Änderungen dürfen das Schutzniveau nicht senken.",
        ],
      },
      {
        title: "7. Unterauftragsverarbeiter",
        paragraphs: [
          "Der Händler erlaubt wawisys allgemein, Unterauftragsverarbeiter einzusetzen. Die eingesetzten stehen in Anlage 2 und auf wawisys.com/unterauftragsverarbeiter.",
          "Einen neuen oder geänderten Unterauftragsverarbeiter kündigt wawisys den Inhabern mindestens 30 Tage vorher per E-Mail an. Der Händler kann in dieser Zeit aus wichtigem datenschutzrechtlichem Grund widersprechen; findet sich keine Lösung, kann er den Vertrag zum Zeitpunkt der Änderung kündigen.",
          "wawisys verpflichtet jeden Unterauftragsverarbeiter vertraglich auf dieselben Datenschutzpflichten wie in diesem Vertrag und haftet für ihn wie für eigenes Handeln.",
          "Dienste, die der Händler selbst beauftragt (etwa Mollie für Zahlungen oder Claude), sind keine Unterauftragsverarbeiter von wawisys.",
        ],
      },
      {
        title: "8. Übermittlung in Drittländer",
        paragraphs: [
          "Die Daten werden in Deutschland verarbeitet. Eine Verarbeitung außerhalb der EU oder des EWR findet nur statt, wenn die Voraussetzungen der Art. 44 ff. DSGVO erfüllt sind – etwa ein Angemessenheitsbeschluss oder Standardvertragsklauseln – und nach Ankündigung wie in Abschnitt 7.",
        ],
      },
      {
        title: "9. Unterstützung des Händlers",
        paragraphs: [
          "Wendet sich ein Kunde des Händlers mit einem Anliegen zu seinen Daten (Art. 15 bis 22 DSGVO) an wawisys, verweist wawisys ihn an den Händler und leitet die Anfrage unverzüglich weiter. Auskunft, Berichtigung, Löschung und Export kann der Händler in wawisys selbst erledigen; wo das nicht reicht, hilft wawisys.",
          "wawisys unterstützt den Händler außerdem bei der Sicherheit der Verarbeitung, bei Meldungen von Datenschutzverletzungen, bei Datenschutz-Folgenabschätzungen und bei der Konsultation der Aufsichtsbehörde (Art. 32 bis 36 DSGVO), soweit es um die Verarbeitung durch wawisys geht.",
        ],
      },
      {
        title: "10. Datenschutzverletzungen",
        paragraphs: [
          "Erfährt wawisys von einer Verletzung des Schutzes der Daten des Händlers, informiert wawisys den Inhaber unverzüglich, möglichst innerhalb von 24 Stunden, per E-Mail. Die Meldung enthält, soweit bekannt, was passiert ist, welche Daten und wie viele Betroffene es betrifft, die wahrscheinlichen Folgen und was wawisys dagegen unternimmt. Die Meldung an die Aufsichtsbehörde und an Betroffene bleibt Sache des Händlers; wawisys liefert dafür die nötigen Angaben.",
        ],
      },
      {
        title: "11. Löschung und Rückgabe nach Vertragsende",
        paragraphs: [
          "Nach Ende der Nutzung kann der Händler seine Daten noch 30 Tage exportieren. Danach löscht wawisys die Daten, auch in den Sicherungen, sobald diese turnusmäßig überschrieben werden (spätestens nach weiteren 14 Tagen).",
          "Ausgenommen ist, was wawisys aufgrund gesetzlicher Pflichten aufbewahren muss; diese Daten werden gesperrt und nach Ablauf der Frist gelöscht.",
        ],
      },
      {
        title: "12. Nachweise und Kontrollen",
        paragraphs: [
          "wawisys stellt dem Händler auf Anfrage die Informationen zur Verfügung, die zum Nachweis der Pflichten aus diesem Vertrag nötig sind – vorrangig durch die Beschreibung in Anlage 1 und schriftliche Auskünfte.",
          "Reicht das nicht, kann der Händler nach Ankündigung mit angemessener Frist eine Kontrolle durchführen oder durch einen zur Verschwiegenheit verpflichteten Prüfer durchführen lassen, während der üblichen Geschäftszeiten und ohne den Betrieb zu stören. Die Kosten trägt der Händler, es sei denn, die Kontrolle deckt einen wesentlichen Verstoß auf.",
        ],
      },
      {
        title: "13. Haftung und Schlussbestimmungen",
        paragraphs: [
          "Für die Haftung gilt Art. 82 DSGVO; im Übrigen gelten die Haftungsregeln der AGB.",
          "Bei Widersprüchen zwischen diesem Vertrag und den AGB geht dieser Vertrag in Fragen des Datenschutzes vor. Änderungen und Weisungen bedürfen der Textform. Es gilt deutsches Recht; Gerichtsstand ist Hamburg.",
        ],
      },
    ],
    annexes: [
      {
        title: "Anlage 1 – Technische und organisatorische Maßnahmen (Art. 32 DSGVO)",
        paragraphs: [],
        items: [
          "Hosting: Server, Datenbank und Dateien liegen beim Hoster Mittwald in Rechenzentren in Deutschland. wawisys betreibt keine eigene Hardware; Zutritt zu den Rechenzentren regelt der Hoster.",
          "Verschlüsselte Übertragung: Admin, Shops, API und E-Mail-Versand laufen ausschließlich über TLS (HTTPS).",
          "Trennung der Mandanten: Jede Firma sieht nur ihre eigenen Daten. Das erzwingt die Datenbank selbst (PostgreSQL Row-Level-Security); die Anwendung verbindet sich mit einer Rolle ohne Besitzerrechte. Automatische Tests prüfen bei jeder Änderung, dass jede Tabelle mit Firmendaten geschützt ist.",
          "Zugangskontrolle: Passwörter nur als Hash; Anmeldung alternativ per Einmal-Link; Begrenzung der Anmeldeversuche je E-Mail-Adresse und je IP-Adresse; Sitzungs-Cookies nur über HTTPS und nicht per Skript lesbar.",
          "Rechte: Rollen (Inhaber, Verwaltung, Lager, Versand, Buchhaltung, Kundenservice) mit festgelegten Berechtigungen, auf dem Server bei jeder Aktion geprüft. API-Schlüssel haben nie mehr Rechte als die Person, die sie angelegt hat, und gelten nur, solange diese Person dem Team angehört.",
          "Geheimnisse: API-Schlüssel und Anmelde-Token werden nur als Hash gespeichert; Zugangsdaten zu Zahlungsanbietern und Webhook-Geheimnisse verschlüsselt (AES-256-GCM).",
          "Schutz vor Missbrauch: Begrenzung der Anfragen an API, Claude-Anbindung und Kasse; Abrufe aus dem Shop- und Warenwirtschafts-Umzug nur an öffentliche Adressen; Sicherheitsrichtlinien (CSP) im Browser.",
          "Eingabekontrolle: Bestandsänderungen stehen im Lagerjournal mit Grund und Zeitpunkt; Änderungen am Shop-Design im Verlauf; Zugriffe über die Claude-Anbindung werden mit Werkzeug, Firma und Zeitpunkt protokolliert, ohne Inhalte.",
          "Verfügbarkeit: tägliche Sicherung der Datenbank, 14 Tage aufbewahrt, zusätzlich die Projekt-Sicherung des Hosters für alle Daten; Überwachung der Dienste.",
          "Datensparsamkeit: In Server-Protokollen nur gekürzte IP-Adressen; Zahlungsdaten bleiben beim Zahlungsanbieter.",
          "Entwicklung: Jede Änderung durchläuft automatische Tests, eine Suche nach versehentlich eingecheckten Geheimnissen und eine Prüfung der Abhängigkeiten auf bekannte Sicherheitslücken.",
        ],
      },
      {
        title: "Anlage 2 – Unterauftragsverarbeiter",
        paragraphs: ["Aktueller Stand jederzeit unter wawisys.com/unterauftragsverarbeiter."],
        items: SUBPROCESSORS.map(
          (s) =>
            `${s.name}, ${s.sitz}: ${s.zweck}. Datenstandort ${s.datenstandort}, ${s.transfer}.`,
        ),
      },
    ],
  };
}
