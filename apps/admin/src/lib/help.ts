import { APPS, CATEGORIES } from "@wawisys/apps";

/*
 * Hilfe (Phase N, N3): Gliederung aller Funktionen – Warenwirtschaft, Shop, Apps, Anbindungen. Jeder
 * Eintrag erklärt, wofür es da ist und wie es geht (Schritte, Tipps), und führt zur Stelle im Admin. Die Apps kommen aus dem Katalog, damit die Liste aktuell
 * bleibt; ihre Schritte stehen in APP_HELP. help.test.ts prüft, dass jede Adresse eine Seite im Admin hat.
 */

export interface HelpTopic {
  title: string;
  /** Wofür es da ist – ein, zwei Sätze */
  text: string;
  /** So geht's: Schritte mit den Bezeichnungen aus dem Admin */
  steps?: string[];
  /** Gut zu wissen: Grenzen, Zusammenhänge, häufige Fragen */
  tips?: string[];
  /** Seite im Admin */
  href: string;
  /** Zusätzliche Suchwörter */
  keywords?: string;
  /** Nur bei Apps: noch nicht verfügbar */
  soon?: boolean;
}

export interface HelpSection {
  id: string;
  title: string;
  intro: string;
  topics: HelpTopic[];
}

type HowTo = Pick<HelpTopic, "steps" | "tips">;

/** Claude – unter Anbindungen und als App */
const CLAUDE_HELP: HowTo = {
  steps: [
    "Unter Einstellungen → „API-Schlüssel“ bei „Mit Claude verbinden“ die Adresse des MCP-Servers kopieren (app.wawisys.com/mcp).",
    "In claude.ai unter Einstellungen → Konnektoren „Benutzerdefinierten Konnektor hinzufügen“ wählen und die Adresse eintragen.",
    "Mit deinem wawisys-Konto anmelden und die Firma wählen.",
    "Für Claude Code stattdessen unter „Neuer Schlüssel“ einen Schlüssel anlegen und den angezeigten Befehl im Terminal ausführen.",
    "Im Chat fragen, z. B. „Welche Artikel laufen diese Woche leer?“ – verbundene Anwendungen trennst du unter API-Schlüssel mit „Trennen“.",
  ],
  tips: [
    "Claude kennt deine Abos: Liste, Kennzahlen wie MRR und Abwanderung – und pausiert, setzt fort, überspringt oder kündigt ein Abo erst, nachdem es mit dir abgestimmt hat.",
    "Kundengruppen: Claude liest und setzt Händlerpreise und Staffeln, legt Gruppen an und ordnet Kunden per Kundennummer oder E-Mail zu, z. B. „Nimm Kunde 10023 in die Gruppe Händler auf“. Dafür braucht der Zugang die Rechte für Kunden; gelöscht werden Gruppen nur im Admin.",
    "Die Claude-Anbindung gibt es ab dem Tarif Shop.",
    "Claude handelt mit den Rechten der angemeldeten Person bzw. des Schlüssels und fragt vor Änderungen nach. Stornos und Erstattungen gehen nur im Admin.",
    "Am Shop-Design ändert Claude nur den Entwurf – veröffentlichen kannst du unter „Shop gestalten“.",
  ],
};

/** PayPal und Stripe – eigene Zugangsdaten des Händlers (Einstellungen → Zahlung) */
const PAYPAL_HELP: HowTo = {
  steps: [
    "Auf developer.paypal.com mit deinem PayPal-Geschäftskonto anmelden und unter „Apps & Credentials“ eine App anlegen (Sandbox und Live getrennt).",
    "Unter Einstellungen → „Zahlung“ bei PayPal die Umgebung wählen, Client-ID und Secret eintragen und „Prüfen und speichern“ tippen.",
    "Für den Entwurf die Sandbox eintragen, vor der Eröffnung die Live-Zugangsdaten.",
  ],
  tips: [
    "Im Entwurf werden nur Sandbox-Zugangsdaten angeboten, im geöffneten Shop nur Live-Zugangsdaten.",
    "Stornierst du eine mit PayPal bezahlte Bestellung vor dem Versand, erstattet PayPal den Betrag.",
    "Für Abos im Warenkorb wird PayPal vorerst nicht angeboten – dafür Mollie oder Vorkasse.",
  ],
};

const STRIPE_HELP: HowTo = {
  steps: [
    "Im Stripe-Dashboard unter Entwickler → „API-Schlüssel“ den Secret Key kopieren (sk_test_… für Tests, sk_live_… für echtes Geld).",
    "Unter Einstellungen → „Zahlung“ bei Stripe einfügen und „Prüfen und speichern“ tippen.",
    "Die Zahlarten (Karte, Apple Pay, Google Pay …) im Stripe-Dashboard unter Einstellungen → Zahlungsmethoden einschalten.",
  ],
  tips: [
    "Im Entwurf wird nur ein Testschlüssel angeboten, im geöffneten Shop nur ein Live-Schlüssel.",
    "Stornierst du eine mit Stripe bezahlte Bestellung vor dem Versand, erstattet Stripe den Betrag.",
    "Kommt ein Kunde nach der Zahlung nicht zurück in den Shop, gleicht wawisys die Zahlung nach einigen Minuten selbst ab.",
  ],
};

/** Mollie – unter Anbindungen und als App */
const MOLLIE_HELP: HowTo = {
  steps: [
    "Unter Einstellungen → „Zahlung“ „Mit Mollie verbinden“ tippen.",
    "Bei Mollie anmelden und wawisys freigeben – du kommst danach zurück ins Admin.",
    "Die Zahlarten (Karte, PayPal, Apple Pay …) im Mollie-Dashboard einschalten.",
    "Für Abo-Abbuchungen: Zeigt die Seite einen Hinweis zur Freigabe für Kunden und Mandate, „Erneut mit Mollie verbinden“ tippen.",
  ],
  tips: [
    "Bis Mollie dein Konto für echtes Geld freigeschaltet hat (Firmendaten, Ausweis, Bankkonto), laufen nur Testzahlungen; die Freigabe erscheint automatisch.",
    "Das Geld geht direkt an dich, wawisys bekommt keinen Zugriff auf dein Konto. Mollie verbinden darf nur der Inhaber.",
    "Stornierst du eine mit Mollie bezahlte Bestellung vor dem Versand, erstattet Mollie den Betrag.",
  ],
};

const START: HelpSection = {
  id: "start",
  title: "Erste Schritte",
  intro: "Firma einrichten, Team einladen und den Shop eröffnen.",
  topics: [
    {
      title: "Dashboard",
      text: "Umsatz heute, offene Bestellungen und was als Nächstes zu tun ist.",
      steps: [
        "„Offen“ antippen: Bestellungen, die noch auf die Zahlung warten.",
        "„Zu versenden“ antippen: bezahlte Bestellungen, die noch raus müssen.",
        "Unter „Nächster Schritt“ steht, welcher Pflichtpunkt vor der Eröffnung fehlt – „Zur Prüfliste“ führt hin.",
        "„Niedriger Bestand“ antippen: Varianten am oder unter dem Mindestbestand.",
      ],
      tips: [
        "Jede Kachel erscheint nur, wenn deine Rolle den Bereich sehen darf – Umsätze z. B. nur mit dem Recht „Umsätze sehen“.",
        "Solange der Shop im Entwurf ist, enthalten die Zahlen Testbestellungen.",
        "Die Kachel „Aktive Abos“ erscheint, sobald es Abo-Pläne oder Abos gibt.",
      ],
      href: "/",
      keywords: "übersicht start umsatz",
    },
    {
      title: "Shop eröffnen",
      text: "Pflichtpunkte vor dem Livegang abhaken. Vorher sehen Besucher einen Vorschau-Hinweis und Bestellungen sind Testbestellungen.",
      steps: [
        "Unter Einstellungen → „Shop eröffnen“ die Liste „Vor dem Eröffnen“ durchgehen; jeder Punkt führt zur passenden Seite.",
        "Die Pflichtpunkte erledigen: Abo-Tarif, Firmenprofil mit Anschrift, E-Mail und Steuernummer/USt-ID, AGB, Widerrufsbelehrung, Datenschutzerklärung, mindestens eine Versandzone und eine Zahlart für echtes Geld.",
        "Sind alle erledigt, „Shop eröffnen“ tippen und bestätigen.",
        "Zurück in die Vorschau geht es mit „Shop schließen (Vorschau)“.",
      ],
      tips: [
        "Ab der Eröffnung sind Bestellungen echt und verbindlich, und Suchmaschinen dürfen den Shop aufnehmen.",
        "Soll der geöffnete Shop noch nicht bei Google stehen, vorher unter „Suchmaschinen“ auf „Aufnahme ausschalten (noindex)“ tippen.",
        "„Aktive Artikel mit Bestand“ ist nur empfohlen – ohne Bestand kann aber niemand bestellen.",
        "Eröffnen und schließen darf nur der Inhaber.",
        "Video dazu: „Online-Shop eröffnen“ ganz oben in der Hilfe.",
      ],
      href: "/einstellungen/livegang",
      keywords:
        "livegang vorschau test online eröffnung video youtube anleitung noindex google suchmaschinen",
    },
    {
      title: "Firmenprofil",
      text: "Name, Adresse, Steuernummer, Bankverbindung, Logo und Kleinunternehmer-Regel. Hier lässt sich die Firma auch löschen.",
      steps: [
        "Unter Einstellungen → „Firmenprofil“ „Firmenname (wie im Handelsregister)“, Anschrift und „E-Mail für Kunden“ eintragen.",
        "Unter „Steuern“ „USt-IdNr.“ oder „Steuernummer“ angeben; als Kleinunternehmer „Kleinunternehmer nach § 19 UStG“ anhaken.",
        "Unter „Bankverbindung für Rechnungen“ Kontoinhaber, IBAN und BIC eintragen.",
        "Bei „Neues Logo hochladen“ ein Bild wählen und „Speichern“ tippen.",
      ],
      tips: [
        "Aus diesen Angaben entstehen Impressum und Rechnungen; ohne sie lässt sich der Shop nicht eröffnen. Mit IBAN ist auch Vorkasse aktiv.",
        "Logo: PNG, JPG oder WebP, höchstens 2 MB. Als Kleinunternehmer weisen Rechnungen keine Umsatzsteuer aus.",
        "„Firma endgültig löschen“ darf nur der Inhaber – nicht möglich mit echten Rechnungen, laufendem Tarif oder verbundener eigener Domain.",
      ],
      href: "/einstellungen/firma",
      keywords: "logo adresse ust steuer kleinunternehmer impressum iban bank",
    },
    {
      title: "Team",
      text: "Mitarbeitende einladen und Rollen vergeben. Jede Rolle sieht nur, was sie darf – auch über Claude.",
      steps: [
        "Unter Einstellungen → „Team“ bei „Person einladen“ die „E-Mail-Adresse“ eintragen.",
        "Eine „Rolle“ wählen, z. B. Lager, Versand, Buchhaltung oder Kundenservice.",
        "„Einladung schicken“ tippen – die Person bekommt einen Link per Mail.",
        "Die Rolle später in der Liste wählen und „Ändern“ tippen; „Zurückziehen“ macht eine offene Einladung ungültig, „Entfernen“ nimmt jemanden aus dem Team.",
      ],
      tips: [
        "Ein Einladungslink gilt 7 Tage; eine neue Einladung an dieselbe Adresse ersetzt die alte.",
        "Nutzer je Tarif: Start 1, Shop 2, Team 5 – offene Einladungen zählen mit.",
        "Entfernen sperrt den Zugang sofort, auch über Claude. Der letzte Inhaber lässt sich nicht entfernen; das Team verwaltet nur der Inhaber.",
      ],
      href: "/einstellungen/team",
      keywords: "rechte rollen benutzer mitarbeiter einladen",
    },
    {
      title: "Tarif",
      text: "Tarif wählen, wechseln oder kündigen; bezahlt wird über PayPal.",
      steps: [
        "Unter Einstellungen → „Abo-Tarif“ bei „Abrechnung“ „Monatlich“ oder „Jährlich“ wählen.",
        "Bei „Tarif“ Start, Shop oder Team wählen.",
        "„Mit PayPal abonnieren“ tippen und das Abo bei PayPal bestätigen.",
        "Zum Wechseln einen anderen Tarif wählen und „Wechsel bei PayPal bestätigen“ tippen; zum Beenden „Kündigen“.",
      ],
      tips: [
        "Ein größerer Tarif gilt sofort, der Rest des bisherigen Beitrags wird anteilig erstattet; ein kleinerer gilt ab dem Ende des bezahlten Zeitraums. Preise sind netto, PayPal zieht sie mit 19 % USt ein.",
        "Start: bis 20 Bestellungen im Monat (darüber laufen sie weiter), 50 Artikel, 1 Nutzer. REST-API, Webhooks, Claude und mehr Gestaltung ab Shop.",
        "Scheitert eine Abbuchung, wird der Shop nach 30 Tagen ohne Zahlung geschlossen – die Daten bleiben. Den Tarif verwaltet nur der Inhaber.",
        "Zu jeder Zahlung kommt eine Rechnung der Studio Luy UG per Mail, als PDF mit E-Rechnung (ZUGFeRD); alle stehen unter „Rechnungen“ bei „PDF öffnen“. Eine Erstattung beim Wechsel ergibt eine Gutschrift.",
        "Tarife gibt es vorerst nur für Firmen mit Sitz in Deutschland. Vorher unter Einstellungen → „Firma“ die Anschrift eintragen – sie steht auf der Rechnung.",
      ],
      href: "/einstellungen/tarif",
      keywords:
        "abo preis rechnung rechnungen gutschrift e-rechnung zugferd beleg kündigen upgrade paypal",
    },
  ],
};

const WAWI: HelpSection = {
  id: "wawi",
  title: "Warenwirtschaft",
  intro: "Artikel, Bestand, Bestellungen, Kunden und Abos an einem Ort.",
  topics: [
    {
      title: "Artikel",
      text: "Artikel mit Varianten, SKU, EAN, Preisen, Bildern und Steuersatz anlegen. Digitale Artikel mit Dateien zum Herunterladen.",
      steps: [
        "Unter „Artikel“ auf „Neuer Artikel“ tippen.",
        "„Titel“, „Beschreibung“ und „Kategorie“ ausfüllen; „Aktiv“ bestimmt, ob der Artikel im Shop erscheint.",
        "Bei Bedarf „Adresse im Shop“ selbst wählen, z. B. messer-gardena-sileno – leer entsteht sie aus dem Titel (höchstens 80 Zeichen).",
        "Für Varianten unter „Optionen“ „Option hinzufügen“ tippen, z. B. Name „Größe“ und Werte „S, M, L“.",
        "Je Variante „SKU“, „EAN (optional)“, „Preis brutto €“ und „USt.“ eintragen – „SKU-Basis“ mit „Leere füllen“ und „Preis für alle“ mit „Übernehmen“ füllen alle auf einmal.",
        "Für Ware nach Gewicht, Volumen oder Länge (Lebensmittel, Kosmetik, Meterware) je Variante „Inhalt“ eintragen, z. B. 250 g, 0,75 l oder 2 m – der Shop zeigt dann den Grundpreis je kg, l oder m an Artikel, Kachel und Warenkorb.",
        "„Speichern“ tippen und danach mit „Bilder hinzufügen“ Fotos hochladen.",
        "Für ein Video in der Galerie einen YouTube- oder Vimeo-Link einfügen und „Video verlinken“ tippen – oder mit „Video hochladen“ ein eigenes MP4/WebM wählen. Mit den Pfeilen oder durch Ziehen an die richtige Stelle schieben und unter „Beschreibung“ kurz sagen, was zu sehen ist.",
        "Weiter unten auf der Artikelseite unter „Häufige Fragen (GEO)“ mit „Frage hinzufügen“ Fragen und Antworten eintragen und „Fragen speichern“ tippen – sie stehen dann im Shop unter dem Artikel.",
        "Für Downloads oder Mitgliedschaften unter „Lieferung und Zugang“ „Ohne Versand“ wählen – dann erscheint „Downloads“ mit „Datei hochladen“.",
        "Für ein Set (z. B. Geschenkset aus drei Artikeln) einen Artikel anlegen, unter „Set (Stückliste)“ „Dieser Artikel ist ein Set“ anhaken, die Inhalte mit Menge wählen und „Set speichern“ tippen.",
        "Ein Set mit Varianten (z. B. Größe S, M, L) bekommt je Variante eine eigene Inhaltsliste; „Inhalt von … übernehmen“ kopiert die Liste einer anderen Variante. Eine Variante ohne Inhalt ist im Shop nicht bestellbar.",
        "Vorproduzierte Sets (z. B. gepackte Geschenkkörbe): beim Set „Vorproduziert (eigener Bestand)“ wählen – der Inhalt ist dann das Rezept. Im Lagerjournal der Variante unter „Fertigung“ die Menge eingeben und „Fertigen“ tippen; unter „Letzte Fertigungen“ lässt sich mit „Zerlegen“ zurückbuchen.",
      ],
      tips: [
        "Ein Set hat seinen eigenen Preis, aber keinen eigenen Bestand: Es ist so oft lieferbar, wie alle Inhalte reichen, und beim Verkauf gehen die Inhalte vom Lager (beim Storno zurück). Ein Artikel, der in einem Set steckt, lässt sich erst löschen, wenn er dort herausgenommen ist.",
        "Vorproduziert hat eigenen Bestand: Im Shop zählt nur Gefertigtes, verkauft wird die Fertigware. „Fertigen“ nimmt die Inhalte mit dem frühesten MHD zuerst (keine abgelaufenen, gesperrten oder im Angebot), bei Chargenpflicht bekommt die Fertigware eine Charge mit vorbefülltem MHD. Zurück zum normalen Set geht nur mit Bestand 0.",
        "Änderst du die „Adresse im Shop“, leitet die alte automatisch auf die neue weiter. Ein neuer Titel allein ändert die Adresse nicht.",
        "Unter „Direktlink zur Kasse“ auf der Artikelseite entsteht ein Link, der den Artikel – auch im Abo – in den Korb legt und die Kasse öffnet. Gut für Mails, Social Media und QR-Codes.",
        "Höchstens 3 Optionen und 100 Varianten je Artikel, 20 Bilder (JPG, PNG, WebP oder AVIF bis 10 MB) und Dateien bis 200 MB. Das erste Bild ist das Titelbild.",
        "Jede SKU gibt es nur einmal. Im Tarif Start sind bis 50 Artikel möglich.",
        "„Artikel löschen“ entfernt ihn mit allen Varianten endgültig; mit Bestellungen bleibt nur „Deaktivieren“.",
        "Viele auf einmal: in der Liste Häkchen setzen (oder „Alle auf dieser Seite“) und „Aktivieren“ bzw. „Deaktivieren“ tippen. „Alle Treffer aktivieren“ gilt für alle Artikel der aktuellen Suche und Filter – auch für die, die nicht angezeigt werden.",
        "Suche im Shop: Kunden finden aktive Artikel nach Titel, Kategorie, Marke, Herstellernummer, Gerätemodell, Artikelnummer (SKU) und EAN. Beim Tippen erscheinen Vorschläge, kleine Tippfehler gleicht die Suche aus.",
        "Herstellernummern: Bei Ersatzteilen trägst du auf der Artikelseite die OE- und Vergleichsnummern ein, je Zeile eine. Leerzeichen, Punkte und Bindestriche sind bei der Suche egal. Unter „Passt zu Modellen“ stehen Geräte und Typnummern. Das große Suchfeld für die Startseite ist der Abschnitt „Suche“ unter Shop gestalten.",
        "Kamera-Suche: Im Abschnitt „Suche“ den Schalter „Kamera-Knopf zeigen“ einschalten. Dann steht neben „Suchen“ ein Kamera-Knopf – im Abschnitt und auf der Suchseite. Kunden halten das Handy auf das Typenschild, tippen „Foto“ und wählen die erkannte Nummer; Nummern mit Treffern stehen vorn. Das Foto bleibt auf dem Handy des Kunden: Es wird weder hochgeladen noch gespeichert, zum Shop geht nur die angetippte Nummer.",
        "Häufige Fragen eines Artikels sind dieselben wie im Bereich „SEO“. Für viele Artikel auf einmal gehen sie über die REST-API (Feld faq) oder mit Claude.",
        "Bilder: Der Shop zeigt das Titelbild auf der Produktseite ganz, ohne es zu beschneiden. Über die REST-API lässt sich ein Bild ersetzen, Platz und Alt-Text bleiben dabei.",
        "Videos: bis zu 5 je Artikel, eigene Dateien bis 50 MB (MP4 oder WebM). Das Titelbild bleibt immer ein Bild – rückt ein Video nach vorn, steht das erste Bild davor. YouTube und Vimeo laden erst, wenn der Kunde auf „Video abspielen“ tippt; bis dahin zeigt der Shop das Vorschaubild vom eigenen Server, ohne Cookies. Feeds und Marktplätze bekommen weiter nur die Bilder.",
        "Marke: Auf der Artikelseite kannst du die Marke des Herstellers eintragen. Sie steht in den Produktdaten für Google und im Produktfeed für ChatGPT Ads. Ohne Eintrag lässt der Shop die Marke weg.",
        "Merkliste: Kunden merken Artikel im Shop mit dem Herz. Die Spalte „Gemerkt“ zeigt, wie oft – mit „Am häufigsten gemerkt“ sortiert siehst du, was gefragt ist (z. B. vor dem Nachbestellen eines ausverkauften Artikels). Namen siehst du nicht.",
        "Staffelpreise: Auf der Artikelseite unter „Staffelpreise“ Stufen wie „ab 10 Stück 5 %“ anlegen oder mit „Fester Preis je Variante“ einen Preis in Euro wie „ab 10 Stück 8,50 €“ – für alle Kunden oder für eine Kundengruppe (die dann nur ihre eigenen Stufen bekommt). Alle Varianten des Artikels zählen zusammen, nur Einmalkäufe. Der Shop zeigt auf der Kachel „Staffelpreise ab 10 Stück“, auf der Produktseite die Stufen und im Warenkorb, wie viel bis zur nächsten fehlt. Es gilt immer der beste Preis, Rabatte addieren sich nicht.",
      ],
      href: "/artikel",
      keywords:
        "produkt adresse url slug seo marke hersteller herstellernummer teilenummer oe vergleichsnummer modell suchwörter variante sku ean preis bild bild ersetzen faq häufige fragen digital download option aktivieren deaktivieren alle mehrere sammel set stückliste bundle geschenkset video youtube vimeo mp4 galerie merkliste wunschliste gemerkt herz staffelpreis staffel mengenrabatt mengenpreis grundpreis inhalt füllmenge preis je kg pangv",
    },
    {
      title: "Kategorien",
      // Korrigiert: Eine Reihenfolge lässt sich im Admin nicht einstellen
      text: "Artikel in Kategorien ordnen. „Nur für Mitglieder“ sperrt eine Kategorie für Kunden ohne Mitgliedschaft.",
      steps: [
        "Unter „Artikel“ auf „Kategorien“ tippen.",
        "Bei „Neue Kategorie“ einen Namen eintragen und „Anlegen“ tippen.",
        "Im Artikel unter „Kategorie“ die Kategorie wählen und speichern.",
        "Namen ändern und „Umbenennen“ tippen; „Nur für Mitglieder“ schaltet die Sperre ein und aus.",
      ],
      tips: [
        "„Löschen“ entfernt nur die Kategorie – die Artikel bleiben und stehen danach ohne Kategorie da.",
        "„Nur für Mitglieder“ sperrt die Kategorie und alle Artikel darin für Kunden ohne laufende Mitgliedschaft (Abo mit einem Mitglieds-Plan).",
        "Im Menü des Shops erscheinen nur Kategorien mit sichtbaren Artikeln.",
      ],
      href: "/artikel/kategorien",
      keywords: "kategorie gruppe mitglieder",
    },
    {
      title: "Beschreibungstext für Kategorien",
      text: "Jede Kategorie bekommt auf Wunsch eine kurze Einleitung unter der Überschrift und einen ausführlichen Text unter den Artikeln. Das hilft Kunden bei der Auswahl und Google beim Verstehen der Seite.",
      steps: [
        "Unter „Artikel“ → „Kategorien“ bei der Kategorie „Text schreiben“ tippen.",
        "„Einleitung (oben)“: ein bis zwei Sätze, höchstens 300 Zeichen.",
        "„Text (unter den Artikeln)“: der ausführliche Text. Leerzeile = neuer Absatz, # Zwischenüberschrift, - Punkt, **fett**, [Linktext](/produkt/…).",
        "„Speichern“ tippen – der Text steht sofort im Shop. „Im Shop ansehen“ zeigt die Kategorieseite.",
      ],
      tips: [
        "Einleitung und Text stehen nur auf Seite 1 der Kategorie. Beim Blättern siehst du nur die Artikel, damit derselbe Text nicht mehrfach bei Google steht.",
        "Ohne eigene Meta-Beschreibung im SEO-Bereich nimmt Google die Einleitung (bzw. den Anfang des Textes).",
        "Der Text zählt für die SEO-Prüfung „Hauptkeyword im Text“. Gute Zwischenüberschriften sind echte Kundenfragen, z. B. „Welcher Tee hilft beim Einschlafen?“.",
        "SEO-Titel, Meta-Beschreibung, Hauptkeyword und häufige Fragen der Kategorie pflegst du im SEO-Bereich – der Link steht oben auf der Kategorie-Seite.",
        "Über die REST-API (/api/v1/categories) und die Claude-Verbindung lässt sich der Text ebenfalls setzen.",
      ],
      href: "/artikel/kategorien",
      keywords:
        "kategorie beschreibung kategorietext einleitung text seo kategorieseite überschrift zwischenüberschrift h2 google",
    },
    {
      title: "Artikel importieren",
      text: "Artikel aus einer CSV- oder Excel-Datei übernehmen – Spalten zuordnen, im Probelauf prüfen, importieren.",
      steps: [
        "Unter „Artikel“ auf „Import“ tippen.",
        "„CSV- oder Excel-Datei wählen“ tippen und die Datei hochladen.",
        "Bei „1. Spalten zuordnen“ die Vorschläge prüfen; „SKU / Artikelnummer“ ist Pflicht, nicht benötigte Felder bleiben auf „—“.",
        "„Probelauf“ tippen – er zeigt neue und aktualisierte Artikel, Varianten und Fehler, ohne etwas zu speichern.",
        "„3. Import starten“ tippen.",
      ],
      tips: [
        "Gleiche SKU aktualisiert die Variante statt sie doppelt anzulegen; Zeilen mit gleichem Titel oder gleicher „Gruppe“ werden ein Artikel mit Varianten.",
        "„Adresse im Shop“: der Teil hinter /produkt/. Bei vorhandenen Artikeln ändert die Spalte die Adresse, die alte leitet weiter; leere Zellen lassen sie stehen.",
        "Fehlende Kategorien werden angelegt, Bestand wird als Korrektur ins Lagerjournal gebucht.",
        "Staffelpreise: In der Spalte „Staffelpreise“ stehen die Stufen für alle Kunden, z. B. „10: 8,50; 50: 7,90“ (Preis je Stück für diese Variante) oder „10: 5 %“ (gilt für den ganzen Artikel). Gefüllte Zellen ersetzen die bisherigen Stufen, leere lassen sie stehen, „keine“ entfernt sie. Stufen für Kundengruppen ändert der Import nicht.",
        "Lieferanten-Spalten: „Lieferant“, „Lieferanten-Art.-Nr.“, „EK netto“, „Mindestbestellmenge“ und „Hauptlieferant“ ordnen den Artikel einem Lieferanten zu. Fehlende Lieferanten legt der Import an (der Probelauf nennt sie), vorhandene Einkaufsdaten werden überschrieben, leere Zellen lassen den alten Wert stehen. Dafür braucht es das Recht für den Einkauf.",
        "Chargen: Mit den Spalten „Charge“ und „MHD“ darf dieselbe SKU je Charge eine Zeile haben; „Bestand“ gilt dann für diese Charge im Standard-Lager. Chargen, die nicht in der Datei stehen, bleiben unverändert, und der Artikel bekommt die Chargenpflicht.",
        "Die Datei darf höchstens 10 MB groß sein. Für ganze Shops ist der Umzug bequemer.",
      ],
      href: "/artikel/import",
      keywords:
        "csv excel tabelle import lieferant einkaufspreis ek lieferanten importieren charge chargen mhd staffelpreis staffel mengenrabatt",
    },
    {
      title: "Lager",
      text: "Bestand je Variante, Mindestbestand und jede Buchung nachvollziehbar.",
      steps: [
        "Unter „Lager“ nach „Titel, SKU, EAN oder Lagerplatz“ suchen; „Nur niedriger Bestand“ zeigt nur knappe Varianten.",
        "Bei der Variante „Buchen“ tippen.",
        "Einen „Grund“ wählen – „Wareneingang“, „Korrektur“ (+ oder −) oder „Schwund“ – und Menge sowie optional eine Notiz eintragen.",
        "Mit „… buchen“ bestätigen, z. B. „Wareneingang buchen“.",
        "Auf die Variante tippen: Das Lagerjournal zeigt jede Buchung, dort trägst du auch den „Mindestbestand“ ein.",
      ],
      tips: [
        "Verkäufe und Stornos bucht wawisys selbst. Der Bestand kann nicht unter 0 fallen.",
        "Leerer Mindestbestand = keine Warnung. Varianten am oder unter dem Mindestbestand stehen auf dem Dashboard.",
        "Buchen darf, wer das Recht „Bestand buchen“ hat, z. B. die Rolle Lager.",
        "Mehrere Lager legst du unter Einstellungen → „Lager“ an. Dann wählst du beim Buchen das Lager, mit „Umbuchung“ bringst du Ware von einem Lager ins andere, und die Liste lässt sich nach Lager filtern.",
        "Im Shop zählt nur der Bestand der Lager mit „Für den Shop“. Verkäufe nehmen zuerst die Charge mit dem frühesten MHD, egal in welchem Shop-Lager; Ware ohne Charge zuerst aus dem Standard-Lager, dann aus den anderen. Ein Storno oder eine Rücksendung geht dorthin zurück, woher die Ware kam.",
        "Die Bestandsspalte beim Artikel-Import gilt für das Standard-Lager.",
        "Lagerplätze: Im Lagerjournal der Variante unter „Lagerplatz“ den Platz je Lager eintragen, z. B. A-03-2 – oder beim Import in der Spalte „Lagerplatz“. Packliste und Wareneingang sortieren danach, die Suche findet ihn.",
        "Chargen und MHD: Im Lagerjournal „Chargenpflicht“ anhaken – dann fragt jeder Wareneingang nach Charge und MHD, auch beim Einkauf. Verkäufe nehmen immer die früheste MHD zuerst; Packliste und Lieferschein nennen die Charge.",
        "Chargen beim Umzug: Im Artikel-Import die Spalten „Charge“ und „MHD“ zuordnen – je Charge eine Zeile mit ihrem Bestand.",
        "Ab dem Tag nach dem MHD verkauft der Shop eine Charge nicht mehr. Unter Lager → „MHD“ steht, was abgelaufen ist oder in 30 Tagen abläuft; dort buchst du abgelaufene Ware aus.",
        "Rückruf: Auf eine Charge tippen – die Rückverfolgung zeigt jede Bestellung mit Kunde und Menge aus dieser Charge, auch aus Sets und Abo-Lieferungen.",
        "Rückruf senden: Auf der Seite der Charge ist die Mail an die Käufer vorbefüllt – prüfen, anpassen, senden. Jede Adresse bekommt sie einmal, du eine Kopie; die Charge ist danach gesperrt und wird nicht mehr verkauft. eBay- und Amazon-Bestellungen stehen nur in der Liste, die schreibst du über den Marktplatz an.",
        "Mail „Wieder da“: Unter Einstellungen → „Lager“ einschalten. Dann können Kunden an ausverkauften Artikeln ihre Adresse hinterlassen, bestätigen sie per Link und bekommen genau eine Mail, sobald wieder Ware da ist. Wie viele warten, steht in der Artikelliste, am Artikel und im Bestellvorschlag. Die Adressen zeigt wawisys nicht an und löscht sie nach der Mail. Den Baustein für deine Datenschutzerklärung findest du neben dem Schalter.",
        "Datum im Shop: Im Lagerjournal „Datum im Shop zeigen“ anhaken – der Artikel zeigt dann das Datum der Charge, die als Nächstes verkauft wird.",
        "Art des Datums: Im Lagerjournal „Mindesthaltbarkeitsdatum (MHD)“ oder „Verbrauchsdatum“ wählen, wie auf der Packung. Der Shop schreibt dann „Mindestens haltbar bis“ oder „Zu verbrauchen bis“, die Packliste „MHD“ oder „verbr. bis“.",
      ],
      href: "/lager",
      keywords:
        "bestand inventur mindestbestand buchung wareneingang schwund lager lagerort lagerplatz regal stellplatz umbuchen umbuchung standardlager charge chargen mhd mindesthaltbarkeit haltbarkeit rückruf rückverfolgung rückrufmail sperren gesperrt mindestens haltbar lebensmittel fefo verbrauchsdatum zu verbrauchen bis wieder da ausverkauft benachrichtigung warteliste verfügbar",
    },
    {
      title: "Scanner: Wareneingang, Inventur und Packen",
      text: "Barcodes mit der Handy-Kamera oder einem Handscanner lesen – für Ware ohne Bestellung, zum Zählen im Lager, für Lieferungen zu einer Bestellung und beim Packen.",
      steps: [
        "Wareneingang ohne Bestellung: unter „Lager“ oben „Wareneingang scannen“ tippen. Jeder Scan zählt den Artikel eins hoch; mit „… Stück einbuchen“ buchst du alles als „Wareneingang“.",
        "Inventur: unter „Lager“ oben „Inventur“ tippen und jeden Artikel einmal scannen. Die gezählte Menge trägst du ein (oder scannst jedes Stück); „Gezählte Mengen übernehmen“ bucht nur die Differenz als „Korrektur“.",
        "Lieferung zu einer Bestellung: die Bestellung unter „Einkauf“ öffnen, bei „Wareneingang“ „Mit Scanner zählen“ tippen und die gelieferte Ware scannen. Gebucht wird wie immer mit „Wareneingang buchen“.",
        "Packen: in der bezahlten Bestellung „Packen mit Scanner“ tippen und jeden Artikel fürs Paket scannen. Falsche Artikel und zu viele Stück meldet wawisys sofort; „Alles im Paket“ heißt: fertig zum Versand.",
        "Kamera: „Kamera“ tippen und den Zugriff erlauben. Ein Handscanner (USB oder Bluetooth) braucht keine Einrichtung – er tippt den Code ins Feld „Code scannen“ und drückt Enter.",
      ],
      tips: [
        "Erkannt werden EAN/GTIN und die SKU, auch als QR-Code oder Code 128. Eine EAN ohne führende Nullen (UPC) findet wawisys ebenfalls.",
        "Hat ein Artikel keinen Barcode, tippst du die SKU ins Feld oder zählst mit „+“ von Hand.",
        "Bei Artikeln mit Chargenpflicht fragt der Wareneingang nach Charge und MHD.",
        "Die Inventur ändert nur die gescannten Artikel. Bei mehreren Lagern wählst du das Lager vor dem ersten Scan.",
        "Die Kamera braucht eine sichere Verbindung (https) – auf app.wawisys.com ist das so.",
        "Scannen im Lager darf, wer „Bestand buchen“ darf; Packen mit Scanner, wer Bestellungen versenden darf.",
      ],
      href: "/lager/eingang",
      keywords:
        "scanner barcode barcodescanner handscanner kamera ean gtin qr code 128 einscannen scannen inventur zählen bestand zählen wareneingang packen kontrolle falscher artikel",
    },
    {
      title: "Einkauf",
      text: "Lieferanten mit Artikelnummer und Einkaufspreis, Bestellvorschlag aus Abverkauf, Abos und Mindestbestand, Bestellungen beim Lieferanten als PDF und per Mail, Wareneingang gegen die Bestellung und der Lagerwert zum Stichtag.",
      steps: [
        "Unter „Einkauf“ → „Lieferanten“ → „Neuer Lieferant“ Name, E-Mail für Bestellungen, Kundennummer, Lieferzeit und – für das Bestell-PDF – die Anschrift eintragen. Viele auf einmal: „Importieren“ tippen und eine CSV- oder Excel-Datei mit je einem Lieferanten pro Zeile wählen.",
        "Beim Lieferanten unter „Artikel zuordnen“ einen Artikel wählen, Artikelnummer beim Lieferanten, „EK netto“ und Mindestmenge eintragen – oder im Lager beim Artikel unter „Einkauf“ → „Lieferant zuordnen“. Viele Artikel auf einmal: beim Artikel-Import die Spalten „Lieferant“ und „EK netto“ zuordnen.",
        "Optional im Lager beim Artikel den „Mindestbestand“ (Puffer) und „Auffüllen bis“ setzen – Artikel mit Verkäufen oder Abos schlägt wawisys auch ohne vor.",
        "Unter „Einkauf“ → „Bestellvorschlag“ die Mengen prüfen und je Lieferant „Bestellung anlegen“ tippen – es entsteht ein Entwurf.",
        "Im Entwurf Positionen ändern oder ergänzen, mit „PDF öffnen“ prüfen und „An Lieferanten senden“ tippen: wawisys schickt die Bestellung mit PDF, die Bestellung steht danach auf „Bestellt“.",
        "Kommt die Ware, bei der Bestellung unter „Wareneingang“ die gelieferten Mengen eintragen und „Wareneingang buchen“ tippen.",
      ],
      tips: [
        "Vorgeschlagen wird, was bis zum Eintreffen neuer Ware nicht mehr reicht: Abverkauf der letzten 90 Tage (ohne Abos) und kommende Abo-Lieferungen während der Lieferzeit des Lieferanten, plus Mindestbestand als Puffer. Die Menge reicht danach noch die eingestellte Reichweite (2, 4, 8 oder 12 Wochen, oben im Bestellvorschlag) – mindestens bis „Auffüllen bis“. Schon Bestelltes (auch Entwürfe) wird abgezogen, die Mindestmenge des Lieferanten aufgerundet.",
        "„Saison aus dem Vorjahr berücksichtigen“ (oben im Bestellvorschlag, von Anfang an an): Lief ein Artikel vor einem Jahr im kommenden Zeitraum (Lieferzeit + Reichweite) besser oder schlechter als in den 90 Tagen davor, zählt der heutige Abverkauf entsprechend mehr oder weniger – die Zeile zeigt z. B. „Saison ×1,8“. Erst ab einem vollen Vorjahr und 10 Verkäufen im Vergleichszeitraum, begrenzt auf das 0,5- bis 3-Fache. Artikel ganz ohne Verkäufe in den letzten 90 Tagen deckt weiter nur der Mindestbestand ab.",
        "MHD-Ware: Bei Artikeln mit Chargenpflicht schlägt wawisys höchstens vor, was zwischen Eintreffen und MHD verkauft wird (Abverkauf × Haltbarkeit + Abos, minus Rest beim Eintreffen). Die Haltbarkeit steht beim Lieferanten am Artikel („Haltbarkeit bei Lieferung (Tage)“), leer = Mittel der letzten fünf Wareneingänge. Liegt die Mindestmenge darüber, bleibt sie und die Zeile ist markiert. Verkäufe im MHD-Angebot zählen nicht zum Abverkauf, die Charge im Angebot nicht zum Bestand. Unter 28 Tagen Verkaufsdaten zählen nur Mindestbestand und Abos („Wenig Verkaufsdaten“). „Rechnung“ in jeder Zeile zeigt alle Schritte mit Zahlen.",
        "Ohne Verkäufe und Abos schlägt wawisys einen Artikel nur mit Mindestbestand vor – bis „Auffüllen bis“, sonst bis zum doppelten Mindestbestand. Ohne Lieferzeit beim Lieferanten rechnet der Vorschlag, als käme die Ware sofort.",
        "Mit mehreren Lieferanten für einen Artikel bestimmt „Hauptlieferant“, bei wem er im Vorschlag landet.",
        "Teillieferungen gehen: Die Bestellung steht dann auf „Teilweise geliefert“. Kommt der Rest nicht mehr, „Rest nicht mehr erwarten“ tippen. Mehr als bestellt einzubuchen geht auch.",
        "Der Wareneingang erscheint im Lagerjournal als „Wareneingang EK-…“. Bei mehreren Lagern wählst du das Ziel-Lager.",
        "Die Bestell-Mail geht von wawisys im Namen deiner Firma; Antworten des Lieferanten landen in deinem Postfach (Firmenadresse unter Einstellungen → Firma), das auch eine Kopie bekommt. Lieber aus dem eigenen Postfach? „Aus eigenem Postfach bestellen“ öffnet eine fertige Mail, danach „Als bestellt markieren“.",
        "„Einkaufspreise im PDF zeigen“ ist je Bestellung an; ohne Häkchen stehen nur Artikel und Mengen drin. Positionen ohne Preis bleiben leer – es gilt die Preisliste des Lieferanten.",
        "„Lagerwert“ zeigt den Bestand an einem Stichtag je Artikel und Lager × Einkaufspreis netto – als CSV und PDF für die Inventur. Zurückgerechnet wird aus dem Lagerjournal, bewertet mit dem EK, der an diesem Tag galt (Preisänderungen hält wawisys seit 26.12.2026 fest). Für Tage davor gilt der letzte Wareneingang davor, sonst der früheste bekannte Preis – markiert als „geschätzt“.",
        "Beim Lieferanten-Import ist nur der Name Pflicht. Gibt es den Lieferanten schon (Groß/klein egal), ersetzen gefüllte Zellen seine Angaben, leere lassen sie stehen. Zeilen mit Fehlern nennt der Probelauf mit Grund; sie werden ausgelassen, der Rest kommt rein.",
        "Sets und vorproduzierte Sets werden nicht eingekauft – nur ihre Inhalte. Was die Fertigung verbraucht, zählt im Bestellvorschlag wie ein Verkauf.",
        "Ansehen dürfen die Rollen Lager und Buchhaltung; Wareneingang buchen darf, wer Bestand buchen darf. Lieferanten und Bestellungen anlegen dürfen Inhaber und Verwaltung.",
      ],
      href: "/einkauf",
      keywords:
        "einkauf lieferant lieferanten lieferantenliste lieferanten importieren stammdaten csv excel bestellvorschlag nachbestellen bestellung ek einkaufspreis wareneingang zielbestand mindestmenge disposition abverkauf reichweite saison saisonal vorjahr weihnachten meldebestand prognose mhd haltbarkeit charge rechnung pdf lagerwert inventur stichtag bewertung",
    },
    {
      title: "Auswertung: Umsatz und Marge",
      text: "Umsatz netto, Wareneinsatz, Rohertrag und Marge für 7, 30 oder 90 Tage oder einen frei gewählten Zeitraum – mit den Artikeln mit dem höchsten und niedrigsten Rohertrag.",
      steps: [
        "Unter „Bestellungen“ auf „Auswertung“ tippen – oder auf dem Dashboard auf die Kachel „Rohertrag 30 Tage“.",
        "Oben 7, 30 oder 90 Tage wählen oder „Von“ und „Bis“ eintragen und „Anzeigen“ tippen.",
        "Unter „Verkauft ohne Einkaufspreis“ stehen Artikel, denen der EK fehlt – beim Lieferanten eintragen, dann zählen künftige Verkäufe mit.",
      ],
      tips: [
        "Gezählt werden bezahlte und versendete Bestellungen nach Zahlungstag, netto ohne Versandkosten. Rabatte und Rücksendungen sind abgezogen; kommt Ware zurück ins Lager, sinkt auch der Wareneinsatz.",
        "Den Einkaufspreis merkt sich jede Bestellposition beim Kauf: vom Hauptlieferanten, sonst vom letzten Wareneingang. Spätere Preisänderungen verändern alte Zahlen nicht. Sets und Abo-Boxen kosten die Summe ihrer Inhalte.",
        "Bestellungen von vor dem Update haben einmalig den EK vom Tag des Updates bekommen – sie sind als „EK geschätzt“ gekennzeichnet.",
        "Die Marge rechnet nur über Artikel mit Einkaufspreis. Sehen dürfen die Seite Inhaber, Verwaltung und Buchhaltung – Versand und Kundenservice sehen keine Einkaufspreise.",
      ],
      href: "/bestellungen/auswertung",
      keywords:
        "auswertung marge rohertrag wareneinsatz deckungsbeitrag gewinn umsatz netto einkaufspreis ek statistik bericht",
    },
    {
      title: "Bestellungen",
      text: "Bestellungen nach Status abwickeln: Zahlung bestätigen, versenden, Rechnung als PDF, stornieren und erstatten.",
      steps: [
        "Unter „Bestellungen“ oben nach Status filtern, z. B. „Zu versenden“, und die Bestellung öffnen.",
        "Bei Vorkasse „Zahlung eingegangen“ tippen, sobald das Geld da ist. Kommt nichts, „Zahlungserinnerung senden“ tippen – oder die Erinnerungen unter Einstellungen → Zahlung automatisch laufen lassen.",
        "Unter „Abwickeln“ den „Versanddienst“ wählen, optional die „Sendungsnummer“ eintragen und „Als versendet markieren“ tippen – der Kunde bekommt eine Mail.",
        "Die Rechnung entsteht beim Versand und steht dann als PDF in der Bestellung; fehlt sie, „Rechnung erstellen“ tippen.",
        "Die Rechnungs-PDF ist eine E-Rechnung (ZUGFeRD, Profil EN 16931) – Buchhaltungsprogramme lesen sie automatisch. Für Behörden „XRechnung (XML)“ laden; dafür brauchen Telefon und E-Mail im Firmenprofil.",
        "Alte Aufträge und Rechnungen aus weclapp oder plentyONE stehen unter „Archiv“ oben in den Bestellungen und beim Kunden unter „Frühere Bestellungen“ – nur zum Nachschlagen, mit Original-PDF. Sie zählen nicht im Umsatz und nicht im DATEV-Export.",
        "Vor dem Versand storniert „Bestellung stornieren“: Der Bestand wird zurückgebucht, bei Mollie erstattet Mollie den Betrag, sonst überweist du ihn selbst zurück.",
      ],
      tips: [
        "Versendete Bestellungen lassen sich nicht mehr stornieren. Kommt Ware zurück, erfasst du sie in der Bestellung unter „Rücksendungen“: Menge je Position, „Zurück ins Lager“ oder nicht verkaufbar, Grund und auf Wunsch den Versand. Das darf, wer versenden darf.",
        "Erstatten dürfen Inhaber und Verwaltung – gleich beim Erfassen oder später mit „Jetzt erstatten“. Mollie, PayPal und Stripe erstatten den Betrag selbst, bei Vorkasse überweist du ihn zurück, bei offenem Kauf auf Rechnung mindert er den offenen Posten. Dazu entsteht eine Gutschrift (GS-…) als PDF mit E-Rechnung, und der Kunde bekommt sie per Mail.",
        "Erstattet wird je Position der bezahlte Preis nach Rabatt, anteilig zur Menge. Mehr als bezahlt geht nicht, und jede Position kommt höchstens so oft zurück, wie sie verkauft wurde.",
        "Geht ein Widerruf über „Vertrag widerrufen“ ein, steht er oben in der Bestellung.",
        "Mit Sendcloud (Einstellungen → Versand) erstellst du das Versandetikett direkt in der Bestellung unter „Versandetikett“: Versandart und Gewicht sind vorausgefüllt, „Etikett erstellen“ übernimmt die Sendungsnummer und markiert – mit Häkchen – gleich als versendet. „Etikett drucken (PDF)“ öffnet es zum Drucken; „Etikett stornieren“ geht, solange der Versanddienst es zulässt.",
        "Testbestellungen bekommen ein kostenloses Test-Etikett (DHL-Sandbox bzw. Sendcloud). Für Länder außerhalb der EU (Schweiz, Liechtenstein) erstellst du das Etikett mit Zolldaten direkt beim Versanddienst.",
        "Mit DHL direkt wählst du in der Bestellung „DHL direkt – DHL Paket“ (bzw. Kleinpaket, Paket International). Stornieren geht bis zum Tagesabschluss bei DHL. Den Zustellstatus fragt wawisys bei DHL selbst ab, alle paar Stunden – „Zugestellt“ steht dann mit Datum in der Bestellung.",
        "Lieferschein: In der Bestellung „Lieferschein (PDF)“ tippen – ohne Preise, Sets und Boxen mit ihrem Inhalt, bei Geschenken mit dem Gruß. Er liegt dem Paket bei.",
        "Teillieferung: Ist nicht alles da, in der Bestellung „Teilweise versenden“ öffnen – je Position die Menge für dieses Paket, Versanddienst und Sendungsnummer. Der Kunde bekommt eine Mail mit dem, was noch folgt; die Bestellung steht unter „Teilweise versendet“ und bleibt bezahlt. Mit dem Rest ist sie versendet, die Rechnung geht dann mit der Versandmail raus. Stornieren geht nach der ersten Teillieferung nicht mehr. Bei eBay und Amazon meldet der Abgleich jede Teillieferung mit ihren Artikeln und der Sendungsnummer.",
        "Etikett je Teillieferung: In „Teilweise versenden“ „Etikett für diese Sendung erstellen“ anhaken und die Versandart wählen. Das Gewicht kommt aus den eingetragenen Mengen (oder du trägst es selbst ein), die Sendungsnummer vom Etikett. Danach kannst du für die nächste Sendung wieder ein Etikett erstellen.",
        "Über Claude: „Schick von Bestellung 1042 zwei Stück KAFFEE-500 mit DHL 0034…“ – Claude zeigt dir vorher, was rausgeht, und legt die Teillieferung an.",
        "Lieferschein je Sendung: Unter „Sendungen“ hat jede Teillieferung ihren Lieferschein mit „Folgt noch …“. In Einstellungen → Versand hängst du den Lieferschein an die Versandmail oder lässt ihn nach dem Versenden zum Drucken aufgehen.",
        "Packen: In „Bestellungen“ oben „Packen“ tippen – bezahlte Bestellungen mit Versand anhaken (höchstens 50). „Packliste drucken“ zählt alles zusammen, was aus dem Lager kommt, mit Kästchen zum Abhaken; „Lieferscheine drucken“ gibt alle Lieferscheine in einem PDF.",
        "Viele auf einmal: In „Bestellungen“ oben „Etiketten erstellen“ tippen – bezahlte Bestellungen ohne Etikett anhaken (höchstens 20), „Etiketten erstellen“ und dann „Alle drucken (PDF)“.",
        "Zugestellt: Trägst du in Sendcloud die Webhook-Adresse aus Einstellungen → Versand ein, zeigt jede Bestellung den Stand von Sendcloud und „Zugestellt“ mit Datum.",
        "Ohne Sendcloud trägst du die Sendungsnummer selbst ein. Fehlen im Firmenprofil Angaben, geht der Versand trotzdem; die Rechnung erstellst du danach.",
        "Kauf auf Rechnung: Solche Bestellungen stehen gleich unter „Zu versenden“ – du versendest vor der Zahlung. In „Bestellungen“ oben „Offene Posten“ tippen: alle unbezahlten Rechnungen mit Fälligkeit und Mahnstufe. „Zahlung eingegangen“ mit Betrag und Datum vom Kontoauszug bucht die Zahlung – weniger als offen ist eine Teilzahlung, der Rest bleibt offen; „Zahlungserinnerung senden“ bzw. „1. Mahnung senden“ schickt die nächste Stufe als PDF.",
        "Teilzahlungen stehen in der Bestellung unter „Zahlungseingänge“; „Zurücknehmen“ löscht eine Fehlbuchung (die Rechnung ist dann wieder offen). Zahlungen tilgen zuerst Mahngebühren, dann Zinsen, dann die Rechnung.",
      ],
      href: "/bestellungen",
      keywords:
        "auftrag rechnung pdf storno erstattung rückerstattung retoure rücksendung gutschrift rechnungskorrektur teilerstattung versand bezahlt widerruf sendungsnummer etikett versandetikett label sendcloud drucken lieferschein packliste pickliste packen kommissionieren offene posten mahnung mahngebühr kauf auf rechnung zahlungsziel überfällig teilzahlung ratenzahlung zahlungseingang verzugszinsen",
    },
    {
      title: "Kunden",
      text: "Kunden suchen, anlegen und exportieren; aus dem Shop entstehen sie automatisch.",
      steps: [
        "Unter „Kunden“ nach „Name, Firma, E-Mail oder Kundennummer“ suchen; „Mitglieder“ zeigt nur Kunden mit Mitgliedschaft.",
        "„Neuer Kunde“ tippen, „Kontakt“ und „Rechnungsadresse“ ausfüllen und bei Bedarf „Abweichende Lieferadresse“ anhaken.",
        "Eigene Vermerke in „Notiz (nur intern)“ eintragen und „Speichern“ tippen.",
        "„Export“ lädt alle Kunden als CSV-Datei für Excel.",
      ],
      tips: [
        "Aus Bestellungen im Shop entstehen Kunden automatisch; die Kundennummer vergibt wawisys.",
        "Den Export darf nur, wer das Recht „Kunden exportieren“ hat – er enthält alle personenbezogenen Daten.",
        "„Kunde löschen“ ist für Löschanfragen nach DSGVO gedacht.",
        "Kundenkonto: Im Shop legen Kunden unter „Mein Konto“ selbst ein Konto mit Passwort an und sehen dort alle Bestellungen mit ihrer Adresse, auch frühere Gastbestellungen. Gespeicherte Adressen füllen die Kasse vor. Beim Kunden steht dann „Kundenkonto seit …“ – das Passwort siehst du nie.",
        "„Erneut bestellen“: Im Konto und auf der Bestellseite legt der Knopf alle Artikel einer früheren Bestellung zu heutigen Preisen in den Warenkorb. Was ausverkauft oder nicht mehr im Sortiment ist, nennt der Shop dem Kunden; Abo-Artikel bleiben draußen, das Abo läuft ja weiter.",
        "B2B-Preise: Unter Kunden → Gruppen eine Kundengruppe anlegen (z. B. Händler) mit Rabatt in Prozent und bei Bedarf festen Preisen je Artikelnummer; „Preise netto zeigen“ für Geschäftskunden. Beim Kunden unter „B2B-Preise“ die Gruppe wählen. Die Preise gelten, sobald der Kunde im Shop unter „Mein Konto“ angemeldet ist – nie teurer als der normale Preis, Abos behalten ihre Preise.",
        "Preisliste je Gruppe: Auf der Gruppenseite lädt „Preisliste herunterladen“ alle Artikel als CSV. Gruppenpreis und Staffelpreise eintragen und mit „Preisliste importieren“ hochladen. Der Probelauf zeigt Fehler, bevor etwas gespeichert wird. Leere Zellen ändern nichts, „keiner“ bzw. „keine“ entfernt den Eintrag. Über die REST-API geht es mit /api/v1/customer-groups und dem Feld group_id am Kunden.",
        "Viele Kunden einer Gruppe zuordnen: Unter Kunden → Gruppen „Zuordnung importieren“ tippen und eine CSV- oder Excel-Datei mit Kundennummer oder E-Mail und dem Namen der Gruppe hochladen. Als Vorlage passt der Kundenexport mit der Spalte „Kundengruppe“. Leere Zellen ändern nichts, „keine“ nimmt den Kunden aus der Gruppe. Neue Kunden oder Gruppen legt die Datei nicht an.",
        "Kauf auf Rechnung: Im Kunden unter „Kauf auf Rechnung“ „Darf auf Rechnung kaufen“ anhaken, bei Bedarf Zahlungsziel und Kreditlimit eintragen. Im Shop meldet sich der Kunde per Mail-Link an („Melde dich an“ in der Kasse) – dann steht die Zahlart zur Wahl. Die Zahlart selbst schaltest du unter Einstellungen → Zahlung ein.",
      ],
      href: "/kunden",
      keywords:
        "kunde adresse export kundennummer dsgvo kundenkonto konto login anmelden passwort erneut bestellen nachbestellen wiederholen mitglied rechnungskauf kauf auf rechnung b2b b2b-preise kundengruppe händlerpreis netto kreditlimit zahlungsziel staffelpreis mengenrabatt preisliste import csv excel zuordnen zuordnung gruppen",
    },
    {
      title: "Bewertungen",
      text: "Kunden bewerten Artikel mit Sternen, Text und Fotos; du schaltest es ein und gibst bei Bedarf frei.",
      steps: [
        "Unter Einstellungen → „Bewertungen“ „Bewertungen im Shop zeigen und annehmen“ anhaken.",
        "„Wer darf bewerten?“ wählen: „Nur Käufer des Artikels“ oder „Alle mit bestätigter E-Mail“, dazu „Veröffentlichen“: sofort oder erst nach deiner Prüfung – dann „Speichern“.",
        "Kunden tippen auf der Produktseite „Bewertung schreiben“ und bestätigen per Mail; erst dann erscheint die Bewertung.",
        "Im Menü unter „Bewertungen“ (auf dem Handy als Reiter unter „Kunden“) bei „Zur Prüfung“ „Veröffentlichen“ oder „Verbergen …“ mit Grund wählen.",
      ],
      tips: [
        "Wer den Artikel unter derselben E-Mail-Adresse bezahlt gekauft hat, bekommt „Verifizierter Kauf“.",
        "Verbergen nur aus sachlichen Gründen (Beleidigung, Werbung, persönliche Daten, kein Bezug) – nie wegen der Sterne. Das verlangt das Wettbewerbsrecht.",
        "Den Hinweis „So prüfen wir Bewertungen“ zeigt der Shop automatisch passend zu deinen Einstellungen.",
        "Texte mit Schimpfwörtern oder Links landen immer erst in der Prüfung.",
        "„Nach dem Versand per Mail um eine Bewertung bitten“ fragt nur Kunden, die in der Kasse das Häkchen gesetzt haben – nach den eingestellten Tagen, mit höchstens einer Erinnerung und Abmeldelink. Die Texte passt du unter Einstellungen → Bewertungen → „Mails anpassen“ an.",
        "Mit einem Dankeschön-Rabattcode bekommt jeder Kunde nach der Bewertung den Code – unabhängig von den Sternen. Solche Bewertungen tragen „Mit Dankeschön bewertet“.",
        "„Öffentlich antworten“ zeigt deine Antwort im Shop unter der Bewertung; mit „Per Mail benachrichtigen“ bekommt der Kunde sie auch per Mail.",
        "Über die Filter findest du z. B. alle 1-Stern-Bewertungen ohne Antwort. Mit „Alle auswählen“ und „Mit Auswahl“ veröffentlichst, verbirgst, verschlagwortest oder löschst du mehrere auf einmal.",
        "Auf neue Bewertungen weist dich wawisys per Mail hin: 1 bis 3 Sterne sofort, alle anderen gesammelt um 18 Uhr. Abschalten unter „Mich auf neue Bewertungen hinweisen“.",
        "Löschst du einen Kunden, bleiben seine Bewertungen als „Ehemaliger Kunde“ ohne E-Mail stehen. Will er sie ganz weg haben, lösche sie hier einzeln.",
        "Kunden können eine Bewertung im Shop „Melden“. Du bekommst eine Mail; unter „Gemeldet“ entscheidest du: bleibt sichtbar (mit Begründung) oder verbergen (mit Grund). Wer gemeldet hat, bekommt deine Entscheidung per Mail.",
        "Unter Einstellungen → Bewertungen → „Eigene Fragen“ legst du Zusatzfragen an, z. B. „Wie fällt die Größe aus?“ – als Auswahl, Skala 0 bis 10 oder kurzer Text, für alle Artikel oder bestimmte Kategorien. Nach Auswahl-Antworten können Kunden im Shop filtern.",
        "Unter „Import und Export“ übernimmst du Bewertungen aus Judge.me, Shopify Product Reviews oder WooCommerce: CSV-Export hochladen, Probelauf ansehen (welche Artikel fehlen), Import starten. Datum, Antworten und Fotos ziehen mit; im Shop steht „Übernommen von …“. Dieselbe Datei noch einmal hochladen legt nichts doppelt an.",
        "„CSV herunterladen“ unter „Import und Export“ liefert alle Bewertungen im Judge.me-Format – für eine Sicherung oder einen Wechsel.",
        "Auf der Startseite oder einer Landingpage zeigst du echte Bewertungen mit dem Abschnitt „Bewertungen“: unter Shop gestalten → „Seiten gestalten“ → „Abschnitt hinzufügen“ → Vertrauen. Wählbar sind Karussell oder Raster und ab wie vielen Sternen; Durchschnitt und Anzahl aller Bewertungen stehen immer dabei.",
        "Das schwebende „Bewertungs-Siegel“ mit Sternen und Durchschnitt schaltest du unter Shop gestalten → Aufbau ein (unten links oder rechts). Ein Tipp darauf zeigt die drei neuesten Bewertungen.",
        "Für Sterne in Google Shopping trägst du die Feed-Adresse unter Einstellungen → Bewertungen → „Sterne in Google Shopping“ in Google Merchant Center ein. Google zeigt Sterne ab 50 Bewertungen.",
        "Über die API (Berechtigungen „Bewertungen lesen“ und „Auf Bewertungen öffentlich antworten“) und die Webhooks „Neue Bewertung“ und „Bewertung im Shop veröffentlicht“ verbindest du andere Programme. Claude kann Bewertungen lesen und – nach deiner Zustimmung zum Text – antworten.",
        "Shopbewertungen: Neben den Artikeln bewerten Kunden auch deinen Shop (Service, Versand) – freiwillig auf der Seite aus der Bitte um Bewertung, im Reiter „Shop“ auf jeder Produktseite und auf der Seite „Bewertungen“. Du findest sie unter „Bewertungen“ mit dem Filter Art → „Shopbewertungen“ und antwortest wie gewohnt. In Google erscheinen sie nicht als Sterne.",
        "Kundenfragen: Kunden stellen auf der Produktseite im Reiter „Fragen“ eine Frage und bestätigen sie per Mail. Du bekommst einen Hinweis und antwortest unter „Bewertungen“ → „Kundenfragen“. Erst mit Antwort erscheint die Frage im Shop; die Antwort geht auch per Mail an die Person.",
        "Die Seite „Alle Bewertungen“ zeigt alle Artikel- und Shopbewertungen mit Filter nach Sternen und Artikel. In dein Shop-Menü kommt sie über den Menüpunkt „Menü“ → „Eintrag hinzufügen“ → Art „Alle Bewertungen“.",
      ],
      href: "/bewertungen",
      keywords:
        "bewertung bewertungen rezension review sterne kundenmeinung feedback verifiziert antwort antworten schlagwort spam melden meldung frage fragen passform import export umzug judge.me csv siegel karussell google shopping merchant center feed webhook api claude shopbewertung shop service versand kundenfrage kundenfragen fragen und antworten alle bewertungen menü",
    },
    {
      title: "Rabattcodes",
      text: "Codes für Prozent, einen festen Betrag oder Gratisversand – mit Mindestwert, Zeitraum und Grenzen.",
      steps: [
        "Den Menüpunkt „Rabatte“ öffnen (auf dem Handy unter „Kunden“, auch unter „Einstellungen“), den Reiter „Rabattcodes“ wählen und „Neuer Code“ tippen.",
        "„Code“ und „Art“ festlegen, dazu den Rabatt in % oder €.",
        "Bei Bedarf „Mindestwarenwert €“, „Gültig ab“, „Gültig bis einschließlich“, „Einlösungen insgesamt“ und „Einlösungen je Kunde“ ausfüllen oder „Nur für die erste Bestellung eines Kunden“ anhaken.",
        "„Rabattcode anlegen“ tippen. Kunden geben den Code im Warenkorb oder in der Kasse unter „Rabattcode eingeben“ ein.",
        "Für Newsletter und Social Media die Adresse deines Shops mit „?rabatt=CODE“ am Ende teilen, z. B. „/?rabatt=WILLKOMMEN10“ – der Code liegt dann schon im Warenkorb.",
      ],
      tips: [
        "Ein Code je Bestellung. Er gilt zusätzlich zu Abo- und Mitgliederrabatt.",
        "Bei Prozent-Codes legt „Bei Abos“ fest, ob der Rabatt auch für die Folgelieferungen gilt: nur die erste Bestellung, die ersten Lieferungen oder jede. Der Kunde sieht das in der Kasse bei den Abo-Bedingungen.",
        "Auf der Rechnung steht der Rabatt als eigene Zeile; die Umsatzsteuer sinkt je Steuersatz anteilig.",
        "Wird eine Bestellung storniert, zählt ihre Einlösung nicht mehr.",
        "Ein eingelöster Code lässt sich nur pausieren, nicht löschen – Code, Art und Wert bleiben dann fest.",
      ],
      href: "/kunden/rabattcodes",
      keywords:
        "rabatt rabattcode gutschein gutscheincode coupon aktion prozent gratisversand newsletter",
    },
    {
      title: "Kontaktformular",
      text: "Formular für Anfragen auf jeder gestalteten Seite – die Nachricht kommt per Mail zu dir.",
      steps: [
        "Unter „Shop gestalten“ → „Seiten gestalten“ den Abschnitt „Kontaktformular“ einfügen und veröffentlichen.",
        "Optional je Block ein „Thema“ anlegen, z. B. Modelle oder Anlässe. Kunden wählen es aus, es steht im Betreff.",
        "Die Mail geht an die Adresse aus deinem Firmenprofil. „Antworten“ geht direkt an den Kunden.",
      ],
      tips: [
        "wawisys speichert die Anfrage nach dem Versand nicht – sie liegt dann nur in deinem Postfach.",
        "Beschreibe das Formular in deiner Datenschutzerklärung.",
      ],
      href: "/einstellungen/shop/seiten",
      keywords:
        "kontakt kontaktformular anfrage anfrageformular formular nachricht thema landingpage",
    },
    {
      title: "Newsletter",
      text: "Anmeldung zum Newsletter im Shop mit Bestätigung per Mail (Double-Opt-in), Liste der Abonnenten, Export und Versand.",
      steps: [
        "Unter „Shop gestalten“ → „Seiten gestalten“ den Abschnitt „Newsletter“ auf der Startseite oder im Fußbereich einfügen und veröffentlichen.",
        "Wer sich im Shop anmeldet, bekommt eine Mail mit dem Knopf „Anmeldung bestätigen“. Erst danach steht die Adresse unter „Kunden“ → „Newsletter“ als „Angemeldet“.",
        "„Angemeldete exportieren“ lädt eine CSV mit allen bestätigten Adressen – z. B. für dein Versandwerkzeug.",
        "Den „Baustein für deine Datenschutzerklärung“ oben auf der Seite in die Datenschutzerklärung übernehmen.",
      ],
      tips: [
        "Unbestätigte Anmeldungen verschwinden nach 30 Tagen von selbst.",
        "Abgemeldete bleiben als Nachweis in der Liste. Schreib ihnen keinen Newsletter mehr.",
        "Zu jeder Anmeldung speichert wawisys Zeitpunkt, IP-Adresse und den Einwilligungstext als Nachweis.",
        "„Newsletter versenden“: Betreff, Text und Knopf schreiben, „Speichern und Testmail an mich“, dann bestätigen und „Jetzt senden“. Der Versand läuft im Hintergrund; „Versand stoppen“ beendet ihn.",
        "Jede Mail hat unten deine Firmenangaben und einen Abmelde-Link; Postfächer wie Gmail zeigen zusätzlich „Abbestellen“ an. Öffnungen und Klicks zählt wawisys nicht.",
      ],
      href: "/kunden/newsletter",
      keywords:
        "newsletter abonnent abonnenten anmeldung double opt-in doi einwilligung abmelden e-mail marketing export csv versenden aussendung kampagne testmail",
    },
    {
      title: "Abos",
      text: "Laufende Kundenabos, pausieren, kündigen und Massenaktionen. Dazu Zahlungskalender und Bestandsprognose.",
      steps: [
        "Unter „Abos“ nach „Nummer, E-Mail, Name oder Artikel“ suchen oder nach Status und Fälligkeit filtern.",
        "Ein Abo öffnen – dort gibt es u. a. „Nächste Lieferung überspringen“, „Termin verschieben“, „Pausieren“, „Menge ändern“, „Artikel tauschen“ und „Abo kündigen“.",
        "Steht „Kündigung prüfen“ am Abo, „Übernehmen“ oder „Ablehnen“ wählen und „Entscheidung senden“ tippen.",
        "Für viele Abos auf einmal Abos anhaken, „Massenaktion …“ tippen und eine Aktion wählen, z. B. „Termin verschieben“ oder „Preise übernehmen (heutiger Artikelpreis)“.",
        "„Abo anlegen“ legt ein Abo von Hand an, „Als CSV“ exportiert die Liste.",
      ],
      tips: [
        "Jede Abo-Lieferung wird eine normale Bestellung mit Rechnung und Lagerbuchung.",
        "Bei einer Ablehnung ist ein Grund Pflicht, er steht in der Mail an den Kunden. Massenaktionen laufen im Hintergrund und verschieben höchstens um 90 Tage.",
        "Beim „Abo anlegen“ hinterlegt der Kunde seine Zahlungsart per Link (7 Tage gültig); bis dahin kommt zu jeder Lieferung eine Rechnung.",
      ],
      href: "/abos",
      keywords:
        "abo abonnement wiederkehrend mitglied mitgliedschaft kündigung pausieren massenaktion",
    },
    {
      title: "Abo-Auswertung",
      text: "Kennzahlen der Abos: laufende Abos, MRR, Umsatzprognose für 30 und 90 Tage, neue Abos und Abgänge je Monat, Abwanderung, Bindung nach Startmonat und Kündigungsgründe.",
      steps: [
        "Unter „Abos“ auf „Auswertung“ tippen.",
        "Oben stehen laufende Abos, MRR, die erwarteten Abo-Umsätze der nächsten 30 und 90 Tage und die Abwanderung im Vormonat.",
        "Unter „Monate“ siehst du je Monat neue Abos, Abgänge und die Abwanderung, unter „Bindung nach Startmonat“, wie viele Abos nach 1, 2, 3, 6 und 12 Monaten noch laufen.",
        "„Kündigungsgründe“ zeigt, was Kunden beim Kündigen angegeben haben – häufigste zuerst.",
      ],
      tips: [
        "MRR rechnet die nächste Lieferung jedes laufenden Abos auf einen Monat um; Pausen auf Widerruf zählen nicht mit. Beträge sind brutto.",
        "Als Abgang zählen Kündigungen (im Monat der Kündigung), das Ende der Laufzeit und das Ende nach gescheiterter Zahlung. „So wird gerechnet“ unten auf der Seite erklärt alle Begriffe.",
      ],
      href: "/abos/auswertung",
      keywords:
        "kennzahlen mrr umsatz churn abwanderung kohorte bindung kündigungsgrund prognose statistik",
    },
    {
      title: "Abos umziehen",
      text: "Laufende Kundenabos aus Seal Subscriptions, Recharge, Appstle oder Stripe übernehmen – mit Inhalt, Rhythmus, nächstem Termin und bisherigem Preis.",
      steps: [
        "Im alten Abo-System die Abo-Liste als CSV exportieren – mit Abo-Nummer, Status, E-Mail, Adresse, SKU, Menge, Preis, Intervall und nächstem Termin.",
        "Unter „Abos“ auf „Abos umziehen“ tippen und die Datei wählen – wawisys erkennt die Quelle und ordnet die Spalten zu.",
        "Den Probelauf prüfen: wie viele Abos umziehen, welche schon da sind, welche beendet sind und welche Fehler haben (z. B. eine SKU, die es in wawisys nicht gibt).",
        "Passt eine Spalte nicht, unter „Spalten-Zuordnung“ die richtige wählen – die Datei wird sofort neu geprüft.",
        "„… Abos übernehmen“ tippen. Kunden bekommen die Mail „Abo umgezogen“.",
        "Erst danach die Abos im alten System kündigen – sonst wird doppelt geliefert.",
      ],
      tips: [
        "Zahlungsdaten ziehen nur mit, wenn sie schon bei Mollie liegen (Spalten mit cst_… und mdt_…). Alle anderen Kunden bekommen einen Link, um ihre Zahlungsart zu hinterlegen (7 Tage gültig); bis dahin kommt zu jeder Lieferung eine Rechnung.",
        "Den Plan übernimmt wawisys, wenn einer mit gleichem Intervall dem Artikel zugeordnet ist – ohne Probezeit und Einrichtungsgebühr. Steht ein Preis in der Datei, zahlt der Kunde genau diesen, ohne weiteren Rabatt.",
        "Dieselbe Datei zweimal hochladen legt nichts doppelt an. Den Text der Mail änderst du unter Einstellungen → Abos → Abo-Mails → „Abo umgezogen“.",
      ],
      href: "/abos/umzug",
      keywords: "umzug import csv seal recharge appstle stripe migration abos übernehmen",
    },
    {
      title: "Abo-Mails",
      text: "Die Mails rund um Abos an deine Kunden anpassen: Betreff, Überschrift und eigene Texte am Anfang und am Ende.",
      steps: [
        "Unter Einstellungen → „Abos“ auf „Abo-Mails“ tippen und eine Mail wählen, z. B. „Erinnerung vor der Lieferung“.",
        "„Betreff“, „Überschrift“, „Text am Anfang“ und „Text am Ende“ ausfüllen – leere Felder behalten den Standard.",
        "Mit den Platzhalter-Knöpfen z. B. {kunde} oder {datum} an der Stelle des Cursors einfügen.",
        "„Vorschau aktualisieren“ zeigt die Mail mit deinem neuesten Abo, „Testmail an mich“ schickt sie an deine Adresse.",
        "„Speichern“ tippen – die nächsten Mails gehen mit deinen Texten raus.",
      ],
      tips: [
        "Beträge, Termine, Positionen, die Ankündigung der Abbuchung und der Weg zum Kündigen bleiben immer drin. Die Eingangsbestätigung einer Kündigung lässt sich nicht ändern.",
        "Kennt eine Mail einen Platzhalter nicht (z. B. keine Bestellnummer vor der Lieferung), bleibt die Stelle leer.",
        "„Standard wiederherstellen“ löscht deine Texte für diese Mail.",
      ],
      href: "/einstellungen/abos/mails",
      keywords: "mail e-mail vorlage text betreff platzhalter testmail erinnerung",
    },
    {
      title: "Zahlungskalender",
      text: "Welche Abo-Abbuchungen an welchem Tag anstehen.",
      steps: [
        "Unter „Abos“ auf „Zahlungskalender“ tippen.",
        "„Monat“ oder „Woche“ wählen und mit „← Zurück“ und „Weiter →“ blättern.",
        "Je Tag stehen die Abbuchungen mit Status „geplant“, „offen“, „bezahlt“, „gescheitert“ oder „ausgefallen“; oben steht die „Summe“.",
      ],
      tips: [
        "Wann nach einer gescheiterten Abbuchung erneut versucht wird und was danach passiert, stellst du unter Einstellungen → Abos bei „Wenn eine Abbuchung scheitert“ ein.",
      ],
      href: "/abos/kalender",
      keywords: "abbuchung termine",
    },
    {
      title: "Bestandsprognose",
      text: "Wie viel Ware die kommenden Abo-Lieferungen brauchen.",
      steps: [
        "Unter „Abos“ auf „Bestandsprognose“ tippen.",
        "„7 Tage“ oder „30 Tage“ wählen.",
        "Unter „Bedarf aus Abos in … Tagen“ steht je Artikel, wie viele Lieferungen anstehen und wie viel Bestand da ist; reicht er nicht, ist die Zahl rot.",
        "„Lieferungen von morgen“ zeigt, was morgen fällig ist.",
      ],
      tips: [
        "Nachgelieferte Ware buchst du unter Lager als „Wareneingang“.",
        "Was bei fehlendem Bestand passiert – Lieferung überspringen oder täglich erneut versuchen –, stellst du unter Einstellungen → Abos ein.",
      ],
      href: "/abos/prognose",
      keywords: "planung bedarf",
    },
    {
      title: "Abo-Pläne",
      text: "Abos einschalten, Pläne mit Intervall, Rabattstaffel, Mindestlaufzeit, Probezeit, Prepaid, Boxen und Mitgliedschaften anlegen.",
      steps: [
        "Unter Einstellungen → „Abos“ „Abos im Shop anbieten“ anhaken, die Bezahlung wählen und „Einstellungen speichern“ tippen.",
        "„Neuer Abo-Plan“ tippen, „Name“ und „Liefern und abrechnen alle“ festlegen, z. B. 4 Wochen.",
        "„Abo-Rabatt“ eintragen und bei Bedarf gestaffelten Rabatt, Probezeit, Mitgliedschaft, Prepaid oder „Mindestlaufzeit in Lieferungen“ einstellen.",
        "Unter „Gilt für“ „Ganze Kategorien“ oder „Einzelne Artikel“ anhaken; „nur im Abo“ macht einen Artikel einzeln unkaufbar.",
        "Soll der Plan nur für einzelne Größen oder Sorten gelten: beim Artikel „Nur bestimmte Varianten“ aufklappen und die Varianten anhaken, den Artikel selbst nicht.",
        "„Aktiv – im Shop anbieten“ anhaken und „Abo-Plan anlegen“ tippen.",
      ],
      tips: [
        "Automatische Abbuchung (Karte, SEPA-Lastschrift, PayPal) braucht Mollie; ohne Mollie geht nur der Rechnungsmodus. Abos sind in jedem Tarif kostenlos.",
        "Boxen stellst du am Artikel unter „Abo-Box“ ein. Für eine Mitgliedschaft braucht der Artikel zum Plan die Lieferart „Ohne Versand“.",
        "Unter „Kündigungsgründe und Angebote“ legst du fest, welches Angebot ein Kunde beim Kündigen im Kundenportal sieht.",
      ],
      href: "/einstellungen/abos",
      keywords: "abo plan rabatt intervall box prepaid probezeit mitgliedschaft kündigungsgrund",
    },
  ],
};

const SHOP: HelpSection = {
  id: "shop",
  title: "Shop",
  intro: "Aussehen, Inhalte, Menüs und alles, was ein Shop rechtlich und technisch braucht.",
  topics: [
    {
      title: "Shop gestalten",
      // Korrigiert: Das Logo kommt aus dem Firmenprofil, hier nur seine Darstellung
      text: "Farben, Schriften und Aufbau des ganzen Shops; Logo und Firmenangaben kommen aus dem Firmenprofil. Erst Entwurf mit Vorschau-Link, dann veröffentlichen; frühere Versionen lassen sich zurückholen.",
      steps: [
        "Unter Einstellungen → „Shop gestalten“ „Farben“, „Aufbau“ und „Schrift und Form“ einstellen.",
        "„Als Entwurf speichern“ tippen – der Shop bleibt noch unverändert.",
        "„Vorschau öffnen“ tippen und den Entwurf im Shop ansehen.",
        "Passt alles, „Veröffentlichen“ tippen, sonst „Verwerfen“.",
        "Unter „Frühere Versionen“ holt „In den Entwurf laden“ einen alten Stand zurück.",
      ],
      tips: [
        "Startseite, Landingpages, Banner und Abschnitte baust du unter „Seiten gestalten“; veröffentlicht wird alles gemeinsam hier.",
        "Der Vorschau-Link gilt 24 Stunden und zeigt den Entwurf nur dir.",
        "Mehr Gestaltung – eigene Farben für Text, Kopf- und Fußzeile, eigene Schrift, Knopf- und Kartenstil, Banner-Höhe, Zusatz-CSS – und „Entwurf aus Figma oder Claude übernehmen“ gibt es ab dem Tarif Shop.",
        "Claude ändert nur den Entwurf; veröffentlicht wird hier.",
      ],
      href: "/einstellungen/shop",
      keywords: "design theme farbe schrift logo vorschau entwurf version css figma",
    },
    {
      title: "Seiten gestalten",
      text: "Startseite, Landingpages, Kopf- und Fußbereich sowie die Bereiche unter Produkt- und Kategorieseiten aus Abschnitten bauen – Banner, Boxen-Kacheln, Artikel-Auswahl, FAQ, Kundenstimmen und mehr – mit Live-Vorschau.",
      steps: [
        "Links „Shop-Editor“ wählen – oder unter Einstellungen → „Shop gestalten“ ganz oben „Shop-Editor öffnen“ tippen.",
        "Oben die Seite wählen, z. B. „Startseite“ – oder „Landingpage anlegen“ für eine neue Seite.",
        "„Abschnitt hinzufügen“ tippen und einen Abschnitt wählen; mit den Pfeilen oder durch Ziehen verschieben.",
        "Einen Abschnitt oder Block antippen und rechts Texte, Bilder, Artikel und Farben einstellen – die Vorschau zeigt es sofort.",
        "Alles wird automatisch als Entwurf gespeichert; „Veröffentlichen“ bringt es in den Shop.",
      ],
      tips: [
        "Eine neue Landingpage ist erst online, wenn du auch die Seite unter „Content“ veröffentlichst.",
        "Eine bestehende Textseite lässt sich mit „Mit Abschnitten gestalten“ umbauen – und wieder zurück.",
        "Rückgängig und Wiederholen gehen auch mit Strg/Cmd+Z und Strg/Cmd+Umschalt+Z.",
        "Kundenstimmen nur mit echten Zitaten und einem Hinweis, woher sie stammen.",
        "Abschnitt „Video“: YouTube- oder Vimeo-Link einfügen, dazu Überschrift, Text und Knopf; „Aufbau“ wählt „Video groß“ oder „Video neben dem Text“. Das Video lädt erst nach dem Tipp auf „Video abspielen“, vorher zeigt der Shop das Vorschaubild vom eigenen Server – oder dein „Eigenes Vorschaubild“.",
        "In der „Artikel-Auswahl“ blendet „Nur lieferbare Artikel“ Ausverkauftes aus – bei „Neueste“ und „Aus einer Kategorie“ rücken die nächsten lieferbaren nach, bei der eigenen Auswahl bleibt die Reihenfolge.",
        "Für Marken- und Themenseiten: „Artikelliste mit Filtern“ zeigt alle Artikel mit einer Option (z. B. Marke) oder aus einer Kategorie. Kunden filtern darüber nach Gerätemodell – aus dem Feld „Passt zu Modellen“ am Artikel – und Kategorie.",
        "Claude kann Seiten im Entwurf bauen („Bau mir eine Landingpage für den Adventskalender“); veröffentlichen kannst nur du.",
      ],
      href: "/einstellungen/shop/seiten",
      keywords:
        "seiten editor shop-editor landingpage startseite abschnitt block banner faq laufband boxen slider video youtube vimeo vorlage ausverkauft lieferbar bestand filter modell marke markenseite artikelliste",
    },
    {
      title: "Medien",
      text: "Die Medienbibliothek: alle Bilder deines Shops an einem Ort – für Design, Shop-Editor, Seiten und Blog sowie die Artikelbilder. Hier lädst du hoch, pflegst Alt-Texte, siehst, wo ein Bild verwendet wird, und räumst Ungenutztes auf.",
      steps: [
        "Links im Menü „Medien“ wählen (auf dem Handy unter „Einstellungen“).",
        "Bilder in das Feld oben ziehen oder tippen und mehrere auswählen – je Bild bis 3 MB.",
        "Unter jedem Bild den Alt-Text eintragen („Was zeigt das Bild?“) und „Speichern“ tippen.",
        "Mit „Design und Editor“, „Seiten und Blog“ oder „Artikel“ eingrenzen, mit der Suche nach Name, Alt-Text oder Artikel finden.",
        "Mit „Ungenutzt“ nur die Bilder zeigen, die nirgends mehr vorkommen, und sie einzeln oder alle auf einmal löschen.",
      ],
      tips: [
        "Hochgeladene Bilder stehen im Shop-Editor unter „Vorhandenes Bild wählen“ bereit – und Claude kann sie für Entwürfe nutzen.",
        "Der Alt-Text erscheint im Shop am Banner, am Aktionsbanner und bei „Bild mit Text“; ohne Alt-Text gilt ein Bild als reiner Schmuck.",
        "Als verwendet zählt ein Bild im veröffentlichten Shop, im Entwurf, in einer früheren Version, in einer Seite, einem Beitrag oder einem Newsletter.",
        "Gerade hochgeladene Bilder bleiben 24 Stunden stehen, damit nichts verschwindet, bevor der Editor speichert.",
        "Artikelbilder lädst und löschst du beim Artikel; hier pflegst du ihren Alt-Text.",
      ],
      href: "/medien",
      keywords:
        "medien medienbibliothek bilder mediathek hochladen upload alt-text aufräumen speicher löschen ungenutzt artikelbilder",
    },
    {
      title: "Content",
      text: "Seiten wie „Über uns“ oder „FAQ“ und Blogbeiträge – mit Bildern sowie Videos und Karten, die erst nach einem Klick laden.",
      steps: [
        "Unter „Content“ „Seite anlegen“ oder „Beitrag erstellen“ tippen.",
        "„Titel“ und „Text“ ausfüllen; „So formatierst du“ zeigt Überschriften, fett, Links, Listen sowie @youtube(…), @vimeo(…) und @maps(…).",
        "Für ein Bild bei „Bild hochladen“ eine Datei wählen und hochladen – die Bildzeile steht danach unten im Text.",
        "„Status“ auf „Veröffentlicht“ stellen und „Speichern“ tippen.",
        "Unter „Menü“ festlegen, wo die Seite im Shop verlinkt ist.",
      ],
      tips: [
        "Die Rechtsseiten stehen unter „Seiten“ mit, bearbeitet werden sie unter Rechtstexte; löschen lassen sie sich nicht.",
        "„Blog“ erscheint im Shop, sobald ein Beitrag online ist. Bilder: JPG, PNG oder WebP bis 3 MB.",
        "Beim Umzug übernommene Seiten und Beiträge kommen als Entwurf hierher – prüfen und veröffentlichen.",
        "Viele auf einmal: „Alle Entwürfe“ oder einzelne Häkchen wählen und „Veröffentlichen“ tippen. Rechtsseiten aus dem Umzug bleiben Entwurf.",
        "Seiten liegen im Shop direkt hinter der Domain, z. B. /ueber-uns; nur Namen, die der Shop selbst braucht (z. B. kasse, impressum), unter /seite/….",
      ],
      href: "/inhalte",
      keywords:
        "seite blog beitrag faq über uns video youtube vimeo karte bild veröffentlichen alle mehrere sammel",
    },
    {
      title: "Menü",
      text: "Top-Leiste, Kopfzeile und Fußzeile zusammenstellen: Hinweise mit Icon oder als Laufschrift, Kategorien, Seiten, Beiträge, Blog und eigene Links, oben mit Untermenüs.",
      steps: [
        "Unter „Menü“ „Kopfzeile“, „Fußzeile 1“ oder „Fußzeile 2“ wählen.",
        "Bei „Eintrag hinzufügen“ die „Art“ wählen (z. B. Kategorie, Seite, Beitrag, Blog, Alle Artikel, Alle Bewertungen, Eigener Link), das Ziel auswählen und „Hinzufügen“ tippen.",
        "In der Kopfzeile unter „Einfügen in“ einen Hauptpunkt wählen, damit der neue Eintrag gleich in dessen Untermenü kommt.",
        "Mit den Pfeilen verschieben; in der Kopfzeile lässt sich ein Eintrag ins Untermenü des Eintrags darüber rücken. Die Nummern (1, 1.1, 1.2 …) zeigen die Reihenfolge im Shop, Untermenüs sind eingerückt und farbig umrandet.",
        "Einen Eintrag bearbeiten, um die „Beschriftung“ oder bei eigenen Links die „Adresse“ zu ändern.",
        "„Menü speichern“ tippen – der Shop zeigt es sofort.",
        "Unter „Top-Leiste“ kurze Hinweise mit Icon und Link eintragen, auf Wunsch „Als Laufschrift“, dann „Top-Leiste anzeigen“ einschalten und speichern.",
        "Unter „Fußzeile gestalten“ Text, Überschriften, soziale Netzwerke und die Copyright-Zeile festlegen.",
      ],
      tips: [
        "Pflichteinträge – die Rechtsseiten in Fußzeile 1, „Vertrag widerrufen“ und „Verträge hier kündigen“ in Fußzeile 2 – lassen sich verschieben, aber nicht entfernen oder umbenennen. „Verträge hier kündigen“ und „Mein Abo“ erscheinen, sobald der Shop Abos hat.",
        "Untermenüs gibt es nur in der Kopfzeile, eine Ebene tief mit höchstens 40 Einträgen (ab 9 zeigt der Shop zwei Spalten). Hat der Shop mehr Kategorien, als oben Platz ist, stehen sie im Standardmenü unter „Kategorien“. Oberste Ebene: Kopfzeile 12, Fußzeile 1 20, Fußzeile 2 10 Einträge.",
        "„Standardmenü wiederherstellen“ löscht dein eigenes Menü für diesen Bereich.",
      ],
      href: "/menue",
      keywords:
        "navigation kopfzeile fußzeile footer copyright social top-leiste laufschrift laufband icon link untermenü dropdown marken einrücken widerruf kündigen bewertungen",
    },
    {
      title: "SEO",
      text: "Alle Shop-Seiten nach den wichtigsten Onpage-Regeln prüfen und je Seite ein Hauptkeyword, einen eigenen Titel und eine Meta-Beschreibung für Google festlegen.",
      steps: [
        "„SEO“ öffnen und oben den Bereich wählen: „Seiten“ (mit Startseite und Beiträgen), „Kategorien“ oder „Artikel“ – darunter stehen geprüfte Einträge, Fehler und Warnungen.",
        "Unter „Befunde“ eine Prüfung aufklappen, z. B. „Meta-Beschreibung fehlt“, und bei einer Seite „Titel und Beschreibung“ tippen.",
        "Das „Hauptkeyword“ eintragen – den Suchbegriff, für den die Seite gefunden werden soll. Darunter zeigen Häkchen, ob es im Titel, in der Meta-Beschreibung, in der Überschrift, in der Adresse und im Text steht.",
        "„SEO-Titel“ und „Meta-Beschreibung“ eintragen; die Vorschau zeigt, wie Google das Ergebnis etwa anzeigt, der Balken die Länge.",
        "Unter „Häufige Fragen (GEO)“ mit „Frage hinzufügen“ die Fragen eintragen, die Kunden zu dieser Seite stellen, jeweils mit kurzer Antwort. Der Shop zeigt sie unter dem Inhalt und meldet sie Google und KI-Suchmaschinen als FAQ.",
        "„Speichern“ tippen – der Shop zeigt es sofort.",
        "Befunde zu Text und Bildern (z. B. „Wenig Text“, „Bilder ohne Alt-Text“) führen zum Artikel oder zur Seite, wo du sie behebst.",
      ],
      tips: [
        "Jede Seite bekommt ihr eigenes Hauptkeyword – vergibst du dasselbe mehrfach, meldet die Prüfung „Hauptkeyword mehrfach vergeben“.",
        "Leere Felder bedeuten automatisch: Titel „Name · Shop“, Beschreibung aus dem Anfang der Artikelbeschreibung bzw. dem Auszug der Seite.",
        "Ein eigener Titel steht ohne „· Shop“ in Google – den Shopnamen schreibst du bei Bedarf selbst dazu.",
        "Viele Artikel auf einmal: Über die REST-API (seo_title, seo_description, seo_keyword) oder die Verbindung mit Claude lassen sich Titel, Beschreibung und Hauptkeyword je Artikelnummer setzen.",
        "Claude kann mit einem API-Schlüssel mit dem Recht „shop:design“ für jede Seite Titel, Beschreibung, Hauptkeyword und häufige Fragen lesen und eintragen (Werkzeuge wawisys_seo_read und wawisys_seo_update) – z. B. „Schreib für alle Artikel ohne FAQ drei häufige Fragen“.",
        "KI-Suchmaschinen: Unten unter „KI-Suchmaschinen (GEO)“ sperrst oder erlaubst du Crawler wie GPTBot, ClaudeBot und PerplexityBot im robots.txt. Google und Bing bleiben davon unberührt. Die Datei /llms.txt mit den wichtigsten Seiten erstellt der Shop selbst.",
        "Bestätigungs-Tags: Unter „Bestätigungs-Tags“ den Code von Google Search Console, Meta, Bing oder Pinterest eintragen – oder den ganzen Meta-Tag einfügen. Der Shop schreibt ihn in jede Seite, auch vor dem Livegang; danach bei der Plattform „Bestätigen“ klicken.",
        "Gute Fragen sind echte Kundenfragen: aus E-Mails, Bewertungen, Fragen zum Artikel oder aus „Ähnliche Fragen“ bei Google. Antworten nur mit Aussagen, die stimmen.",
        "Die Grenzen (Titel ca. 580 px, Beschreibung ca. 1000 px, mindestens 20 bzw. 70 Zeichen) sind Richtwerte, wie Google abschneidet.",
      ],
      href: "/seo",
      keywords:
        "seo geo google suchmaschine titel meta description beschreibung snippet alt text onpage ranking faq häufige fragen ki chatgpt perplexity llms.txt crawler robots search console bestätigung verifizierung domain meta tag bing pinterest facebook",
    },
    {
      title: "KI Automat: Übersicht, Termin und eigenes Banner",
      text: "Die Übersicht des KI Automat zeigt in drei Spalten, was jetzt live ist, was geplant ist und was zuletzt lief – jeweils mit Artikelbild, Preis und Termin. Start und Ende legst du je Angebot selbst fest, und statt des erzeugten Banners kannst du ein fertiges hochladen.",
      steps: [
        "Unter „KI Automat“ → „Übersicht“ tippst du ein Angebot an. Es öffnet sich mit Vorschlag, Texten, Freigabe und Ergebnis.",
        "Termin ändern: beim Angebot unter „Termin“ „Live ab“ (Datum und Uhrzeit) und „Endet am“ wählen und „Termin speichern“ tippen. Das geht, solange es noch nicht live ist – höchstens 6 Wochen im Voraus und höchstens 4 Wochen lang.",
        "Fertiges Banner: unter „KI Automat“ → „Banner“ beim Angebot unter „Fertiges Banner“ ein Bild hochladen oder aus den Medien wählen, den Alternativtext eintragen (was auf dem Banner steht) und „Fertiges Banner verwenden“ tippen. Das geht auch, bevor das Angebot live ist. Am schnellsten: in der Übersicht in der Kachel des Angebots „Banner hochladen“ tippen – das springt direkt dorthin.",
        "Fehlt „Fertiges Banner“, gibt es noch kein Angebot – leg eins mit „Angebot selbst anlegen“ an, starte einen Testlauf oder warte auf den nächsten Lauf. Oder deine Rolle darf den KI Automat nur freigeben, nicht einrichten.",
        "Oben in der Übersicht steht in einer Zeile, was gerade los ist, mit genau einem passenden Knopf: freigeben, fortsetzen oder ein Angebot selbst anlegen. „Alles anhalten“ steht nur da, wenn ein Angebot live oder geplant ist. Wochenplan und Testlauf findest du unter „So arbeitet der Automat“.",
        "„Wieder das erzeugte Banner“ nimmt das fertige Banner zurück; das Bild bleibt in den Medien.",
      ],
      tips: [
        "Ohne eigenen Termin gilt der Wochenplan aus den Einstellungen. Ein verschobenes Angebot verfällt nicht am Wochenwechsel, sondern erst nach seinem Ende.",
        "Beim MHD-Angebot reicht das Ende höchstens bis zum letzten Verkaufstag der Charge. Die Angebotsmail geht im selben Abstand zum Start raus wie im Wochenplan (Vorgabe zwei Stunden).",
        "Der Wochenlauf nimmt keine Charge und keinen Artikel, die schon in einem verschobenen Angebot stecken.",
        "Ein fertiges Banner zeigt der Shop so, wie es ist – Preis und Rabatt im Bild hältst du selbst aktuell. Für Mail und Social setzt wawisys es ohne Beschnitt in die drei Formate. Breite Bilder (etwa 1920 × 800) passen am besten.",
      ],
      href: "/automat",
      keywords:
        "ki automat übersicht kampagne angebot geplant live termin datum start ende verschieben planen eigenes banner fertiges banner hochladen canva medien alternativtext",
    },
    {
      title: "KI Automat: Angebot selbst anlegen",
      text: "Ohne Vorschlag des Automaten legst du ein Angebot selbst an: eine MHD-Charge mit festem Rabatt oder einen Restposten, dazu Start und Ende. Es ist gleich freigegeben, geht zur Startzeit live und klappt auch, wenn der Automat aus ist.",
      steps: [
        "Unter „KI Automat“ → „Übersicht“ oben „Angebot selbst anlegen“ tippen.",
        "MHD-Charge: die Charge wählen (sortiert nach MHD), den Rabatt in % (5 bis 90), „Live ab“ mit Uhrzeit und „Endet am“ eintragen und „Angebot anlegen“ tippen.",
        "Restposten: den Artikel über Titel, SKU oder EAN suchen, wählen und genauso Rabatt und Termin eintragen.",
        "Danach öffnet sich der Reiter „Banner“ beim neuen Angebot – dort lädst du gleich ein fertiges Banner hoch, sonst nimmt der Shop die Vorlage.",
      ],
      tips: [
        "Beim MHD-Angebot gilt der Rabatt fest bis zum Ende, ohne Rabattstufen, und das Ende reicht höchstens bis zum letzten Verkaufstag der Charge.",
        "Beim Restposten sinkt der Preis zum Start dauerhaft, gerechnet vom niedrigsten Preis der letzten 30 Tage; Banner und Angebotsmail laufen bis zum Ende.",
        "Befristete Rabatte, nach denen wieder der normale Preis gilt, legst du unter „Rabatte“ → „Rabattaktionen“ an – siehe „Befristeter Rabatt für jeden Artikel“ und „Rabattaktion auf mehrere Artikel“.",
        "Die Texte sind die Standardtexte. Eine Charge oder ein Artikel, der schon in einem offenen Angebot steckt, geht nicht doppelt; der Wochenlauf lässt ihn ebenfalls aus.",
        "Ist der Automat angehalten, geht kein Angebot – erst „Fortsetzen“.",
      ],
      href: "/automat/neu",
      keywords:
        "ki automat angebot selbst anlegen eigenes angebot manuell von hand rabatt prozent charge mhd restposten start ende termin aktion",
    },
    {
      title: "Befristeter Rabatt für jeden Artikel",
      text: "Ein Artikel ist für eine Zeit günstiger – mit Start, Ende, Banner und Angebotsmail. Danach gilt von selbst wieder der normale Preis, du musst nichts zurückstellen. Der Rabatt gilt im eigenen Shop, auf Wunsch auch bei eBay, Amazon und OTTO.",
      steps: [
        "Am Artikel unter „Befristeter Rabatt“ auf „Befristeten Rabatt anlegen“ tippen – oder unter „Rabatte“ → „Rabattaktionen“ → „Neue Rabattaktion“ den Artikel suchen.",
        "Rabatt in % (5 bis 90), „Live ab“ mit Uhrzeit und „Endet am“ eintragen und „Rabatt anlegen“ tippen. Der letzte Tag zählt ganz mit, um Mitternacht ist der Rabatt vorbei.",
        "Danach öffnet sich die Seite der Aktion – dort lädst du bei Bedarf ein fertiges Banner hoch.",
        "Vorzeitig aufhören: den Rabatt unter „Rabatte“ → „Rabattaktionen“ öffnen und „Rabatt jetzt beenden“ tippen. „Alles anhalten“ im KI Automat beendet ihn ebenfalls sofort.",
      ],
      tips: [
        "Der Rabatt gilt für alle Varianten und rechnet sich vom niedrigsten Preis der letzten 30 Tage (Preisangabenverordnung § 11). Der Shop nennt diesen Preis, das Enddatum und zeigt „−20 %“ an Artikelseite und Kachel.",
        "Frühere Rabatte zählen beim nächsten Mal 30 Tage lang als niedrigster Preis mit – ein zweiter Rabatt kurz danach wird also vom Rabattpreis gerechnet.",
        "Der normale Preis bleibt dabei stehen. Google Shopping bekommt den Rabattpreis mit Zeitraum (sale_price), damit Feed und Shop zusammenpassen.",
        "eBay, Amazon und OTTO: unter Einstellungen → Marktplätze je Marktplatz „Befristete Rabatte auch zu … übertragen“ anhaken. Start und Ende kommen dort mit dem nächsten Abgleich an, also bis zu fünf Minuten später. Hat ein Angebot einen eigenen Preis, sinkt er um denselben Prozentsatz. Ohne Haken bleibt der normale Preis.",
        "Abos, Angebote je Charge und Staffel- oder Gruppenpreise rechnen nicht zusätzlich obendrauf: beim Einmalkauf gilt der niedrigste Preis.",
        "Läuft ein Rabatt, wird der Artikel nicht gleichzeitig als Restposten dauerhaft gesenkt.",
      ],
      href: "/kunden/rabattcodes/aktionen",
      keywords:
        "befristeter rabatt aktion sale angebot zeitlich begrenzt prozent reduziert sonderangebot preis senken start ende alter preis zurück niedrigster preis 30 tage pangv streichpreis",
    },
    {
      title: "Rabattaktion auf mehrere Artikel",
      text: "Ein befristeter Rabatt auf eine ganze Kategorie, eine Marke oder ausgewählte Artikel – mit einem gemeinsamen Banner („20 % auf Kekse“), einer Angebotsmail und einer Aktionsseite im Shop, die genau die reduzierten Artikel zeigt. Danach gelten von selbst wieder die normalen Preise.",
      steps: [
        "Kategorie oder Marke: unter „Rabatte“ → „Rabattaktionen“ → „Neue Rabattaktion“ bei „Rabattaktion auf mehrere Artikel“ auswählen.",
        "Einzelne Artikel: unter „Artikel“ ankreuzen (bis zu 100) und „Befristeter Rabatt“ tippen. Das Formular zeigt, wie viele dabei sind und warum andere fehlen.",
        "Auf Wunsch einen Namen eintragen – er steht im Banner hinter „20 % auf …“. Dann Rabatt in % (5 bis 90), „Live ab“ mit Uhrzeit und „Endet am“ eintragen und „Aktion anlegen“ tippen.",
        "Vorzeitig aufhören: die Aktion unter „Rabatte“ → „Rabattaktionen“ öffnen und „Aktion jetzt beenden“ tippen. Das beendet alle Rabatte der Aktion; „Alles anhalten“ im KI Automat ebenso.",
      ],
      tips: [
        "Die Artikel stehen beim Anlegen fest. Was später in die Kategorie kommt, ist nicht dabei.",
        "Nicht dabei sind Artikel ohne Bestand, nur für Mitglieder, nur im Abo oder mit einem anderen offenen Angebot. Zum Start prüft wawisys das noch einmal; was dann fehlt, steht im Protokoll.",
        "Jeder Artikel rechnet einzeln vom niedrigsten Preis seiner letzten 30 Tage. Rabattpreis, Enddatum und dieser Preis stehen am Artikel, das Banner nennt nur den Rabatt.",
        "Die Aktionsseite ist nicht für Suchmaschinen gedacht, weil es sie nur auf Zeit gibt. Nach dem Ende steht dort, dass die Aktion beendet ist.",
        "Bannerbild und Prüfung der Shopseite nehmen einen Artikel der Aktion, am liebsten einen mit Bild. Ist er ausverkauft, übernimmt ein anderer.",
      ],
      href: "/kunden/rabattcodes/aktionen",
      keywords:
        "rabattaktion aktion sale rabatt kategorie marke mehrere artikel viele artikel auswahl ankreuzen sammelaktion aktionsseite banner befristet prozent",
    },
    {
      title: "KI Automat: automatisch nachbestellen",
      text: "Erreicht ein Artikel seinen Mindestbestand, bestellt wawisys eine feste Menge per Mail beim Lieferanten – erst nach deiner Freigabe oder sofort.",
      steps: [
        "Beim Lieferanten unter „Einkauf“ → „Lieferanten“ die „E-Mail für Bestellungen“ eintragen.",
        "Unter „KI Automat“ → „Nachbestellen“ einen Artikel suchen und „Regel anlegen“ tippen. Das geht auch im Lager beim Artikel unter „Einkauf“.",
        "„Mindestbestand“, „Bestellmenge“ und „Lieferant“ eintragen und wählen: „Erst freigeben“ oder „Sofort senden“.",
        "Oben „Nachbestellen“ auf „An“ stellen und die Uhrzeit wählen. Geprüft wird einmal am Tag; „Jetzt prüfen“ geht jederzeit.",
        "Wartet eine Bestellung, bekommst du eine Mail. Mit „Freigeben und senden“ geht sie mit PDF an den Lieferanten, du bekommst eine Kopie.",
      ],
      tips: [
        "Artikel desselben Lieferanten kommen zusammen in eine Bestellung. Regeln mit anderer Adresse oder anderer Freigabe bekommen eine eigene.",
        "Solange für einen Artikel eine Bestellung offen ist, auch eine von Hand angelegte, folgt keine zweite.",
        "Mailvorlage: unter „Mailvorlage“ Betreff und Text mit Platzhaltern wie {{positionen}} ändern, für alle oder je Lieferant.",
        "Schaltest du nach der gewählten Uhrzeit ein, läuft die erste Prüfung am nächsten Tag.",
        "Geht eine Mail nicht raus, bleibt die Bestellung als Entwurf stehen und du bekommst eine Nachricht.",
        "„Alles anhalten“ im KI Automat stoppt auch das Nachbestellen. Ein- und ausschalten darf nur der Inhaber.",
        "Inaktive Artikel bestellt wawisys nicht nach.",
      ],
      href: "/automat/nachbestellen",
      keywords:
        "nachbestellen automatisch bestellen mindestbestand meldebestand lieferant bestellmail vorlage feste menge nachschub",
    },
    {
      title: "Restposten im KI Automat",
      text: "Jede Woche bewirbt der KI Automat neben dem MHD-Angebot einen Restposten: einen Artikel mit Haken oder einen Ladenhüter, den er selbst findet. Der Preis sinkt dauerhaft, Banner und Angebotsmail laufen eine Woche.",
      steps: [
        "Unter „KI Automat“ → „Restposten“ siehst du, was als Nächstes drankommt – mit Grund, z. B. „seit 143 Tagen kein Verkauf“ oder „Bestand reicht 11 Monate“, und dem gebundenen Geld.",
        "Einen Artikel gezielt abverkaufen: ihn öffnen, unten bei „KI Automat“ den Haken „Restbestand für KI Automat“ setzen, den Rabatt in % eintragen und „Speichern“ tippen. Artikel mit Haken kommen vor den Ladenhütern.",
        "Was nie Restposten werden soll (Saisonware, Ersatzteile mit langer Lagerzeit): beim Artikel „Nie als Restposten“ anhaken oder unter „Restposten“ „Nie als Restposten“ tippen.",
        "Unter „KI Automat“ → „Einstellungen“ → „Restposten“ stellst du ein, ab wann ein Artikel als Ladenhüter gilt (Vorgabe: 90 Tage ohne Verkauf oder Bestand für mehr als 6 Monate) und welchen Rabatt er bekommt (Vorgabe 30 %). „Ladenhüter selbst finden“ schaltet die Suche ab; dann zählen nur Artikel mit Haken.",
        "Je nach Modus gibst du den Vorschlag frei. Zur Live-Zeit sinkt der Preis aller Varianten dauerhaft; danach bleibt der neue Preis.",
      ],
      tips: [
        "MHD-Angebot und Restposten laufen in derselben Woche nebeneinander: Die Startseite zeigt beide Banner untereinander, und die Angebotsmail nennt beide – es bleibt bei einer Mail je Woche.",
        "Ladenhüter mit dem meisten gebundenen Geld kommen zuerst: Bestand × Einkaufspreis vom Hauptlieferanten, ohne Einkaufspreis Bestand × Verkaufspreis.",
        "Neue Artikel, die noch keine 90 Tage im Lager liegen, gelten nie als Ladenhüter. Abo-Lieferungen zählen als Abverkauf.",
        "Der Rabatt rechnet sich vom niedrigsten Preis der letzten 30 Tage, und der Shop nennt diesen Preis dazu – so verlangt es die Preisangabenverordnung für Preissenkungen.",
        "Der Automat senkt je Artikel nur einmal. Er braucht ein Artikelbild und Bestand. Scheitert die Prüfung der Shopseite, gilt der alte Preis wieder.",
        "Mit nur noch einem KI-Lauf im Monat bekommt das MHD-Angebot den KI-Text, der Restposten den Standardtext.",
        "Artikel mit Haken bekommen keine Preisvorschläge unter „KI Automat → Preise“.",
      ],
      href: "/automat/restposten",
      keywords:
        "restbestand restposten abverkauf preissenkung rabatt ki automat angebot banner angebotsmail ladenhüter langsamdreher lagerhüter überbestand reichweite nie als restposten",
    },
    {
      title: "Rechtstexte",
      text: "Impressum, AGB, Widerrufsbelehrung und Datenschutzerklärung für den Shop.",
      steps: [
        "Unter Einstellungen → „Rechtstexte“ das Impressum prüfen: Es kommt aus dem Firmenprofil, Ergänzungen wie Registergericht trägst du darunter ein.",
        "Bei „AGB“ und „Datenschutzerklärung“ deinen Text einfügen und „Speichern“ tippen.",
        "Bei „Widerrufsbelehrung“ „Gesetzliches Muster einsetzen“ tippen, prüfen und speichern.",
        "„Versand & Zahlung“ entsteht automatisch aus Versand und Zahlung.",
        "Die EU-Mitteilung zur gesetzlichen Gewährleistung zeigt der Shop von selbst: an jedem Artikel mit Versand, in der Kasse, in der Fußzeile und als Anhang der Bestellbestätigung.",
      ],
      tips: [
        "Ohne AGB, Widerrufsbelehrung und Datenschutzerklärung (je mindestens 200 Zeichen) lässt sich der Shop nicht eröffnen.",
        "wawisys liefert keine Rechtsberatung – lass die Texte prüfen oder nutze einen Rechtstexte-Dienst.",
        "Unter „Was der Shop technisch tut“ steht, was in die Datenschutzerklärung gehört; den Absatz zu wawisys gibt es unter „Rechtliches mit wawisys“.",
      ],
      href: "/einstellungen/rechtstexte",
      keywords:
        "impressum agb widerruf datenschutz recht gewährleistung gewährleistungslabel eu label",
    },
    {
      title: "Versand",
      text: "Versandzonen mit Pauschale und Schwelle für kostenlosen Versand, eigener Preis für Abo-Lieferungen.",
      steps: [
        "Unter Einstellungen → „Versand“ bei „Neue Zone“ einen „Name“ eintragen, z. B. Deutschland.",
        "Unter „Länder“ die Länder der Zone anhaken.",
        "„Versandkosten €“, optional „Kostenlos ab €“ und die „Lieferzeit“ eintragen.",
        "Bei eingeschalteten Abos optional „Versand im Abo €“ angeben.",
        "„Zone anlegen“ tippen.",
      ],
      tips: [
        "Jedes Land kann nur in einer Zone stehen; in Länder ohne Zone wird nicht versendet.",
        "Mindestens eine Zone ist Pflicht für die Eröffnung; daraus entsteht die Seite „Versand & Zahlung“. Die Lieferzeit steht im Shop beim Artikel.",
        "„Versand im Abo €“ gilt je Abo-Lieferung ohne Schwelle; leer = wie die normalen Versandkosten.",
        "Versandetiketten: In Sendcloud (kostenloser Tarif genügt) unter Einstellungen → Integrationen → Sendcloud API Schlüssel anlegen, hier bei „Versandetiketten mit Sendcloud“ Public und Secret Key eintragen und „Mit Sendcloud verbinden“ tippen.",
        "Danach Absender, Etikettformat (A4 oder A6 für Etikettendrucker), Verpackungs- und Standardgewicht festlegen und je Zone die „Versandart für Etiketten“ wählen, z. B. DHL Paket.",
        "Das Gewicht je Variante trägst du im Artikel ein („Gewicht g“) oder per Import (Gramm oder kg). Ohne Gewicht zählt das Standardgewicht.",
        "DHL direkt (ohne Sendcloud): bei „DHL Geschäftskunden direkt“ den Systembenutzer aus dem DHL-Geschäftskundenportal, das Passwort und die Abrechnungsnummern (14 Zeichen, aus deinem Vertrag) für DHL Paket, Kleinpaket und Paket International eintragen. wawisys prüft alles sofort bei DHL, ohne etwas anzulegen. Mit „Testmodus“ probierst du es kostenlos in der DHL-Sandbox aus.",
      ],
      href: "/einstellungen/versand",
      keywords:
        "versandkosten zone land kostenlos lieferzeit etikett versandetikett sendcloud dhl dpd hermes gls ups gewicht geschäftskunden abrechnungsnummer ekp kleinpaket",
    },
    {
      title: "Bei eBay verkaufen",
      text: "Artikel aus wawisys bei eBay.de einstellen. Ein Bestand für Shop und eBay, eBay-Bestellungen kommen automatisch herein.",
      steps: [
        "Unter Einstellungen → „Marktplätze (eBay, Amazon, OTTO)“ „Mit eBay verbinden“ tippen, bei eBay anmelden und zustimmen.",
        "Versand, Zahlung und Rücknahme wählen – das sind deine Geschäftsrichtlinien bei eBay – und „Speichern“ tippen.",
        "Im Artikel „Bei eBay verkaufen“ tippen, eine Kategorie wählen, Preis (leer = Shop-Preis) und Merkmale wie „Marke: …“ eintragen. Hat der Artikel mehrere Varianten, wird er ein Angebot mit Auswahl: dort die Varianten anhaken und je Variante einen Preis eintragen.",
        "„Bei eBay einstellen“ tippen. Fehlt eBay noch etwas, steht es direkt darüber.",
      ],
      tips: [
        "Alle fünf Minuten gleicht wawisys ab: Bestand und Preis zu eBay, bezahlte eBay-Bestellungen als Bestellung mit dem Zeichen „eBay“ zu dir, beim Versand die Sendungsnummer zurück zu eBay.",
        "Titel, Beschreibung, Bilder und EAN kommen aus dem Artikel. Änderst du sie, tippe im Artikel unter „eBay“ auf „Bei eBay aktualisieren“.",
        "Laufen Varianten noch als Einzelangebote, stellt „Als Gruppe neu einstellen“ sie auf ein Angebot mit Auswahl um. Beobachter und Verkaufszahlen der alten Angebote gehen dabei verloren.",
        "Stornos und Erstattungen erledigst du bei eBay; ein Storno vor dem Versand übernimmt wawisys beim nächsten Abgleich und bucht den Bestand zurück.",
        "Den Versandort bei eBay legt wawisys aus der Firmenadresse an – dafür braucht sie Straße, PLZ, Ort und Telefon.",
        "Für die eigene Installation: Der Betreiber trägt den Schlüsselsatz aus dem eBay Developers Program ein (docs/MARKTPLAETZE.md).",
      ],
      href: "/einstellungen/marktplaetze",
      keywords: "ebay marktplatz marktplätze kanal angebot einstellen kategorie merkmale abgleich",
    },
    {
      title: "Bei Amazon verkaufen",
      text: "Angebote zu Produkten, die es bei Amazon.de schon gibt. Ein Bestand für Shop und Amazon, Amazon-Bestellungen kommen automatisch herein.",
      steps: [
        "Unter Einstellungen → „Marktplätze (eBay, Amazon, OTTO)“ „Mit Amazon verbinden“ tippen, in Seller Central anmelden und wawisys freigeben.",
        "Im Artikel „Bei Amazon verkaufen“ tippen. wawisys sucht das Amazon-Produkt über die EAN und trägt die ASIN ein; ohne Treffer trägst du sie selbst ein.",
        "Preis eintragen (leer = Shop-Preis) und „Bei Amazon einstellen“ tippen. Lehnt Amazon ab, steht der Grund direkt darüber.",
      ],
      tips: [
        "Texte und Bilder kommen bei Amazon vom vorhandenen Produkt. wawisys überträgt Zustand „neu“, Preis und Bestand.",
        "Alle fünf Minuten gleicht wawisys ab: Bestand und Preis zu Amazon, bezahlte Bestellungen mit dem Zeichen „Amazon“ zu dir, beim Versand die Sendungsnummer zurück zu Amazon.",
        "Amazon verlangt beim Versand eine Sendungsnummer. Ohne Nummer bestätigst du den Versand selbst in Seller Central; die Bestellung sagt es dir in der Notiz.",
        "Käuferdaten von Amazon nutzt wawisys nur für die Bestellung: Es entsteht kein Kundenkonto, Rechnung und Versandmail gehen an Amazons Weiterleitungsadresse.",
        "Stornos und Erstattungen erledigst du in Seller Central; ein Storno vor dem Versand übernimmt wawisys beim nächsten Abgleich.",
        "Amazon verlangt, die Freigabe einmal im Jahr zu erneuern – die Einstellungsseite erinnert dich vorher.",
        "Für die eigene Installation: Der Betreiber trägt die App aus dem Solution Provider Portal von Amazon ein (docs/MARKTPLAETZE.md).",
      ],
      href: "/einstellungen/marktplaetze",
      keywords: "amazon marktplatz marktplätze seller central asin ean angebot abgleich",
    },
    {
      title: "Bei OTTO verkaufen",
      text: "Artikel aus wawisys bei OTTO Market einstellen. Ein Bestand für Shop und OTTO, OTTO-Bestellungen kommen automatisch herein.",
      steps: [
        "Unter Einstellungen → „Marktplätze (eBay, Amazon, OTTO)“ „Mit OTTO verbinden“ tippen, die wawisys-App in OTTO Partner Connect installieren und dich bei OTTO anmelden. Ist die App schon installiert, „App schon installiert – anmelden“ tippen.",
        "Versandprofil wählen und die Angaben zur Produktsicherheit prüfen – vorbefüllt mit deiner Firma, dazu eine E-Mail oder Website – und „Speichern“ tippen.",
        "Im Artikel „Bei OTTO verkaufen“ tippen, OTTO-Kategorie und Marke suchen und wählen, die Merkmale der Kategorie ausfüllen und den Preis eintragen (leer = Shop-Preis).",
        "„Bei OTTO einstellen“ tippen. OTTO prüft die Daten; was OTTO ablehnt, steht mit Grund an der Variante.",
      ],
      tips: [
        "OTTO baut die Produktseite aus deinen Daten: Titel, Beschreibung und Bilder kommen aus dem Artikel. Jede Variante braucht eine EAN, Bilder gehen als JPG an OTTO.",
        "Optionen wie Farbe oder Größe gehen je Variante als Merkmal mit; im Formular fehlen sie deshalb.",
        "Stellt jemand anderes den Artikel her, trägst du ihn im Artikel unter „Anderer Hersteller“ ein – sonst nennt OTTO deine Firma.",
        "Alle fünf Minuten gleicht wawisys ab: Bestand und Preis zu OTTO, bezahlte Bestellungen mit dem Zeichen „OTTO“ zu dir, beim Versand Sendungs- und Retouren-Sendungsnummer zurück zu OTTO.",
        "OTTO verlangt beim Paketversand auch die Retouren-Sendungsnummer vom beiliegenden Rücksendeetikett (DHL, Hermes oder GLS). Fehlt sie, meldest du den Versand selbst in OTTO Partner Connect; die Bestellung sagt es dir in der Notiz.",
        "Käuferdaten von OTTO nutzt wawisys nur für die Bestellung: Es entsteht kein Kundenkonto.",
        "Stornos und Erstattungen erledigst du in OTTO Partner Connect; ein Storno vor dem Versand übernimmt wawisys beim nächsten Abgleich.",
        "„Bei OTTO abschalten“ nimmt eine Variante aus dem Verkauf, „Wieder anbieten“ stellt sie zurück – löschen kann man bei OTTO nicht.",
        "Für die eigene Installation: Der Betreiber trägt die App aus OTTO Partner Connect ein (docs/MARKTPLAETZE.md).",
      ],
      href: "/einstellungen/marktplaetze",
      keywords:
        "otto otto market marktplatz marktplätze partner connect kategorie marke merkmale gpsr produktsicherheit retoure abgleich",
    },
    {
      title: "Buchhaltung (DATEV)",
      text: "Rechnungen als DATEV-Buchungsstapel für den Steuerberater herunterladen, auf Wunsch mit allen Rechnungs-PDFs als ZIP.",
      steps: [
        "Unter Einstellungen → „Buchhaltung (DATEV)“ Berater- und Mandantennummer vom Steuerberater eintragen.",
        "Kontenrahmen (SKR03 oder SKR04) wählen – die Erlöskonten werden vorgeschlagen – und „Speichern“ tippen.",
        "Zeitraum wählen (vorgewählt ist der Vormonat) und „DATEV-Buchungsstapel (CSV)“ oder „Mit Rechnungs-PDFs (ZIP)“ tippen.",
        "Die Datei an den Steuerberater schicken oder in DATEV Rechnungswesen über „Buchungsstapel importieren“ einlesen.",
      ],
      tips: [
        "Je Rechnung und Steuersatz entsteht eine Buchung brutto vom Debitor an das Erlöskonto; Belegfeld 1 ist die Rechnungsnummer. Die Erlöskonten sind Automatikkonten, DATEV rechnet die Umsatzsteuer selbst heraus.",
        "Standard ist ein Sammeldebitor (10000). Mit „Kundennummer als Debitor“ bekommt jeder Kunde mit Kundenkonto sein eigenes Debitorenkonto.",
        "Ein Stapel darf nicht über das Wirtschaftsjahr hinausgehen. Testrechnungen sind nie dabei.",
        "Gutschriften aus Rücksendungen stehen mit im Stapel: als Haben-Buchung mit positivem Betrag, Belegfeld 1 ist die Gutschriftnummer, im Buchungstext steht die Rechnung. Im ZIP liegen sie unter „Gutschriften“.",
        "Stornos vor dem Versand stehen nicht im Stapel – dafür gibt es keine Rechnung.",
      ],
      href: "/einstellungen/buchhaltung",
      keywords:
        "datev steuerberater buchhaltung export buchungsstapel extf skr03 skr04 erlöskonto debitor beraternummer mandantennummer finanzamt belege zip",
    },
    {
      title: "Zahlung",
      text: "Zahlarten in der Kasse über Mollie verbinden, dazu Vorkasse per Überweisung; das Geld geht direkt an dich.",
      steps: [
        "Unter Einstellungen → „Zahlung“ „Mit Mollie verbinden“ tippen, bei Mollie anmelden und freigeben.",
        "Die Zahlarten im Mollie-Dashboard einschalten.",
        "Für Vorkasse „Firmenprofil öffnen“ tippen und eine IBAN eintragen.",
        "Entwickler können stattdessen einen API-Schlüssel von Mollie eintragen.",
      ],
      tips: [
        "Bis Mollie dein Konto für echtes Geld freigeschaltet hat, laufen nur Testzahlungen; die Freigabe erscheint hier automatisch.",
        "Vorkasse ist aktiv, sobald im Firmenprofil eine IBAN steht.",
        "Zahlungserinnerungen: Unter „Vorkasse per Überweisung“ einschalten und die Fristen festlegen (Standard: Erinnerung nach 7, letzte nach 14, Storno nach 21 Tagen). Leere Felder schalten die letzte Erinnerung bzw. das Storno ab. Beim Storno geht der Bestand zurück, und du bekommst eine Mail.",
        "Kauf auf Rechnung: Unter „Kauf auf Rechnung“ einschalten und das Zahlungsziel festlegen (Standard 14 Tage ab Versand). Angeboten wird die Zahlart nur Kunden, die du freigibst. Im Mahnwesen wählst du 1 bis 3 Stufen, wann die gebührenfreie Zahlungserinnerung kommt, die Frist je Mahnung und die Mahngebühr; „Überfällige Rechnungen automatisch mahnen“ lässt das stündlich laufen.",
        "Verzugszinsen: Unter „Kauf auf Rechnung“ → „Verzugszinsen berechnen“ anhaken und den aktuellen Basiszinssatz der Bundesbank eintragen (ändert sich zum 1.1. und 1.7.). Zinsen laufen ab dem Tag nach der Zahlungserinnerung auf den offenen Rechnungsbetrag: Basiszins + 5 Prozentpunkte, bei Rechnungsanschrift mit Firma + 9. Mahnungen weisen sie aus; wie Mahngebühren ohne Umsatzsteuer.",
        "Zahlungsanbieter verbinden und trennen darf nur der Inhaber.",
      ],
      href: "/einstellungen/zahlung",
      keywords:
        "mollie kasse karte zahlart vorkasse überweisung mahnung mahnwesen zahlungserinnerung erinnerung kauf auf rechnung rechnungskauf zahlungsziel mahngebühr mahnstufe verzugszinsen zinsen basiszinssatz teilzahlung",
    },
    {
      title: "Domains",
      text: "Eigene Domain verbinden; das Zertifikat kommt automatisch. Erreichbar bleibt der Shop immer unter seiner wawisys-Adresse.",
      steps: [
        "Unter Einstellungen → „Domains“ bei „Domain“ z. B. deine-firma.de eintragen und „Domain verbinden“ tippen.",
        "Bei deinem Domain-Anbieter die drei angezeigten Einträge anlegen: einen A-Eintrag und zwei TXT-Einträge.",
        "Warten oder „Jetzt prüfen“ tippen – geprüft wird alle 5 Minuten, danach folgt das Zertifikat.",
        "Ist die Domain aktiv, „Als Hauptadresse“ tippen; die anderen Adressen leiten dann dorthin weiter.",
      ],
      tips: [
        "Keinen CNAME verwenden und einen vorhandenen AAAA-Eintrag für den Namen entfernen. Bei deine-firma.de kommt www automatisch dazu.",
        "Ohne Nachweis wird der Eintrag nach 24 Stunden entfernt; höchstens 5 Domains je Shop.",
        "Die eigene Domain ist in jedem Tarif enthalten.",
      ],
      href: "/einstellungen/domains",
      keywords: "domain dns a-record txt ssl zertifikat adresse hauptadresse",
    },
    {
      title: "Umzug",
      text: "Aus einem anderen Shop oder einer Warenwirtschaft umziehen – mit Artikeln, Kunden, Seiten, Blog, Design und Weiterleitungen der alten Adressen.",
      steps: [
        "Unter Einstellungen → „Umzug (Shops und Warenwirtschaften)“ die bisherige Quelle wählen – oder den „Umzugs-Assistent“ starten.",
        "Bei „1. … verbinden“ einen Zugang mit Leserechten eintragen (die Seite erklärt, wo du ihn bekommst) und „Verbinden“ tippen.",
        "Unter „2. Einstellungen“ den Standard-Steuersatz und „Kunden übernehmen“ festlegen und „Einstellungen speichern“ tippen.",
        "Unter „3. Probelauf und Import“ erst „Probelauf“, dann „Import starten“ tippen.",
        "Am Umzugstag „Erneut abgleichen“ und danach unter Domains deine Domain verbinden.",
      ],
      tips: [
        "Der Import ist wiederholbar: Gleiche SKU wird aktualisiert, nichts doppelt angelegt; Kunden mit gleicher E-Mail bleiben unverändert.",
        "Alte Adressen leiten auf die neuen weiter, damit Suchmaschinen-Platzierungen erhalten bleiben.",
        "Seiten und Blog sowie das Design übernimmst du in den Karten „Seiten und Blog“ und „Design“; das bisherige Design übernehmen gibt es ab dem Tarif Shop.",
        "Aus weclapp und plentyONE kommen auf Wunsch auch Aufträge, Rechnungen und Gutschriften mit Original-PDF als Archiv mit: in der Karte „Aufträge und Rechnungen als Archiv“ den Zeitraum wählen (vorgewählt die letzten acht Jahre) und „Archiv übernehmen“ tippen. Am besten nach dem Kunden-Import, dann sind die Belege den Kunden zugeordnet.",
        "Stücklisten bzw. Bundles aus weclapp, plentyONE und Billbee werden Sets: Der Inhalt wird am Ende des Imports zugeordnet. Fehlt ein Inhalt (z. B. eine Dienstleistung), bleibt das Set leer und nicht bestellbar – der Bericht nennt es, den Inhalt ergänzt du am Artikel.",
      ],
      href: "/einstellungen/umzug",
      keywords: "umzug wechsel migration import weiterleitung archiv alte rechnungen aufträge",
    },
    {
      title: "Umzugs-Assistent",
      text: "Führt Schritt für Schritt vom alten System bis zur eigenen Domain.",
      steps: [
        "Unter Einstellungen → „Umzug“ beim „Umzugs-Assistent“ „Starten“ tippen.",
        "„System wählen“: Online-Shop oder Warenwirtschaft und den Anbieter, dann „Weiter“.",
        "Nacheinander „Verbinden“, „Probelauf“, „Design“ und „Import“ erledigen.",
        "Bei „Vorschau“ den Shop und die alten Adressen testen und „Alles geprüft“ tippen.",
        "„Abgleich am Umzugstag“ holt neue und geänderte Daten; zum Schluss bei „Domain und Eröffnung“ die Domain verbinden und den Shop eröffnen.",
      ],
      tips: [
        "Der Stand bleibt gespeichert – „Fortsetzen“ führt zum nächsten offenen Schritt. „Neu beginnen“ behält Verbindungen und übernommene Daten.",
        "Seiten und Blog lassen sich mit „Seiten und Blog nicht übernehmen“ überspringen.",
        "Claude sieht den Stand des Assistenten und kann Probelauf, Import und den Umzug von Seiten und Blog anstoßen – verbinden, Design wählen und die Vorschau bestätigen machst du selbst.",
      ],
      href: "/einstellungen/umzug/assistent",
      keywords: "assistent schritt für schritt",
    },
    {
      title: "Rechtliches mit wawisys",
      text: "AGB und Auftragsverarbeitungsvertrag zwischen dir und wawisys.",
      steps: [
        "Unter Einstellungen → „Rechtliches (AGB, AVV)“ den Stand von AGB und AVV ansehen; „Lesen“ öffnet den Text.",
        "Steht ein neuer Stand auf „Offen“, „Bestätigen“ tippen.",
        "„AVV als PDF mit deinen Firmendaten“ für deine Unterlagen herunterladen.",
        "Den „Baustein für die Datenschutzerklärung deines Shops“ kopieren und unter Rechtstexte in deine Datenschutzerklärung einfügen.",
      ],
      tips: [
        "Die Seite sieht nur der Inhaber – er ist Vertragspartner von wawisys.",
        "Änderungen kündigt wawisys mindestens 30 Tage vorher per E-Mail an. Wer im Auftrag mitarbeitet, steht unter „Unterauftragsverarbeiter“.",
      ],
      href: "/einstellungen/rechtliches",
      keywords: "avv auftragsverarbeitung vertrag dsgvo",
    },
  ],
};

const LINKS: HelpSection = {
  id: "anbindungen",
  title: "Anbindungen",
  intro: "wawisys mit anderen Systemen verbinden.",
  topics: [
    {
      title: "Claude",
      text: "wawisys im Chat bedienen: Artikel suchen und pflegen, Bestand, Bestellungen, Umzug, Shop-Design aus Figma. Claude darf nie mehr als du selbst.",
      ...CLAUDE_HELP,
      href: "/apps/claude",
      keywords: "ki mcp chat assistent figma konnektor kundengruppe händlerpreise",
    },
    {
      title: "Shopify, WooCommerce, Shopware 6",
      text: "Bisherige Shops nur lesend anbinden und umziehen.",
      steps: [
        "Unter Einstellungen → „Umzug (Shops und Warenwirtschaften)“ den Shop wählen.",
        "Im alten Shop einen Zugang nur mit Leserechten anlegen – Shopify: App im Dev Dashboard (Client-ID und Secret), WooCommerce: REST-API-Schlüssel, Shopware: Integration (Zugangs-ID und Sicherheitsschlüssel).",
        "Den Zugang eintragen und „Verbinden“ tippen.",
        "„Probelauf“ tippen, den Bericht prüfen, dann „Import starten“.",
      ],
      tips: [
        "wawisys liest nur – im alten Shop wird nichts geändert.",
        "Seiten, Blog und Design kommen über den Umzug mit; alte Adressen werden weitergeleitet.",
        "WooCommerce und Shopware müssen über https erreichbar sein.",
      ],
      href: "/einstellungen/umzug",
      keywords: "shopify woocommerce wordpress shopware",
    },
    {
      title: "plentyONE, weclapp, Billbee",
      text: "Warenwirtschaften nur lesend anbinden: Artikel, Bestand und Kunden übernehmen.",
      steps: [
        "Unter Einstellungen → „Umzug (Shops und Warenwirtschaften)“ die Warenwirtschaft wählen.",
        "Einen Lese-Zugang anlegen – plentyONE: REST-Benutzer (ab Vertrag Expand), weclapp: API-Token eines Benutzers mit Leserechten, Billbee: Benutzername und API-Passwort.",
        "Den Zugang eintragen und „Verbinden“ tippen.",
        "„Probelauf“ tippen, dann „Import starten“.",
      ],
      tips: [
        "Billbee kennt keine Varianten: Jede SKU wird ein eigener Artikel.",
        "Große Kataloge brauchen Zeit – plentyONE erlaubt 200 Abrufe je Minute, Billbee 2 je Sekunde.",
        "Ein neues weclapp-Token macht das alte dieses Benutzers ungültig.",
      ],
      href: "/einstellungen/umzug",
      keywords: "plenty weclapp billbee warenwirtschaft",
    },
    {
      title: "API-Schlüssel",
      text: "REST-Schnittstelle für eigene Skripte und Integrationen; jeder Schlüssel nur mit den nötigen Rechten.",
      steps: [
        "Unter Einstellungen → „API-Schlüssel“ bei „Neuer Schlüssel“ einen „Name“ eintragen, z. B. „Shopify-Import“.",
        "Nur die nötigen „Berechtigungen“ anhaken.",
        "„Schlüssel erstellen“ tippen und den Schlüssel sofort kopieren – er wird nur einmal angezeigt.",
        "Aufrufe gehen an /api/v1; die „API-Beschreibung (OpenAPI)“ beschreibt die Schnittstelle.",
        "„Widerrufen“ sperrt einen Schlüssel.",
      ],
      tips: [
        "Abos lesen und pausieren, fortsetzen, überspringen oder kündigen geht mit den Berechtigungen „Kundenabos lesen“ bzw. „Kundenabos pausieren, …“ – im Namen der Person, die den Schlüssel angelegt hat.",
        "REST-API und Schlüssel gibt es ab dem Tarif Shop; vorhandene Schlüssel ruhen sonst.",
        "Ein Schlüssel hat nie mehr Rechte als die Person, die ihn angelegt hat, und sieht nur die Daten dieser Firma.",
      ],
      href: "/einstellungen/api-schluessel",
      keywords: "api rest openapi schnittstelle token",
    },
    {
      title: "Eigene Apps",
      text: "Für Agenturen und Entwickler: das eigene Programm mit der Firma eines Kunden verbinden, ohne API-Schlüssel zu verschicken.",
      steps: [
        "Entwickler: Unter Apps → „Eigene Apps“ → „Neue App“ Name, „Weiterleitungs-Adresse“ und „Berechtigungen“ eintragen.",
        "Das Client-Geheimnis sofort kopieren – es wird nur einmal angezeigt.",
        "Den Installationslink an den Kunden schicken.",
        "Kunde: Link öffnen, Rechte und Ziel prüfen, „Verbinden“ tippen. Das dürfen Inhaber und Verwaltung.",
        "App mit eigener Oberfläche: Unter „Apps“ bei der Verbindung „Öffnen“ tippen. Am Rechner steht „Apps“ dann auch links im Menü, auf dem Handy unter „Einstellungen“.",
        "App mit Shop-Block, z. B. einer Größentabelle: Unter „Apps“ bei „Block im Shop“ den Platz auf der Artikelseite wählen und „Speichern“ tippen.",
        "Beenden: Unter Apps bei „Verbundene Apps von Entwicklern“ auf „Entfernen“ tippen. Der Zugang endet sofort.",
      ],
      tips: [
        "wawisys prüft eigene Apps nicht. Verbinde nur Apps von Entwicklern, die du kennst und beauftragt hast.",
        "Eine App gilt für die eigene Firma des Entwicklers und eine weitere.",
        "Sieht die App Kundendaten, braucht ihr einen Vertrag zur Auftragsverarbeitung.",
        "Die Seite einer App kommt von ihrem Entwickler, nicht von wawisys. Gib dort nie dein wawisys-Passwort ein.",
        "„Öffnen“ fehlt? Dann hat die App keine eigene Seite, oder deine Rolle hat nicht alle Rechte der App.",
        "Ein Shop-Block erscheint nicht sofort: Öffne den Artikel im Shop und lade ihn nach einigen Sekunden neu. Hat die App etwas geändert, tippe unter „Apps“ auf „Neu laden“.",
        "Hat der Shop-Block einen Knopf, lädt der Inhalt des Anbieters erst nach dem Tippen. Nenne den Anbieter in deiner Datenschutzerklärung.",
        "Ändert der Entwickler die Rechte, gelten sie erst, wenn du über den Link neu zustimmst.",
        "Eigene Apps gibt es ab dem Tarif Shop.",
      ],
      href: "/apps/eigene",
      keywords:
        "entwickler agentur integration oauth client installationslink app-seite oberfläche öffnen iframe shop-block größentabelle größenberater",
    },
    {
      title: "Webhooks",
      text: "Signierte Meldungen an deine Adresse, wenn sich Artikel, Bestand, Kunden, Bestellungen oder Abos ändern.",
      steps: [
        "Unter Einstellungen → „Webhooks“ bei „Neues Ziel“ die „Adresse (https)“ eintragen.",
        "Die „Ereignisse“ anhaken, z. B. „Neue Bestellung“ oder „Bestand gebucht“.",
        "„Ziel anlegen“ tippen und das Geheimnis sofort kopieren – es wird nur einmal angezeigt.",
        "Mit „Testmeldung senden“ prüfen; „Pausieren“ hält die Zustellung an.",
      ],
      tips: [
        "Die Signatur steht im Header X-Wawisys-Signature (HMAC-SHA256); damit prüft dein Empfänger die Meldung.",
        "Schlägt die Zustellung fehl, versucht wawisys es nach 1 Min., 5 Min., 30 Min., 2 Std. und 12 Std. erneut.",
        "Webhooks gibt es ab dem Tarif Shop.",
      ],
      href: "/einstellungen/webhooks",
      keywords: "webhook ereignis benachrichtigung signatur",
    },
    {
      title: "Mollie",
      text: "Zahlungen im Shop und Abbuchungen der Abos.",
      ...MOLLIE_HELP,
      href: "/einstellungen/zahlung",
      keywords: "zahlung lastschrift mandat",
    },
    {
      title: "PayPal",
      text: "Zahlungen im Shop direkt über dein PayPal-Geschäftskonto.",
      ...PAYPAL_HELP,
      href: "/einstellungen/zahlung",
      keywords: "zahlung paypal sandbox client-id",
    },
    {
      title: "Stripe",
      text: "Kreditkarte, Apple Pay und Google Pay über deinen Stripe-Account.",
      ...STRIPE_HELP,
      href: "/einstellungen/zahlung",
      keywords: "zahlung kreditkarte karte apple pay google pay",
    },
  ],
};

/** Schritte für die Umzugs-Apps aus dem Katalog */
const IMPORTER_HELP: HowTo = {
  steps: [
    "Unter Einstellungen → „Umzug (Shops und Warenwirtschaften)“ die Quelle wählen.",
    "Im alten System einen Zugang nur mit Leserechten anlegen; die Seite erklärt jeden Schritt.",
    "Den Zugang eintragen und „Verbinden“ tippen.",
    "„Probelauf“ tippen und den Bericht prüfen, dann „Import starten“.",
    "Bis zum Umzugstag mit „Erneut abgleichen“ aktualisieren.",
  ],
  tips: [
    "Der Abgleich aktualisiert per SKU, statt doppelt anzulegen; Kunden mit gleicher E-Mail bleiben unverändert.",
    "wawisys liest nur – im alten System wird nichts geändert.",
  ],
};

/** So geht's je App (nach App-ID); Apps mit Status „soon“ bekommen keine Schritte */
const APP_HELP: Record<string, HowTo> = {
  shopify: IMPORTER_HELP,
  woocommerce: IMPORTER_HELP,
  shopware: IMPORTER_HELP,
  plentyone: IMPORTER_HELP,
  weclapp: IMPORTER_HELP,
  billbee: IMPORTER_HELP,
  claude: CLAUDE_HELP,
  mollie: MOLLIE_HELP,
  paypal: PAYPAL_HELP,
  stripe: STRIPE_HELP,
  "cookie-banner": {
    steps: [
      "Unter „Apps“ „Cookie-Banner“ öffnen, „Installieren“ und „Erlauben und installieren“ tippen.",
      "Unter „Dienste“ die Kennungen eintragen, z. B. „Google-Tag-IDs (Analytics G-…, Ads AW-…)“, „Meta-Pixel-ID“ oder „TikTok-Pixel-ID“.",
      "Für Google-Ads-Conversions „Google-Ads-Conversion beim Kauf (AW-…/Label)“ ausfüllen: der Wert von „send_to“ aus Google Ads → Conversion-Aktion → Tag einrichten.",
      "Für den Google Tag Manager die Container-ID bei „Google-Tag-Manager-Container (GTM-…)“ eintragen und unter „Tag Manager gehört zu“ die Kategorie wählen (Standard: Werbe-Cookies).",
      "„Texte“ und „Aussehen“ anpassen; die „Vorschau“ zeigt das Ergebnis.",
      "„Banner im Shop zeigen“ anhaken und „Speichern“ tippen.",
      "Den Text unter „Für deine Datenschutzerklärung“ in deine Datenschutzerklärung unter Rechtstexte übernehmen.",
    ],
    tips: [
      "Der Banner erscheint erst, wenn ein Dienst eingetragen ist; die Dienste laden erst nach Einwilligung.",
      "Jede Entscheidung wird mit gekürzter IP protokolliert, „Protokoll als CSV“ lädt den Nachweis.",
      "„Erneut fragen“ zeigt allen Besuchern den Banner noch einmal, z. B. nach einer Änderung der Datenschutzerklärung.",
      "Der Tag Manager bekommt Artikelansicht, Warenkorb, Kassenbeginn und Kauf im GA4-Format im dataLayer. Tags im Container dürfen nur Google-Server ansprechen – Meta, TikTok und Pinterest trägst du hier direkt ein.",
      "Google Tag und Tag Manager nicht für dieselbe Analytics-Property doppelt nutzen, sonst zählt Google jeden Besuch zweimal.",
    ],
  },
  "chatgpt-ads": {
    steps: [
      "Unter „Apps“ „ChatGPT Ads“ öffnen und installieren.",
      "Unter „Produktfeed“ „Feed-Adresse ausliefern“ anhaken und die „Feed-URL“ in ChatGPT Ads unter Tools → Feeds → Hosted URL eintragen.",
      "Unter „Conversions“ „Tracking einschalten“ anhaken und die „Pixel-ID“ aus dem ChatGPT Ads Manager eintragen.",
      "Für die Conversions API „Bestellungen serverseitig senden“ anhaken und den „API-Schlüssel“ eintragen.",
      "„Einstellungen speichern“ tippen und mit „Test-Event senden“ prüfen.",
    ],
    tips: [
      "Die Feed-Adresse antwortet erst, wenn der Shop eröffnet ist; Testbestellungen werden nicht gemessen.",
      "Pixel und Server-Events laufen nur mit Einwilligung über die App „Cookie-Banner“. Der Testmodus prüft Events bei OpenAI, ohne sie zu zählen.",
      "„Neue URL erzeugen“ macht die alte Feed-Adresse ungültig – dann die neue in ChatGPT Ads eintragen.",
    ],
  },
  "google-shopping": {
    steps: [
      "Unter „Apps“ „Google Shopping“ öffnen, „Installieren“ und „Erlauben und installieren“ tippen.",
      "„Öffnen“ tippen und die „Feed-URL“ kopieren.",
      "In Google Merchant Center unter Produkte → Datenquellen → „Produktquelle hinzufügen“ → „Datei hinzufügen“ die URL eintragen und täglichen Abruf wählen.",
      "Im Merchant Center unter Einstellungen → Versand und Rückgabe die Versandkosten wie unter Einstellungen → Versand eintragen.",
      "Auf der Seite der App prüfen, welche Artikel fehlen („Übersprungen“) oder keine Marke haben, und im Artikel nachtragen.",
    ],
    tips: [
      "Die Feed-Adresse antwortet erst, wenn der Shop eröffnet ist. Artikel nur für Mitglieder, nur im Abo und Abo-Boxen stehen nicht im Feed.",
      "Je Variante ein Eintrag mit eigenem Link – die Produktseite wählt die Variante vor, damit Preis und Bestand zu Google passen.",
      "Mit EAN wird Markenware besser angezeigt; ohne EAN meldet der Feed den Artikel als „ohne Kennzeichnung“.",
      "Dieselbe Adresse nehmen Meta (Commerce Manager → Katalog → Datenquellen) für Facebook und Instagram, Pinterest und Microsoft Merchant Center.",
      "Sterne in Google Shopping kommen über den Bewertungsfeed /google-bewertungen.xml (Einstellungen → Bewertungen).",
    ],
  },
};

/** Apps aus dem Katalog – verfügbare zuerst */
function appSection(): HelpSection {
  const order = { live: 0, builtin: 0, soon: 1 } as const;
  return {
    id: "apps",
    title: "Apps",
    intro: "Zusatzfunktionen aus dem App-Katalog – installieren unter Apps.",
    topics: [...APPS]
      .sort((a, b) => order[a.status] - order[b.status])
      .map((app) => ({
        title: app.name,
        text: app.kurz,
        ...(app.status === "soon" ? {} : APP_HELP[app.id]),
        href: app.ziel ?? `/apps/${app.slug}`,
        keywords: CATEGORIES[app.kategorie],
        soon: app.status === "soon",
      })),
  };
}

export function helpSections(): HelpSection[] {
  return [START, WAWI, SHOP, appSection(), LINKS];
}
