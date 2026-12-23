import type { BlogPost } from "../types";

export default {
  slug: "alte-rechnungen-uebernehmen",
  title: "Alte Rechnungen übernehmen: Aufträge und Belege aus weclapp und plentyONE",
  seoTitle: "Alte Rechnungen übernehmen aus weclapp und plentyONE",
  description:
    "Alte Rechnungen übernehmen beim Umzug aus weclapp oder plentyONE: Aufträge, Rechnungen und Gutschriften mit Original-PDF als Archiv, getrennt vom Umsatz.",
  date: "2026-12-21",
  kind: "Neu",
  keywords: [
    "alte Rechnungen übernehmen",
    "alte Rechnungen",
    "weclapp Rechnungen exportieren",
    "plentyONE Umzug",
    "Rechnungsarchiv",
    "Aufbewahrungspflicht",
    "Kundenhistorie",
  ],
  answer:
    "Alte Rechnungen übernehmen kannst du beim Umzug aus weclapp oder plentyONE: wawisys holt auf Wunsch Aufträge, Rechnungen und Gutschriften mit Original-PDF als Archiv. Du findest sie unter „Bestellungen“ → „Archiv“ und beim Kunden unter „Frühere Bestellungen“. Das Archiv dient zum Nachschlagen und zählt weder im Umsatz noch im DATEV-Export, weil die Belege im alten System schon gebucht sind.",
  body: `
    Wer die Warenwirtschaft wechselt, braucht die alten Belege weiter: für Rückfragen und Reklamationen, für die Kundenhistorie und für die Aufbewahrung – Rechnungen sind in Deutschland acht Jahre aufzubewahren (§ 147 AO). Darum kannst du alte Rechnungen übernehmen: Mit dem Archiv ziehen sie mit um.

    ## Wie kann ich alte Rechnungen übernehmen?

    1. Erst Artikel und Kunden übernehmen, wie unter [Shop-Umzug zu wawisys](/blog/shop-umzug) beschrieben.
    2. In der Karte „Aufträge und Rechnungen als Archiv“ den Zeitraum wählen – vorgewählt sind die letzten acht Jahre.
    3. „Archiv übernehmen“ tippen. Der Import läuft im Hintergrund mit Fortschritt und Bericht.

    Nach dem Kunden-Import sind die Belege den richtigen Kunden zugeordnet – über die Kennung aus dem alten System, sonst über die E-Mail.

    ## Was wird übernommen?

    Aufträge, Rechnungen und Gutschriften mit Nummer, Datum, Status, Käufer und Adressen, Positionen, Beträgen je Steuersatz und dem **Original-PDF**. Ein erneuter Import aktualisiert, statt doppelt anzulegen.

    ## Wo finde ich alte Belege?

    - Unter „Bestellungen“ → „Archiv“: Suche nach Nummer, Name oder E-Mail, mit Positionen und Original-PDF.
    - Beim Kunden unter „Frühere Bestellungen“.

    ## Warum zählt das Archiv nicht im Umsatz?

    Weil die alten Rechnungen im alten System schon gebucht sind. Darum bleibt das Archiv getrennt: kein Einfluss auf Umsatz, Bestand, Rechnungsnummern und [DATEV-Export](/blog/datev-export). Neue Rechnungen aus wawisys sind dagegen [E-Rechnungen](/blog/e-rechnung-zugferd-xrechnung).

    ## Gut zu wissen

    Wird die Firma in wawisys gelöscht, wird das Archiv mitgelöscht – die Aufbewahrung liegt beim Händler. Stücklisten aus weclapp und plentyONE werden beim Umzug übrigens [Sets](/blog/sets-und-stuecklisten).
  `,
  faq: [
    {
      q: "Kann ich alte Rechnungen übernehmen, z. B. aus weclapp?",
      a: "Ja. Aus weclapp und plentyONE übernimmt wawisys Aufträge, Rechnungen und Gutschriften mit Original-PDF als Archiv, für einen wählbaren Zeitraum.",
    },
    {
      q: "Zählen archivierte Rechnungen im Umsatz?",
      a: "Nein. Das Archiv ist nur zum Nachschlagen und zählt weder in Umsatz und Bestand noch im DATEV-Export.",
    },
    {
      q: "Wie lange muss ich Rechnungen aufbewahren?",
      a: "In Deutschland acht Jahre nach § 147 AO. Das Archiv in wawisys schlägt deshalb die letzten acht Jahre vor.",
    },
  ],
  related: ["shop-umzug", "datev-export", "e-rechnung-zugferd-xrechnung"],
} satisfies BlogPost;
