import type { BlogPost } from "../types";

export default {
  slug: "barcodescanner-im-lager",
  title: "Barcodescanner im Lager: Wareneingang, Inventur und Packen per Handy",
  seoTitle: "Barcodescanner im Lager – Handy oder Handscanner | wawisys",
  description:
    "Neu in wawisys: der Barcodescanner im Lager – mit Handy-Kamera oder Handscanner Ware einbuchen, Bestand zählen und beim Packen falsche Artikel abfangen.",
  date: "2026-12-30",
  kind: "Neu",
  keywords: [
    "barcodescanner im lager",
    "Inventur mit Handy",
    "Wareneingang scannen",
    "EAN scannen",
  ],
  answer:
    "Den Barcodescanner im Lager nutzt du in wawisys ohne eigene App: Die Handy-Kamera liest EAN, SKU und QR-Codes direkt im Browser, ein Handscanner per USB oder Bluetooth geht ebenso. Gescannt wird beim Wareneingang mit und ohne Bestellung, bei der Inventur und beim Packen – dort meldet wawisys falsche Artikel sofort.",
  body: `
    Zählen, tippen, vertippen: Im Lager kostet jede Menge, die du von Hand einträgst, Zeit – und manchmal einen falschen Bestand. Mit dem neuen Scanner liest wawisys den Barcode und zählt selbst.

    ## Wie funktioniert der Barcodescanner im Lager?

    Überall, wo gescannt wird, steht ein Feld „Code scannen“ mit dem Knopf „Kamera“. Tippst du darauf, fragt das Handy einmal nach dem Zugriff auf die Kamera – danach hältst du den Barcode davor, es piept, und der Artikel ist gezählt. Ein Handscanner braucht keine Einrichtung: Er tippt den Code ins Feld und drückt Enter, wie eine Tastatur. Erkannt werden EAN/GTIN (auch ohne führende Nullen), die SKU sowie QR-Code, Code 128 und Code 39.

    ## Wo kann ich scannen?

    - **Wareneingang ohne Bestellung:** Unter „Lager“ → „Wareneingang scannen“ – etwa für Rücksendungen oder Nachlieferungen. Jeder Scan zählt eins hoch, am Ende buchst du alles auf einmal. Bei Artikeln mit [Chargen und MHD](/blog/chargen-und-mhd) fragt wawisys nach Charge und Datum.
    - **Lieferung zu einer Bestellung:** In der Bestellung beim Lieferanten „Mit Scanner zählen“ tippen. Der Scanner füllt die gelieferten Mengen, gebucht wird wie gewohnt beim [Wareneingang](/blog/einkauf-und-wareneingang). Was nicht bestellt war, meldet er sofort.
    - **Inventur:** Unter „Lager“ → „Inventur“ jeden Artikel scannen und die gezählte Menge eintragen. wawisys zeigt den Bestand und die Differenz; „Gezählte Mengen übernehmen“ bucht nur die Abweichungen als Korrektur.
    - **Packen:** In der bezahlten Bestellung „Packen mit Scanner“ tippen und jeden Artikel fürs Paket scannen. Falsche Artikel und zu viele Stück meldet wawisys rot, bei „Alles im Paket“ kann das Paket raus – passend zu [Lieferschein und Packliste](/blog/lieferschein-und-packliste).

    ## Brauche ich eine App oder ein Gerät?

    Nein. Der Scanner läuft im Browser auf app.wawisys.com – auf dem Handy, dem Tablet oder am Rechner mit Webcam. Wer viel scannt, schließt einen günstigen Handscanner an; der Barcodescanner im Lager erkennt ihn ohne Treiber. Hat ein Artikel keinen Barcode, tippst du die SKU ein oder zählst mit „+“ von Hand.

    ## Wer darf scannen?

    Wareneingang und Inventur buchen alle, die „Bestand buchen“ dürfen, etwa die Rolle Lager. Packen mit Scanner darf, wer Bestellungen versendet. Mehr dazu unter [Rollen und Rechte](/blog/rollen-und-rechte).
  `,
  faq: [
    {
      q: "Welche Barcodes liest der Barcodescanner im Lager?",
      a: "EAN-13, EAN-8, UPC, Code 128, Code 39, ITF und QR-Codes. wawisys sucht den gelesenen Code in der EAN und der SKU deiner Varianten.",
    },
    {
      q: "Ändert die Inventur auch Artikel, die ich nicht gescannt habe?",
      a: "Nein. Übernommen werden nur die gescannten Artikel, und gebucht wird nur die Differenz zum Bestand als Korrektur – nachvollziehbar im Lagerjournal.",
    },
    {
      q: "Funktioniert die Kamera auf jedem Handy?",
      a: "Der Scanner nutzt die Kamera über den Browser; aktuelle Browser auf Android und iPhone können das ohne App. Nötig ist nur, dass du den Kamerazugriff für app.wawisys.com erlaubst.",
    },
  ],
  related: ["einkauf-und-wareneingang", "lager-und-mindestbestand", "lieferschein-und-packliste"],
} satisfies BlogPost;
