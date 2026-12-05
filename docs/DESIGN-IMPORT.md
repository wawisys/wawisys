# Eigenes Shop-Design aus Claude oder Figma – Konzept

Stand 27.10.2026 · Idee von Len: „eine CSS-Anpassung anhand eines Claude-Design- oder
Figma-Vorschlags“. Erweitert Phase G. Offene Entscheidungen stehen am Ende.

## Ziel

Ein Händler hat einen Entwurf für seinen Shop: in Figma, als Entwurf aus Claude (z. B. ein
Artifact oder Claude Design) oder nur als Screenshot. Heute kann er davon die Hauptfarbe, die
Flächenfarbe, eins von sechs Schriftpaaren, Ecken, Abstände und Layout-Varianten übernehmen. Das
trifft die Stimmung, aber selten den Entwurf. Ziel: **so nah wie möglich an den Entwurf**, ohne
dass der Shop dabei unsicher, unzugänglich, langsam oder rechtlich angreifbar wird – und ohne
dass das nächste Template-Update ihn zerlegt.

## Warum nicht einfach eigenes CSS

Entscheidung 37 schließt eigenes CSS und HTML bisher aus. Die Gründe gelten weiter:

| Risiko                    | Was passieren kann                                                                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pflichtangaben verstecken | `display: none` auf „Vertrag widerrufen“ (§ 356a BGB), Impressum, Grundpreis, Cookie-Einstellungen – der Händler haftet, der Shop ist abmahnbar                                    |
| Täuschen                  | Ein eingeblendetes Fenster per `content:` oder `position: fixed` über der Kasse („Jetzt mit IBAN bezahlen“)                                                                        |
| Daten abgreifen           | CSS kann über Attribut-Selektoren und `url()` Eingaben nach außen melden; heute sperrt die CSP fremde Hosts, eigenes CSS mit `@import` oder Schriften von außen bräuchte Ausnahmen |
| Barrierefreiheit          | Kontraste, Fokus-Ring, Touch-Ziele (≥ 44 px) – heute geprüft, mit freiem CSS nicht mehr                                                                                            |
| Template-Updates          | Freies CSS hängt an unseren Klassennamen (Tailwind); jede Änderung am Shop kann eigene Anpassungen brechen – und wir merken es nicht                                               |
| Tempo                     | Große Stylesheets, Webfonts von außen, Animationen → Lighthouse < 95                                                                                                               |

Ein Figma- oder Claude-Entwurf besteht aber zum größten Teil aus **Entscheidungen, die sich als
Design-Tokens ausdrücken lassen**: Farben, Schriften, Größen, Ecken, Schatten, Abstände,
Knopf- und Kartenstil, Aufbau von Kopfzeile und Kacheln. Dort setzt der Vorschlag an.

## Vorschlag in drei Stufen

### Stufe 1 – Design-Tokens erweitern (Theme v3)

Das Theme bekommt deutlich mehr Stellschrauben, alle weiter aus einer geprüften Auswahl bzw. mit
Prüfung auf dem Server – kein freier Code:

| Bereich           | Heute                | Neu                                                                                                                                                                     |
| ----------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Farben            | Haupt-, Flächenfarbe | dazu Text, Hintergrund, Akzent, Rahmen, gedämpfter Text, Kopf- und Fußzeile; jede Kombination mit Kontrastprüfung (WCAG AA)                                             |
| Schrift           | 6 feste Paare        | Überschrift und Text getrennt aus einer größeren Auswahl (ca. 30 Schriften, selbst ausgeliefert); Größenstufe, Strichstärke, Laufweite, Überschriften in Großbuchstaben |
| Eigene Schrift    | –                    | Upload als WOFF2 (Händler bestätigt die Lizenz), ausgeliefert vom eigenen Server – keine fremden Hosts                                                                  |
| Knöpfe            | Ecken aus „Ecken“    | Stil gefüllt / Kontur / Text, Ecken frei in Stufen, Schatten an/aus, Großbuchstaben                                                                                     |
| Karten und Bilder | Ecken                | Rahmen, Schatten (3 Stufen), Bildformat der Kacheln (quadratisch, hochkant, quer)                                                                                       |
| Kopfzeile         | fest                 | Logo links oder mittig, Menü sichtbar oder eingeklappt, transparent über dem Banner                                                                                     |
| Banner            | 3 Layouts            | Höhe, Abdunklung des Bildes, Textausrichtung                                                                                                                            |
| Abstände          | 3 Stufen             | stufenlos in festen Grenzen (0,75–1,5)                                                                                                                                  |

Alles wird zu CSS-Variablen am äußeren Shop-Container – genau wie heute (`themeStyle`). Die
Komponenten lesen nur noch Variablen. Template-Updates bleiben damit sicher: Die Variablen sind
die Schnittstelle, nicht unsere Klassennamen.

**Das allein trifft nach Erfahrung 80–90 % eines Shop-Entwurfs.**

### Stufe 2 – Entwurf übernehmen mit Claude

Claude übersetzt den Entwurf in diese Tokens. Wir bauen dafür **keine eigene Figma-Anbindung**:

- **Figma:** Der Händler verbindet in claude.ai den Figma-Connector und den wawisys-Connector und
  schreibt: „Übernimm das Design aus dieser Figma-Datei in meinen Shop.“ Claude liest Variablen,
  Text- und Farbstile und einen Screenshot aus Figma, ordnet sie den Tokens zu und speichert einen
  **Entwurf** – wie heute, mit Vorschau-Link, veröffentlicht wird im Admin.
- **Claude-Entwurf:** Hat Claude den Shop als HTML/CSS-Entwurf (Artifact, Claude Design)
  gestaltet, liest es seine eigenen Farben, Schriften und Größen daraus ab und überträgt sie
  genauso.
- **Screenshot oder Website:** Claude schätzt Farben, Schriftcharakter und Stil ab – mit dem
  Hinweis, dass es eine Annäherung ist.
- **Ohne Claude:** Im Admin eine Datei mit Design-Tokens hochladen (W3C-Format „Design Tokens“, das
  Figma-Plugins wie Tokens Studio exportieren). Gleiche Zuordnung, gleicher Entwurf.

Neu dafür: ein Werkzeug `wawisys_design_import` (bzw. das erweiterte `wawisys_design_draft`), ein
erweiterter Gestaltungsleitfaden (`wawisys://design/leitfaden`) mit der Zuordnung „Figma-Variable
→ Token“, und ein **Übernahme-Bericht** im Entwurf: Was wurde übernommen, was angepasst (z. B.
„Textfarbe #9a9a9a auf Weiß zu schwach, auf #6b6b6b abgedunkelt“), was ging nicht (z. B. „Kopfzeile
mit zwei Menüzeilen gibt es nicht – nächstliegende Variante gewählt“).

### Stufe 3 – Zusatz-CSS für Profis (optional, später)

Für die letzten 10 %: ein Feld „Zusatz-CSS“ im Entwurf, nur mit diesen Leitplanken:

- **Nur über eine feste Schnittstelle:** Wir geben stabile Ankerpunkte vor (`data-wws="kopfzeile"`,
  `"produktkachel"`, `"preis"` …) und versprechen, sie bei Updates zu halten. Selektoren auf
  andere Klassen werden abgelehnt.
- **Geprüft auf dem Server** (CSS-Parser, Erlaubnisliste): kein `@import`, kein `url()` außer
  eigenen Bildern und Schriften, kein `content`, kein `position: fixed/sticky`, keine Regeln, die
  geschützte Elemente (Widerruf, Rechtstexte, Preise und Grundpreis, Cookie-Banner, Kasse)
  ausblenden, verschieben, verdecken oder durchsichtig machen. Höchstens 20 KB.
- **Nur im Entwurf**, Vorschau wie bisher, Veröffentlichen durch einen Menschen. Claude darf es
  schreiben, aber nicht veröffentlichen.
- **Gilt nicht für die Kasse:** Warenkorb und Checkout bleiben immer im Standard.
- Hinweis im Admin: „Zusatz-CSS kann nach Updates nachgebessert werden müssen.“

Stufe 3 bleibt ein Einfallstor, nur ein kleines. Mein Rat: erst Stufe 1 und 2 bauen und schauen,
ob der Bedarf danach noch da ist.

## Ablauf für den Händler (Stufe 1 + 2)

1. In claude.ai: „Übernimm das Design aus [Figma-Link] in meinen Shop.“
2. Claude liest den Entwurf, speichert einen wawisys-Entwurf und antwortet mit Vorschau-Link und
   Bericht („übernommen: …, angepasst: …, nicht möglich: …“).
3. Händler prüft die Vorschau, lässt Claude nachbessern („Knöpfe eckiger, Kopfzeile mittig“).
4. Im Admin unter Einstellungen → Shop gestalten: Vergleich Live/Entwurf, Veröffentlichen. Die
   Version bleibt zum Zurückholen.

## Was es kostet (grob)

| Sprint                              | Inhalt                                                                                                                                                                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G4 – Theme v3                       | Neue Tokens im Modell und in `resolveTheme` (abwärtskompatibel), Kontrastprüfung für alle Farbpaare, Komponenten auf Variablen umstellen, Admin-Formular „Shop gestalten“ mit den neuen Bereichen, eigene Schrift hochladen; Lighthouse ≥ 95 je Kombination |
| G5 – Übernahme aus Figma und Claude | MCP-Werkzeug und Leitfaden, Übernahme-Bericht im Entwurf, Import einer Token-Datei im Admin; Abnahme mit einer echten Figma-Datei                                                                                                                           |
| G6 – Zusatz-CSS (optional)          | Ankerpunkte `data-wws`, CSS-Prüfung mit Erlaubnisliste, Tests gegen die geschützten Elemente                                                                                                                                                                |

## Entschieden (Len, 27.10.)

1. **Alle drei Stufen** werden gebaut: Theme v3 (G4), Übernahme aus Figma/Claude (G5),
   Zusatz-CSS (G6).
2. **Eigene Schriften** dürfen hochgeladen werden (WOFF2, Händler bestätigt die Lizenz).
3. **Nur in den Tarifen Shop und Team** – die neuen Tokens, die Übernahme und das Zusatz-CSS.
   Start behält die Gestaltung von heute (Farben, Schriftpaare, Layouts, Ecken, Abstände). Fällt
   ein Shop auf Start zurück, zeigt er die Grundeinstellungen; die erweiterten Werte bleiben
   gespeichert und gelten wieder nach einem Upgrade.

Festgehalten in ENTSCHEIDUNGEN.md, Punkt 43; Sprints G4–G6 in SPRINTPLAN.md.
