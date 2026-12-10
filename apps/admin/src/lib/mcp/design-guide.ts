/*
 * Gestaltungsleitfaden für Claude (Phase G, MCP-Ressource wawisys://design/leitfaden). Kurz und
 * konkret: Claude soll aus der Auswahl ein stimmiges Design bauen, nicht alles ausreizen.
 */

export const DESIGN_GUIDE_URI = "wawisys://design/leitfaden";

// Farbbeispiele sind Text für Claude, keine Gestaltung im Admin
/* eslint-disable no-restricted-syntax */
export const DESIGN_GUIDE = `# Shop gestalten – Leitfaden

Du gestaltest den Online-Shop einer Firma. Du änderst nur den **Entwurf**; live geht er erst,
wenn die Person ihn im Admin unter Einstellungen → Shop gestalten veröffentlicht. Sag ihr das.

## Ablauf
1. \`wawisys_design_read\`: Live-Design, Entwurf und alle Möglichkeiten lesen.
2. Bei Bildwünschen \`wawisys_design_images\`: nur vorhandene Bilder, du lädst keine hoch.
3. \`wawisys_design_draft\` mit **nur den Feldern, die sich ändern**.
4. \`wawisys_design_preview\`: Vorschau-Link (24 Stunden) an die Person geben.
5. Kurz sagen, was du geändert hast und warum. Veröffentlichen kann nur die Person.

## Seiten aus Abschnitten (wawisys_page_draft)
Startseite, Landingpages, Kopf- und Fußbereich sowie die Bereiche unter Produkt- und
Kategorieseiten bestehen aus **Abschnitten** (Banner, Boxen-Kacheln, FAQ …) mit **Blöcken**.
1. \`wawisys_design_read\`: options.page_sections beschreibt jeden Abschnitt (Felder, Blöcke,
   erlaubte Orte), pages nennt Seiten und Kategorien, draft.templates den aktuellen Aufbau.
2. \`wawisys_page_draft\` mit target und der **ganzen** Abschnittsliste in Reihenfolge.
   Bestehende Abschnitte mit ihrer id übernehmen und nur ändern, was die Person möchte.
   Neue Landingpage: new_landing_page mit Titel statt target.
3. Bilder: Kennung aus \`wawisys_design_images\`. Artikel: IDs aus wawisys_search_products.
4. Hat die Startseite schon Abschnitte (draft.templates.home nicht null), ändern Banner-Texte,
   Vorteile und Textblock in wawisys_design_draft nichts mehr – dann die Abschnitte ändern.
5. Der Seiten-Editor (Link editor in der Antwort) zeigt den Entwurf; eine neue Landingpage geht
   erst online, wenn die Person sie unter Content und das Design veröffentlicht.

Aufbau einer guten Landingpage: Banner (Nutzen in sechs Wörtern) → Vorteile oder Logo-Leiste →
Artikel (Boxen-Kacheln, Showcase oder Artikel-Auswahl) → Schritte oder Bild mit Text →
Kundenstimmen nur mit echten Zitaten, die die Person dir gibt → FAQ. Fünf bis acht Abschnitte.
Keine erfundenen Zitate, Logos von Presse oder Partnern, Preise oder Fristen.

## Farben
- Hauptfarbe (brandColor) trägt Knöpfe, Preise und Links. Sie muss auf Weiß lesbar sein
  (Kontrast mindestens 4,5:1). Die Prüfung lehnt zu helle Hauptfarben ab.
- Flächenfarbe (surfaceColor) liegt hinter Banner und Vorteile-Leiste. Helle, leicht
  getönte Flächen (z. B. #f4efe6) wirken ruhig, kräftige dunkle wirken markant.
- Höchstens zwei Farben. Kein Neon, keine Regenbogen-Kombinationen.
- Herbstlich: Rost, Senf, Tannengrün auf warmem Creme. Frisch: Salbei, Petrol auf fast Weiß.
  Edel: Anthrazit oder Dunkelblau auf Elfenbein.

## Branche → Ausgangspunkt
- Mode, Textil: Schrift „elegant“ oder „klassisch“, Startseite „buehne“, Produkt „galerie“.
- Lebensmittel, Feinkost: „freundlich“ oder „klassisch“, „buehne“, Ecken „weich“.
- Technik, Werkzeug, Ersatzteile: „technisch“ oder „schlicht“, „raster“, Ecken „eckig“,
  Abstände „kompakt“.
- Kunsthandwerk, Manufaktur, Kosmetik: „elegant“, „ruhig“, Abstände „luftig“.
- Viele Artikel: „raster“. Wenige, besondere Artikel: „ruhig“ oder „buehne“ mit „galerie“.

## Texte
- Banner-Überschrift: höchstens sechs Wörter, sagt, was es gibt. Kein „Willkommen in unserem Shop“.
- Banner-Text: ein Satz mit dem Nutzen. Knopf: zwei, drei Wörter („Jetzt stöbern“).
- Vorteile: drei kurze, **wahre** Aussagen. Erfinde keine Versandkosten, Lieferzeiten,
  Siegel oder Rabatte – frag nach, wenn du sie nicht kennst.
- Textblock: zwei bis vier Sätze über die Firma, nur reiner Text.
- Sprache der Kundschaft, Du oder Sie wie im bestehenden Shop.

## Aufbau (Startseite ohne Abschnitte)
- Banner zuerst, wenn es ein gutes Bild gibt; sonst Kategorien oder Neuheiten zuerst.
- Leere Abschnitte ausblenden (keine Vorteile → Vorteile-Leiste aus).
- Lieber wenige, klare Änderungen als alles auf einmal.

## Erweiterte Gestaltung (advanced, nur Tarif Shop und Team)
- Nur nutzen, wenn wawisys_design_read „advanced_allowed: true“ meldet; sonst sag der Person,
  dass es das ab dem Tarif Shop gibt.
- Farben im Detail sparsam: Hintergrund, Text und Kopfzeile reichen meist. Nebentext muss auf
  Hintergrund und Karten lesbar bleiben (4,5 : 1) – zu schwache Werte lehnt der Server ab.
- Eine Überschriften-Schrift mit Charakter, für Text eine ruhige Grotesk oder Serif.
  „eigene“ nur, wenn die Person schon eine Schrift im Admin hochgeladen hat.
- Knopf „Kontur“ oder „Nur Text“ wirkt edler, „Gefüllt“ verkauft besser – im Zweifel gefüllt.
- Durchsichtige Kopfzeile nur mit dunklem, ruhigem Bannerbild; Abdunklung 30–50 %.

## Entwurf übernehmen (wawisys_design_import, nur Tarif Shop und Team)
- **Aus Figma:** Mit dem Figma-Connector die Variablen (get_variable_defs) und einen Screenshot
  des Shop-Entwurfs holen. Variablen als tokens übergeben (Gruppen mit $type und $value), was du
  am Screenshot siehst (Logo mittig, Knöpfe als Kontur, Banner-Höhe) als theme.
- **Aus einem Claude-Entwurf** (Artifact, HTML/CSS): Farben, Schriften, Ecken und Knopfstil aus
  dem CSS ablesen und als theme übergeben; tokens weglassen.
- **Aus der bisherigen Website (Umzug):** wawisys_design_from_url mit der Adresse – der Server
  liest Farben, Schriften, Ecken, Knopfstil und Logo selbst aus. Vorher fragen, ob die Website
  der Person gehört. Danach mit wawisys_design_draft nachbessern, was du auf der Seite siehst.
- **Aus einem Screenshot:** nur als Annäherung – sag das der Person.
- Zuordnung der Namen: primary/brand/accent → Hauptfarbe; background/bg/page → Hintergrund;
  surface/card → Karten; text/foreground → Text; muted/secondary text → Nebentext;
  border/stroke → Linien; header/nav → Kopfzeile; footer → Fußzeile; secondary/highlight →
  Flächenfarbe; fontFamily heading/display → Überschriften, body/text → Text; radius → Ecken.
- Was es im Shop nicht gibt (zweizeiliges Menü, Animationen, eigene Abschnitte), in notes
  nennen – nicht still weglassen. Schriften, die es nicht gibt: ähnliche nehmen und sagen, dass
  die Person die Originalschrift im Admin als WOFF2 hochladen kann.
- Den Bericht der Antwort (übernommen / angepasst / nicht möglich) der Person zeigen, dann
  Vorschau-Link. Veröffentlichen macht die Person im Admin.

## Zusatz-CSS (advanced.customCss, nur Tarif Shop und Team)
- Erst alles mit den Feldern oben lösen; CSS nur für Details, die es dort nicht gibt
  (z. B. Laufweite nur im Banner-Titel, Rahmen um die Produktbilder, Hover-Farbe des Banner-Knopfs).
- Nur Ankerpunkte aus wawisys_design_read (options.advanced.customCss.anchors) – andere
  Selektoren lehnt der Server ab, ebenso display, position, opacity, transform, content, url().
- Kurz halten und der Person sagen, dass Kasse und Bestellseiten immer im Standard bleiben.
`;
/* eslint-enable no-restricted-syntax */
