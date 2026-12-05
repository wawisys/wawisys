/*
 * Rechtstexte ohne Datenbank (auch im Browser nutzbar): Seiten, Impressum aus dem Firmenprofil
 * und die gesetzliche Muster-Widerrufsbelehrung (Anlage 1 zu Art. 246a § 1 Abs. 2 Satz 2 EGBGB,
 * mit Gestaltungshinweis 3 in der Fassung ab 19.06.2026, BGBl. 2026 I Nr. 28) für Warenlieferungen.
 */

export const LEGAL_PAGES = {
  imprint: { title: "Impressum", path: "impressum" },
  terms: { title: "AGB", path: "agb" },
  withdrawal: { title: "Widerrufsbelehrung", path: "widerruf" },
  privacy: { title: "Datenschutz", path: "datenschutz" },
  shipping: { title: "Versand & Zahlung", path: "versand-zahlung" },
} as const;

/** Öffentlicher Pfad der Widerrufsfunktion (§ 356a BGB) */
export const WITHDRAW_PATH = "vertrag-widerrufen";

export interface LegalCompany {
  legalName: string;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  email: string | null;
  phone: string | null;
  vatId: string | null;
  taxNumber: string | null;
}

function addressLine(c: LegalCompany): string {
  return [c.street, [c.postalCode, c.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

/** Pflichtangaben nach § 5 DDG aus dem Firmenprofil (Ergänzungen schreibt der Händler dazu) */
export function imprintLines(c: LegalCompany): string[] {
  const address = [
    c.legalName,
    c.street,
    [c.postalCode, c.city].filter(Boolean).join(" "),
    c.country !== "DE" ? c.country : null,
  ];
  const contact = [
    c.email ? `E-Mail: ${c.email}` : null,
    c.phone ? `Telefon: ${c.phone}` : null,
    c.vatId ? `Umsatzsteuer-Identifikationsnummer nach § 27a UStG: ${c.vatId}` : null,
  ];
  const present = (lines: (string | null)[]) => lines.filter((l): l is string => Boolean(l));
  return [...present(address), "", ...present(contact)];
}

/**
 * Muster-Widerrufsbelehrung für Waren, eine Bestellung kann mehrere Waren umfassen
 * (Gestaltungshinweis 1 b), Rücksendekosten trägt der Kunde (Gestaltungshinweis 5 a),
 * Online-Widerruf über die Widerrufsfunktion (Gestaltungshinweis 3). Prüfen lassen, ob die
 * gewählten Varianten passen.
 */
export function withdrawalTemplate(c: LegalCompany, withdrawUrl: string): string {
  const contact = [
    c.legalName,
    addressLine(c),
    c.phone ? `Telefon: ${c.phone}` : null,
    c.email ? `E-Mail: ${c.email}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return `# Widerrufsbelehrung

## Widerrufsrecht

Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.

Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem Sie oder ein von Ihnen benannter Dritter, der nicht der Beförderer ist, die letzte Ware in Besitz genommen haben bzw. hat.

Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${contact}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.

Sie können Ihr Widerrufsrecht auch online unter ${withdrawUrl} ausüben. Wenn Sie diese Online-Funktion nutzen, übermitteln wir Ihnen auf einem dauerhaften Datenträger (z. B. durch eine E-Mail) unverzüglich eine Eingangsbestätigung mit Informationen zum Inhalt der Widerrufserklärung sowie dem Datum und der Uhrzeit ihres Eingangs.

Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.

## Folgen des Widerrufs

Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.

Wir können die Rückzahlung verweigern, bis wir die Waren wieder zurückerhalten haben oder bis Sie den Nachweis erbracht haben, dass Sie die Waren zurückgesandt haben, je nachdem, welches der frühere Zeitpunkt ist.

Sie haben die Waren unverzüglich und in jedem Fall spätestens binnen vierzehn Tagen ab dem Tag, an dem Sie uns über den Widerruf dieses Vertrags unterrichten, an uns zurückzusenden oder zu übergeben. Die Frist ist gewahrt, wenn Sie die Waren vor Ablauf der Frist von vierzehn Tagen absenden.

Sie tragen die unmittelbaren Kosten der Rücksendung der Waren.

Sie müssen für einen etwaigen Wertverlust der Waren nur aufkommen, wenn dieser Wertverlust auf einen zur Prüfung der Beschaffenheit, Eigenschaften und Funktionsweise der Waren nicht notwendigen Umgang mit ihnen zurückzuführen ist.

## Muster-Widerrufsformular

(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)

- An ${[c.legalName, addressLine(c), c.email ? `E-Mail: ${c.email}` : null].filter(Boolean).join(", ")}:
- Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*)/die Erbringung der folgenden Dienstleistung (*)
- Bestellt am (*)/erhalten am (*)
- Name des/der Verbraucher(s)
- Anschrift des/der Verbraucher(s)
- Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)
- Datum

(*) Unzutreffendes streichen.
`;
}

/** Text-Blöcke: „# “ Überschrift, „## “ Zwischenüberschrift, „- “ Liste, Leerzeile = Absatz */
export type LegalBlock =
  { type: "h1" | "h2" | "p"; text: string } | { type: "ul"; items: string[] };

export function parseLegalText(source: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  for (const chunk of source.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const lines = chunk
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== "");
    if (lines.length === 0) continue;
    let paragraph: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (paragraph.length) blocks.push({ type: "p", text: paragraph.join("\n") });
      if (list.length) blocks.push({ type: "ul", items: list });
      paragraph = [];
      list = [];
    };
    for (const line of lines) {
      if (line.startsWith("# ")) {
        flush();
        blocks.push({ type: "h1", text: line.slice(2).trim() });
      } else if (line.startsWith("## ")) {
        flush();
        blocks.push({ type: "h2", text: line.slice(3).trim() });
      } else if (/^[-*] /.test(line)) {
        if (paragraph.length) {
          blocks.push({ type: "p", text: paragraph.join("\n") });
          paragraph = [];
        }
        list.push(line.slice(2).trim());
      } else {
        if (list.length) {
          blocks.push({ type: "ul", items: list });
          list = [];
        }
        paragraph.push(line);
      }
    }
    flush();
  }
  return blocks;
}
