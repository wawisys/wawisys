# Seiten-Baukasten (Section-Editor) – Konzept

Stand 09.12.2026 · Len. Phase W im [SPRINTPLAN](SPRINTPLAN.md), Entscheidung 108. Löst Entscheidung 14 („ein Template mit Einstellungen“) ab und
erweitert Phase G. Entscheidung 37 gilt weiter: kein eigenes HTML oder CSS vom Händler.

## Ziel

Shops werden aus **Abschnitten** (Sections) zusammengesetzt, wie in Shopify OS 2.0: Händler ordnen
Abschnitte frei an, setzen denselben Abschnitt mehrfach ein, füllen ihn mit **Blöcken** (z. B. „Box“
in „Boxen“) und stellen alles in einem Editor mit Live-Vorschau ein. Das Design kommt aus Figma: Aus
einem Seitenlayout entstehen **Komponenten im Code**, die danach alle Händler nutzen können.

Entschieden (Len, 08.12.):

1. Neue Abschnitte (auch die, die für einen bestimmten Shop entstehen) stehen **allen Händlern**
   zur Verfügung. Sie werden darum allgemein benannt („Boxen-Kacheln“ statt „<Shopname> Boxen“)
   und lesen nur Design-Tokens – kein fest eingebautes Aussehen eines Shops.
2. **Frei anlegbare Landingpages** gehören dazu.
3. Aus Figma kommen **Seitenlayouts** (keine Komponentenbibliothek). Wir zerlegen sie in
   Abschnitte und Blöcke (siehe „Von Figma zum Abschnitt“).

## Begriffe

| Begriff     | Bedeutung                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Abschnitt   | Ein Baustein der Seite, z. B. Banner, Boxen-Kacheln, FAQ. Code (React) + Beschreibung seiner Einstellungen |
| Block       | Wiederholbares Element in einem Abschnitt, z. B. eine Box, eine Frage, ein Logo                            |
| Einstellung | Ein Feld eines Abschnitts oder Blocks (Text, Bild, Produkt, Link, Auswahl, Regler …)                       |
| Vorlage     | Die Abschnittsliste eines Seitentyps: Startseite, Produkt, Kategorie, Landingpage                          |
| Gruppe      | Abschnitte, die auf allen Seiten stehen: Kopfbereich (Laufband, Kopfzeile), Fußbereich                     |
| Registry    | Die Liste aller Abschnitte im Code; nur was dort steht, kann im Editor gewählt und im Shop gezeigt werden  |

## Bausteine

### 1. Registry der Abschnitte (`packages/db/src/sections/`, exportiert als `@wawisys/db/sections`)

Jeder Abschnitt wird einmal beschrieben – ohne React, damit Admin, Shop, MCP und Datenbank-Schicht
dieselbe Beschreibung nutzen:

```ts
defineSection({
  type: "box-tiles",
  label: "Boxen-Kacheln",
  group: "Produkte",
  settings: {
    title: text({ label: "Überschrift", max: 80, default: "Entdecke unsere Boxen" }),
    columns: range({ label: "Spalten (Desktop)", min: 1, max: 4, default: 3 }),
    aspect: select({ label: "Bildformat", options: ASPECTS, default: "hochkant" }),
  },
  blocks: {
    box: {
      label: "Box",
      settings: {
        badge: text({ label: "Badge", max: 20 }),
        product: product({ label: "Produkt" }),
        image: image({ label: "Bild" }),
        background: color({ label: "Hintergrund" }),
      },
    },
  },
  maxBlocks: 12,
  presets: [/* Startinhalt beim Hinzufügen */],
});
```

- **Feldtypen:** `text`, `textarea`, `richtext` (Format der Inhaltsseiten, `content-rules.ts`),
  `image` (nur aus dem eigenen Medienspeicher), `product`, `products`, `category`, `link`
  (`safeHref`), `select`, `range`, `toggle`, `color`. Jeder Feldtyp bringt seine Prüfung mit:
  Längen, Grenzen, erlaubte Werte, Kontrast bei Farben.
- **Prüfen wie `resolveTheme`:** gespeichertes JSON → immer vollständige, gültige Werte. Unbekannte
  Abschnitte, Blöcke und Felder fallen weg, fehlende bekommen den Standardwert. So zerlegt kein
  Template-Update eine Seite, und Claude kann nichts Ungültiges speichern.
- **Keine neue Abhängigkeit:** `packages/db` hat kein Zod; die Prüfung ist handgeschrieben wie in
  `theme.ts`. Admin-Aktionen und MCP prüfen ihre Eingabe weiter mit Zod am Rand (harte Regel 4).

### 2. Seitenmodell im Theme

Vorlagen und Gruppen liegen **im Theme-JSON** (`theme.templates`). Damit gelten Entwurf,
Vorschau-Link, Veröffentlichen, Verlauf, „per Claude“ und die letzten 10 Versionen aus Phase G
ohne neue Tabellen auch für Seiten.

```ts
interface SectionInstance {
  id: string;           // kurz, zufällig, stabil (für Editor und Anker)
  type: string;         // Schlüssel aus der Registry
  visible: boolean;
  settings: Record<string, unknown>;
  blocks: { id: string; type: string; visible: boolean; settings: Record<string, unknown> }[];
}
theme.templates = {
  home: SectionInstance[] | null,       // null = aus den alten Feldern abgeleitet (Übergang)
  pages: { [inhaltsseitenId]: SectionInstance[] },  // Landingpages (W3)
  product: SectionInstance[],   // unter jeder Produktseite (W3)
  category: SectionInstance[],  // unter jeder Kategorieseite (W3)
  header: SectionInstance[],    // Kopfbereich über der Kopfzeile, alle Seiten (W3)
  footer: SectionInstance[],    // Fußbereich über der Fußzeile, alle Seiten (W3)
}
```

- **Grenzen** (`TEMPLATE_LIMITS`): 40 Abschnitte je Vorlage, 50 Blöcke je Abschnitt, 30
  Landingpage-Vorlagen, Theme-JSON höchstens 1 MB.
- **Übergang:** Solange `templates.home` fehlt, wird die Startseite aus den bisherigen Feldern
  (`sections`, `heroTitle`, `usps`, `textBlock` …) abgeleitet – bestehende Shops sehen gleich aus.
  Speichert der Editor das erste Mal, gilt nur noch `templates.home`. Die alten Felder bleiben
  gespeichert; ändert Claude sie über `wawisys_design_draft`, obwohl die Startseite schon
  Abschnitte hat, sagt die Antwort, dass das dort nicht wirkt (W5).
- **Landingpages:** Die Vorlage einer Inhaltsseite (`content_pages`, kind `page`) liegt unter
  ihrer ID in `theme.templates.pages`. Ohne Vorlage ist sie eine Textseite wie bisher, mit Vorlage
  zeigt sie Abschnitte. Titel, Adresse, Menü, Status und SEO bleiben an der Inhaltsseite, die
  Gestaltung am Theme – wie bei Shopify (Seite + Vorlage). Keine neue Spalte nötig (geändert in
  W3 gegenüber dem ersten Entwurf mit `content_pages.template`); Vorlagen gelöschter Seiten fallen
  beim nächsten Speichern weg. Höchstens 30 Landingpages (`MAX_PAGE_TEMPLATES`).

### 3. Darstellung im Shop (`apps/storefront/src/sections/`)

- Je Abschnitt eine Server-Komponente; eine Liste `RENDERERS[type]` verbindet Registry und Code.
  Ein Test prüft, dass jeder Typ der Registry einen Renderer hat und umgekehrt.
- `SectionList` rendert eine Vorlage: unsichtbare und leere Abschnitte fallen weg, der erste mit
  Bildern lädt sofort (LCP), Abstände wie bisher aus `--shop-gap`.
- Jeder Abschnitt trägt `data-section="<id>"` (Editor: anklicken, hervorheben) und seine
  `data-wws`-Anker (Zusatz-CSS aus G6). Anker in neuen Abschnitten kommen in `CSS_ANCHORS`.
- Abschnitte lesen **nur Design-Tokens** (CSS-Variablen aus `themeStyle`). Farbfelder eines
  Abschnitts werden zu Variablen am Abschnitt (`--section-bg`), nie zu Klassen mit Hex-Werten.
- Daten (Produkte, Kategorien) holt jeder Abschnitt selbst über `withTenant`; gleiche Abfragen
  einer Seite werden mit `cache()` zusammengelegt.

### 4. Editor im Admin (Einstellungen → Shop gestalten → Seiten)

Aufbau wie bei bekannten Theme-Editoren, mobil zuerst:

- **Links:** Baum mit Kopfbereich, Vorlage, Fußbereich; Abschnitte und ihre Blöcke; „Abschnitt
  hinzufügen“ (Auswahl mit Gruppen und Vorschaubild), „Block hinzufügen“. Verschieben per Ziehen
  **und** per Pfeilen (Daumen, Tastatur), Duplizieren, Ausblenden, Löschen.
- **Mitte:** echter Shop mit dem Entwurf im `iframe` (vorhandener Vorschau-Mechanismus). Änderungen
  gehen per `postMessage` in die Vorschau, die den Abschnitt neu lädt. Klick auf einen Abschnitt in
  der Vorschau wählt ihn im Baum. Umschalter Desktop/Handy, Wahl der Seite (Startseite, Produkt …).
- **Rechts:** Formular, **automatisch aus der Registry** erzeugt. Für einen neuen Abschnitt baut
  niemand ein Formular.
- Rückgängig/Wiederholen, Speichern = Entwurf (mit Konfliktprüfung `expected` wie heute),
  Veröffentlichen wie bisher. Recht `shop:design`.
- Auf dem Handy: Baum und Formular als Blätter übereinander, Vorschau über „Ansehen“.

### 5. Claude (MCP)

- `wawisys_design_read` liefert zusätzlich `options.page_sections` (die Registry als Daten aus
  `describeSections()`: Felder mit Art, Grenzen, Standard; Blöcke; erlaubte Orte),
  `options.page_field_values` (wie Werte je Feldart aussehen) und `pages` (feste Vorlagen,
  Landingpages mit Status, Kategorien). Der Aufbau selbst steht in `draft.templates`.
- `wawisys_page_draft` setzt die ganze Abschnittsliste einer Vorlage (`target`) im Entwurf oder
  legt mit `new_landing_page` eine Landingpage an (Inhaltsseite als Entwurf + Vorlage). Gleiche
  Prüfung wie der Editor (`checkTemplate`, `lib/page-save.ts`), gleiches Limit von 30
  Entwurfsänderungen je Stunde. Bilder als Kennung aus `wawisys_design_images` – unbekannte
  Kennung ist ein Fehler. Unbekannte oder am Ort nicht erlaubte Abschnitte fallen weg, die
  Antwort sagt wie viele (`dropped`).
- Weiter kein Werkzeug zum Veröffentlichen (Entscheidung 37). Der Leitfaden
  `wawisys://design/leitfaden` hat einen Teil „Seiten aus Abschnitten“.

## Von Figma zum Abschnitt

Figma liefert Seitenlayouts. Daraus wird Code, nicht Laufzeit-Import:

1. **Zerlegen:** Das Seitenlayout in Abschnitte schneiden (eine horizontale Zone = ein Abschnitt),
   Wiederholungen darin als Blöcke. Was es schon gibt, wird als Einstellung ergänzt statt neu
   gebaut (z. B. Banner mit „Burst“-Badge = Banner + Einstellung).
2. **Tokens zuerst:** Farben, Schriften, Ecken, Schatten über den Import aus G5 ins Theme. Was dort
   nicht hinpasst, wird ein neuer Token, kein Sonderfall im Abschnitt.
3. **Abschnitt bauen:** Claude Code liest das Layout über den Figma-Connector (muss in claude.ai
   freigeschaltet sein) oder aus Export/Screenshot, schreibt Registry-Eintrag + Renderer + Tests.
4. **Prüfen:** Vorschau 360/1280 px ohne Überlauf, Lighthouse mobil ≥ 95, Barrierefreiheit 100,
   Touch-Ziele ≥ 44 px; Review im Pull Request.
5. **Benennen:** allgemein und deutsch im Editor, englisch als `type` im Code.

## Abschnitte der ersten Liste

Aus dem Seitenlayout eines Abo-Box-Shops abgeleitet; die Optik wird mit dessen Figma-Datei
verfeinert.

| Im Vorbild-Layout | Abschnitt für alle                  | Typ                | Blöcke  | Stand                        |
| ----------------- | ----------------------------------- | ------------------ | ------- | ---------------------------- |
| Marquee           | Laufband                            | `announcement`     | Hinweis | ☑ W3                         |
| Header            | Kopfzeile (fest) + Kopfbereich      | –                  | –       | ☑ W3 (Kopfzeile bleibt fest) |
| Hero (Burst)      | Banner mit Badge                    | `hero`             | –       | ☑ W4                         |
| Press-Logos       | Logo-Leiste                         | `logos`            | Logo    | ☑ W4                         |
| Adventskalender   | Aktionsbanner                       | `promo`            | –       | ☑ W4                         |
| Akkordeon         | Akkordeon / FAQ                     | `accordion`        | Frage   | ☑ W4                         |
| How it works      | Schritte                            | `steps`            | Schritt | ☑ W4                         |
| Boxen             | Boxen-Kacheln                       | `box-tiles`        | Box     | ☑ W4                         |
| Box-Slider        | Artikel-Auswahl, Darstellung Slider | `product-grid`     | –       | ☑ W4                         |
| Product Showcase  | Produkt-Showcase                    | `product-showcase` | Artikel | ☑ W4                         |
| Community         | Bild mit Text                       | `image-text`       | –       | ☑ W4                         |
| FAQ Felder        | Akkordeon / FAQ                     | `accordion`        | Frage   | ☑ W4                         |
| Wort-Wechsler     | Wort-Wechsler                       | `word-rotator`     | Wort    | ☑ W4                         |
| Newsletter        | Newsletter                          | `newsletter`       | –       | ☑ W4 (NEWSLETTER.md)         |
| Testimonials      | Kundenstimmen                       | `testimonials`     | Stimme  | ☑ W4                         |
| Reviews           | Bewertungen (echte aus dem Shop)    | `reviews`          | –       | ☑ R5 (BEWERTUNGEN.md)        |
| Video             | Video (YouTube/Vimeo, Zwei-Klick)   | `video`            | –       | ☑ Q10                        |
| Kontaktformular   | Kontaktformular (Mail an Händler)   | `contact-form`     | Thema   | ☑ W9                         |

Abweichungen von der ersten Liste (W4, 09.12.):

- **Akkordeon und FAQ** sind ein Abschnitt. Der Schalter „Als FAQ für Suchmaschinen“ gibt die
  Fragen zusätzlich als `FAQPage` aus. Aufklappen geht mit `<details>`, ohne JavaScript.
- **Box-Slider** ist kein eigener Abschnitt, sondern die Darstellung „Slider“ der Artikel-Auswahl.
  Dieselbe Quelle (neueste Artikel, eine Kategorie, eigene Auswahl), eine Reihe zum Wischen.
- **Kundenstimmen** sind Zitate, die der Händler einträgt. Sie haben keine Sterne und keine
  Auszeichnung als Bewertung, dafür ein Feld „Hinweis zur Herkunft“ (UWG § 5b). Echte Bewertungen
  kommen aus Phase R.
- **Newsletter** meldet mit Double-Opt-in an (NEWSLETTER.md). Der Einwilligungstext unter dem Feld
  ist fest; Überschrift, Text, Knopf und Hintergrund sind frei. Im Editor-Modus ist das Formular wie
  alle Formulare ohne Wirkung.
- Die Optik ist vorläufig: Alle Abschnitte lesen Farben, Ecken, Schriften und Abstände aus dem
  Theme. Mit der Figma-Datei werden Maße und Varianten angepasst; Einstellungen und gespeicherte
  Seiten bleiben dabei gültig.

## Neuen Abschnitt bauen (für Entwickler)

Am Beispiel „Zahlen-Leiste“ (`stats`): drei Kennzahlen nebeneinander.

1. **Beschreibung** in `packages/db/src/sections/` (eigene Datei je Thema, z. B. `content.ts`):

   ```ts
   export const statsSection = defineSection({
     type: "stats", // englisch, kebab-case – nie umbenennen, steht in gespeicherten Seiten
     label: "Zahlen-Leiste", // deutsch, allgemein (keine Händlernamen)
     group: "vertrauen", // Gruppe in „Abschnitt hinzufügen“ (SECTION_GROUPS)
     description: "Drei bis vier Kennzahlen nebeneinander.",
     wide: false, // true = volle Breite
     media: false, // true = kann Bilder zeigen (erster solcher lädt sofort)
     places: ["main"], // wo erlaubt: main, header, footer (Standard: main, footer)
     settings: { title: text({ label: "Überschrift", max: 80 }) },
     blocks: {
       stat: defineBlock({
         label: "Zahl",
         settings: {
           value: text({ label: "Zahl", max: 12 }),
           label: text({ label: "Beschriftung", max: 40 }),
         },
       }),
     },
     maxBlocks: 4,
     presetBlocks: [{ type: "stat" }, { type: "stat" }, { type: "stat" }],
   });
   ```

   Feldarten: `text`, `textarea`, `richtext`, `image`, `product`, `products`, `category`, `link`,
   `select`, `range`, `toggle`, `color`. Jede prüft ihren Wert selbst; eine neue Feldart braucht
   `resolveField`, ein Eingabefeld in `apps/admin/.../seiten/field-input.tsx` und einen Eintrag in
   `FIELD_VALUES` (MCP).

2. **Eintragen** in `SECTION_TYPES` (`types.ts`) und, bei neuer Datei, in `index.ts`.
3. **Renderer** in `apps/storefront/src/sections/` (Server-Komponente, `Renderer<"stats">`) und in
   `RENDERERS` (`section-list.tsx`) eintragen – fehlt er, schlägt der Typcheck fehl. Werte mit
   `settingsOf`/`blocksOf` lesen; nichts zu zeigen → `null`. Nur Design-Tokens (Klassen wie
   `bg-brand`, `rounded-card`, `shop-button`, `shop-card`); Farben aus Einstellungen über
   `surface()` aus `components/home/parts.tsx`, nie Hex im Code. Touch-Ziele ≥ 44 px, Bewegung
   nur ohne `prefers-reduced-motion`.
4. **Anker** `data-wws="…"` am Abschnitt und in `CSS_ANCHORS` (`theme-css.ts`); der Test in
   `anchors.test.ts` prüft beides.
5. **Tests** in `sections.test.ts`: Standardwerte gültig, Grenzen, besondere Felder.
6. **Nichts sonst:** Formular im Editor, Auswahl „Abschnitt hinzufügen“, Prüfung beim Speichern
   und die Beschreibung für Claude entstehen aus der Registry.
7. **Ändern ohne Bruch:** Neue Einstellungen bekommen einen Standardwert, der das bisherige
   Aussehen ergibt. Einstellungen umbenennen oder `type` ändern bricht gespeicherte Seiten –
   stattdessen neue Einstellung anlegen und die alte noch lesen.

## Was bewusst nicht kommt

- Kein freies HTML/CSS und kein Liquid – nur Registry-Abschnitte (Entscheidung 37, G6 bleibt).
- Kein Laufzeit-Import aus Figma, der Komponenten erzeugt: Komponenten sind geprüfter Code.
- Keine Abschnitte in Kasse, Zahlung, Bestellstatus, Widerruf, Kundenportal (wie G6).
- Keine Abschnitte aus Apps von Dritten (kommt mit dem App-Marktplatz, eigene Entscheidung).

## Weitergabe an wawisys

Alles entsteht so, dass es ohne Anpassung in `wawisys/wawisys` passt: keine Händlernamen im Code,
deutsche Texte, Tests wie im Kern.
