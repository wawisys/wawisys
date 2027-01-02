import type { BlogPost } from "../types";

export default {
  slug: "lager-und-mindestbestand",
  title: "Lagerverwaltung: Bestand, Mindestbestand und mehrere Lager",
  description:
    "Lagerverwaltung für kleine Händler: Bestand je Variante buchen, Mindestbestand mit Warnung, Lagerjournal, mehrere Lagerorte und Umbuchungen – auch am Handy.",
  date: "2026-12-20",
  kind: "Anleitung",
  keywords: [
    "Mindestbestand",
    "Lagerverwaltung",
    "Lagerjournal",
    "mehrere Lager",
    "Bestandsführung",
  ],
  answer:
    "Die Lagerverwaltung in wawisys führt den Bestand je Variante und zeigt jede Buchung im Lagerjournal. Verkäufe und Stornos bucht wawisys selbst; Wareneingang, Korrektur und Schwund buchst du mit einem Tipp. Mit Mindestbestand warnt das Dashboard rechtzeitig, und mehrere Lager mit Umbuchungen sind ebenfalls möglich.",
  body: `
    Der Bestand im Shop muss zum Regal passen – sonst verkaufst du, was nicht da ist. In wawisys gibt es dafür nur eine Wahrheit: Shop und Warenwirtschaft nutzen denselben Bestand.

    ## Wie buche ich Bestand?

    1. Unter „Lager“ nach Titel, SKU oder EAN suchen.
    2. Bei der Variante „Buchen“ tippen.
    3. Einen Grund wählen – „Wareneingang“, „Korrektur“ (+ oder −) oder „Schwund“ – und Menge sowie optional eine Notiz eintragen.
    4. Mit „… buchen“ bestätigen.

    Verkäufe und Stornos bucht wawisys selbst. Der Bestand kann nicht unter 0 fallen.

    ## Was zeigt das Lagerjournal?

    Tippst du auf eine Variante, zeigt das Journal jede Buchung mit Grund, Menge und Zeitpunkt. So lässt sich jede Abweichung nachvollziehen.

    ## Wie funktioniert der Mindestbestand?

    Im Journal trägst du den Mindestbestand ein. Varianten am oder unter dem Mindestbestand stehen auf dem Dashboard und unter „Nur niedriger Bestand“. Daraus entsteht auch der [Bestellvorschlag im Einkauf](/blog/einkauf-und-wareneingang). Leerer Mindestbestand bedeutet: keine Warnung. Artikel mit gleichmäßigem Verkauf kannst du ab dieser Grenze auch [automatisch nachbestellen](/blog/automatisch-nachbestellen) lassen.

    ## Kann ich mehrere Lager führen?

    Ja. Unter Einstellungen → „Lager“ legst du weitere Lager an. Beim Buchen wählst du das Lager, mit „Umbuchung“ bringst du Ware von einem ins andere. Im Shop zählt nur der Bestand der Lager mit „Für den Shop“. Verkäufe buchen zuerst vom Standard-Lager ab; ein Storno geht dorthin zurück, woher die Ware kam.

    ## Was ist mit Sets?

    [Sets und Stücklisten](/blog/sets-und-stuecklisten) haben keinen eigenen Bestand: Sie sind so oft lieferbar, wie alle Inhalte reichen.

    ## Wer darf buchen?

    Wer das Recht „Bestand buchen“ hat, z. B. die Rolle Lager – siehe [Team und Rollen](/blog/rollen-und-rechte).
  `,
  faq: [
    {
      q: "Kann der Bestand in wawisys negativ werden?",
      a: "Nein. Der Bestand kann nicht unter 0 fallen; Verkäufe und Stornos bucht wawisys automatisch.",
    },
    {
      q: "Wo sehe ich, welche Artikel nachbestellt werden müssen?",
      a: "Varianten am oder unter dem Mindestbestand stehen auf dem Dashboard und im Bestellvorschlag unter „Einkauf“.",
    },
    {
      q: "Unterstützt wawisys mehrere Lager?",
      a: "Ja. Mehrere Lager mit Umbuchung sind möglich; im Shop zählt der Bestand der Lager mit „Für den Shop“.",
    },
  ],
  related: [
    "barcodescanner-im-lager",
    "chargen-und-mhd",
    "einkauf-und-wareneingang",
    "sets-und-stuecklisten",
    "rollen-und-rechte",
  ],
} satisfies BlogPost;
