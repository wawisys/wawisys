# Newsletter (Phase W, Sprint W4)

Stand 11.12.2026: Schritt 1 und der Abschnitt sind live (v0.1.8), Schritt 2 ist gebaut.

Entscheidung Len (11.12.2026): Die Abonnenten liegen in wawisys selbst, nicht in einem externen
Werkzeug. Dieses Dokument beschreibt Schritt 1 (Anmeldung, Bestätigung, Abmelden, Liste) und den
Abschnitt „Newsletter“ im Seiten-Baukasten. Der Versand von Newslettern aus wawisys ist Schritt 2.

## Schritt 1 – Anmeldung mit Double-Opt-in

1. **Anmelden:** Im Shop gibt die Besucherin ihre E-Mail-Adresse in den Abschnitt „Newsletter“
   ein. Unter dem Feld steht der Einwilligungstext der Firma (Standard siehe unten) mit Link zur
   Datenschutzerklärung. Kein vorangekreuztes Häkchen: Das Absenden ist die Einwilligung, der Text
   steht direkt am Knopf.
2. **Bestätigungs-Mail:** wawisys schickt eine Mail mit einem Link (zufälliges Token, gespeichert
   wird nur der Hash, gültig 7 Tage). Bis zur Bestätigung ist die Adresse „unbestätigt“ und bekommt
   nichts außer dieser einen Mail. Der Text ist fest (Teil des Nachweises, keine Werbung) und
   enthält schon den Abmelde-Link. Adressen mit reservierten Endungen (`.test`, `example.com` …)
   bekommen keine Mail.
3. **Bestätigen:** Der Link öffnet eine Seite mit Knopf „Anmeldung bestätigen“ (nicht schon beim
   Öffnen – Mailprogramme rufen Links vorab auf). Danach Status „angemeldet“ und eine Danke-Seite.
4. **Abmelden:** Jede Mail an Abonnenten trägt einen Abmelde-Link (eigenes Token, unbegrenzt
   gültig, im Klartext gespeichert: Es muss in jeder Mail gleich bleiben und erlaubt nur das
   Abmelden). Ein Klick zeigt eine Seite mit Knopf „Abmelden“ (kein Abmelden per GET, damit
   Link-Vorschauen in Mailprogrammen niemanden abmelden). Danach Status „abgemeldet“.

### Missbrauch

- Je Adresse höchstens eine Bestätigungs-Mail in 24 Stunden; je IP und Shop höchstens 10
  Anmeldungen pro Stunde, je Adresse 3.
- Verstecktes Feld gegen Bots (Honeypot). Die Antwort im Shop ist immer gleich („Bitte bestätige
  deine Anmeldung in der Mail“), egal ob die Adresse neu, unbestätigt oder schon angemeldet ist –
  so lässt sich nicht abfragen, wer angemeldet ist.
- Ist eine Adresse schon angemeldet, geht keine neue Mail raus.

### Nachweis (DSGVO Art. 7 Abs. 1, UWG § 7 Abs. 2 Nr. 2)

Gespeichert je Abonnent: Adresse, Status, Zeitpunkt der Anmeldung und der Bestätigung, der
Einwilligungstext, wie er beim Anmelden angezeigt wurde, die Seite der Anmeldung (Pfad) und die
IP-Adresse bei Anmeldung und Bestätigung. Abmelden setzt den Zeitpunkt, die Adresse bleibt als
„abgemeldet“ stehen (Nachweis und Sperre gegen erneutes Anschreiben ohne neue Einwilligung).

### Löschen

- Unbestätigte Anmeldungen löscht ein Job nach 30 Tagen samt IP.
- Der Händler kann einen Eintrag in der Liste löschen; eine erneute Anmeldung ist dann wieder möglich.
- Wird eine Firma gelöscht, gehen die Abonnenten mit (Fremdschlüssel mit `on delete cascade`).

## Verwaltung

Unter **Kunden → Newsletter** (Recht `customers:read` zum Ansehen, `customers:write` zum Löschen):

- Liste mit Suche und Filter nach Status, Zahlen je Status, Löschen je Eintrag
- CSV-Export der Angemeldeten (Adresse, angemeldet seit, bestätigt am; Recht `customers:export`) –
  für den Versand mit einem anderen Werkzeug, bis Schritt 2 da ist
- Baustein für die Datenschutzerklärung zum Kopieren
- Eigener Einwilligungstext und eigene Texte der Bestätigungs-Mail: später (Schritt 2)

Standard-Einwilligungstext:

> Ich möchte den Newsletter von {Firma} mit Neuheiten und Angeboten per E-Mail erhalten. Die
> Einwilligung kann ich jederzeit über den Link in jeder Mail widerrufen. Mehr dazu in der
> Datenschutzerklärung.

## Abschnitt „Newsletter“

Registry-Typ `newsletter`, Gruppe „Vertrauen“, Orte Seite und Fußbereich. Einstellungen:
Überschrift, Text, Knopf-Beschriftung, Hintergrund (Fläche des Themes oder eigene Farbe). Ohne
JavaScript benutzbar (Formular mit Server-Aktion), Feld mit `autocomplete="email"`, Touch-Ziele
≥ 44 px, Fehlermeldungen deutsch und am Feld.

## Datenschutzerklärung

Ein Baustein „Newsletter“ (`NEWSLETTER_PRIVACY_TEXT`) steht unter Kunden → Newsletter zum
Kopieren: Zweck, Rechtsgrundlage Art. 6 Abs. 1 a DSGVO, Double-Opt-in und Protokollierung
(Art. 6 Abs. 1 c/f), Speicherdauer, Widerruf. Offene Fragen in LEGAL_TODO.md („Newsletter (W4)“).

## Schritt 2 – Newsletter schreiben und versenden

Unter **Kunden → Newsletter → Versand** (neues Recht `newsletter:send`, Inhaber und Verwaltung):

1. **Schreiben:** Betreff, Vorschautext (optional, erscheint im Postfach hinter dem Betreff), Text im
   Format der Inhaltsseiten (Überschriften, Absätze, Listen, fett, Links, Bilder aus dem eigenen
   Speicher; Videos und Karten fallen weg) und ein optionaler Knopf mit Ziel. Eigene Pfade wie
   `/produkt/…` werden zu vollen Adressen des Shops. Vorschau im Admin, so wie die Mail aussieht.
2. **Testmail:** an die eigene Adresse der angemeldeten Person, beliebig oft.
3. **Senden:** an alle zu diesem Zeitpunkt Angemeldeten, mit ausdrücklicher Bestätigung. Die
   Empfänger werden beim Start festgehalten (Tabelle `newsletter_deliveries`); wer sich danach
   abmeldet, bekommt die Mail nicht mehr. Danach ist der Newsletter nicht mehr änderbar.
4. **Versand im Hintergrund:** Der Worker schickt in kleinen Portionen und plant sich selbst neu ein.
   Fehlgeschlagene Empfänger versucht er bis zu dreimal. „Versand stoppen“ beendet den Rest.
5. **Auswertung:** gesendet, fehlgeschlagen, übersprungen. Kein Zählpixel und keine Klickmessung.

### Jede Newsletter-Mail

- Kopfzeilen `List-Unsubscribe` (Link) und `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  (RFC 8058, von Gmail und Yahoo für Massenversand verlangt). Der Link nimmt `POST` ohne Rückfrage an
  (`/newsletter/abmelden-sofort/[token]`), ein `GET` führt auf die Seite mit Knopf.
- Fuß mit Anbieterangaben aus dem Firmenprofil (Name, Anschrift, E-Mail), dem Hinweis, warum die
  Mail kommt, und dem Abmelde-Link.

### Versandmenge

Der gemeinsame SMTP-Zugang trägt auch Bestellbestätigungen und Passwort-Mails aller Shops. Darum:

- **Drosselung** im Worker für alle Firmen zusammen: höchstens `NEWSLETTER_PER_MINUTE` Mails pro
  Minute (Standard 20, also 1.200 pro Stunde).
- **Eigener SMTP-Zugang** optional: Sind `NEWSLETTER_SMTP_HOST` usw. gesetzt, gehen Newsletter
  darüber, sonst über den normalen Zugang. Für größere Mengen sollte ein eigener Versanddienst bzw.
  eine eigene Absenderdomain her (Len, Betrieb).
- Absender wie bei allen Mails: Anzeigename = Shop, Adresse = `MAIL_FROM`, Antwort an die
  E-Mail-Adresse der Firma.

## Später

Bounces und Beschwerden auswerten, eigene Texte für Einwilligung und Bestätigungs-Mail, Anmeldung in
der Kasse (Häkchen, nicht vorausgewählt), Zeitplan für den Versand, Zielgruppen.
