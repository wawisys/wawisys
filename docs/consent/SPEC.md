# Cookie-Banner – Spezifikation (Ist-Stand Studio Luy)

Stand 31.10.2026 (Sprint K4). Referenz ist **„Luy Consent“**, die Cookie-Leiste von
studioluy.de (WordPress/WooCommerce, CSS-Klassen `luyc-…`). Aufgenommen per Playwright in einem
frischen Browser bei 390×844 und 1440×900, nur lesend. Screenshots in `reference/`.

## Layout

| Merkmal | Studio Luy                                                                                                                                                            |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ebene 1 | Leiste am unteren Rand (`position: fixed; bottom: 0`), volle Breite, weiß, Schatten `0 -2px 16px rgba(0,0,0,.08)`, kein Overlay, blockiert die Seite nicht            |
| Mobil   | Text oben, darunter drei Knöpfe untereinander in voller Breite (358 px bei 390 px Fenster)                                                                            |
| Desktop | Text links, drei Knöpfe nebeneinander rechts                                                                                                                          |
| Ebene 2 | Präferenz-Center als zentriertes Fenster (Desktop 920 px breit), Logo und Titel oben, Reiter links, Inhalt rechts, drei Knöpfe unten in voller Breite; mobil Vollbild |
| Ecken   | 0 px (Knöpfe, Fenster)                                                                                                                                                |

## Typografie und Farben

| Merkmal    | Studio Luy                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schrift    | Poppins (Schrift der Website)                                                                                                                                   |
| Bannertext | 13,58 px mobil, 14,55 px Desktop                                                                                                                                |
| Knöpfe     | 13,3 px mobil, 14,25 px Desktop, Großbuchstaben, 46 px hoch                                                                                                     |
| Farben     | Hintergrund #ffffff, Text #000000; „Cookie-Einstellungen“ weiß mit schwarzem Rahmen; „Optionale deaktivieren“ und „Alle akzeptieren“ schwarz mit weißer Schrift |

## Knöpfe (Reihenfolge)

1. Ebene 1: **Cookie-Einstellungen** · **Optionale Cookies deaktivieren** · **Alle Cookies akzeptieren**
2. Ebene 2: **Meine Auswahl bestätigen** · **Optionale Cookies deaktivieren** · **Alle zulassen**

„Ablehnen“ und „Akzeptieren“ sind auf beiden Ebenen gleich gestaltet.

## Texte (wörtlich, Studio Luy)

- **Ebene 1:** „Wir verwenden eigene Cookies und Cookies von Drittanbietern, um die Nutzung unseres
  Onlineshops zu verstehen und zu verbessern, Inhalte an Ihre Vorlieben anzupassen und unsere
  Werbung in sozialen Netzwerken und auf anderen Websites zu personalisieren. Sie können alle
  Cookies akzeptieren, optionale Cookies ablehnen oder Ihre Auswahl in den Einstellungen
  festlegen. Ihre Auswahl können Sie jederzeit ändern. Mehr dazu in unserer **Cookie-Richtlinie**“
- **Center-Titel:** „Datenschutz-Präferenz-Center“
- **Ihre Privatsphäre:** „Cookies und ähnliche Technologien helfen uns, unseren Shop zuverlässig zu
  betreiben, ihn zu verbessern und Ihnen passende Angebote zu zeigen – auch auf anderen Websites
  und in sozialen Netzwerken. Hier sehen Sie, welche Kategorien wir einsetzen, und können jede
  optionale Kategorie einzeln aktivieren oder deaktivieren. Unbedingt notwendige Cookies sind
  immer aktiv, da der Shop ohne sie nicht funktioniert. Ihre Einwilligung können Sie jederzeit
  über den Link „Cookie-Einstellungen“ im Footer widerrufen.“ – Link „Weitere Informationen“
- **Kategorien:** Unbedingt notwendige Cookies (Immer aktiv) · Analyse-Cookies · Funktions- oder
  Anpassungs-Cookies · Verhaltensbasierte Werbe-Cookies

## Verhalten

| Merkmal        | Studio Luy                                                |
| -------------- | --------------------------------------------------------- |
| Voreinstellung | alle optionalen Kategorien aus                            |
| Speicherung    | First-Party-Cookie mit Version, Kennung, Zeit und Auswahl |
| Skripte        | erst nach Einwilligung                                    |
| Google         | Consent Mode v2                                           |
| Widerruf       | Link „Cookie-Einstellungen“ im Footer, öffnet das Center  |
| Protokoll      | Einwilligungen werden protokolliert                       |
