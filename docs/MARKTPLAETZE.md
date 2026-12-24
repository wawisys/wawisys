# Marktplätze (Phase N)

wawisys stellt Artikel bei eBay.de ein, gleicht den Bestand ab, holt bezahlte Bestellungen und
meldet den Versand zurück. Amazon folgt (siehe unten). Plan und Stand: `docs/SPRINTPLAN.md`, Phase N.

## Wie es zusammenhängt

- **Ein Schlüsselsatz je Installation.** Der Betreiber (wawisys Cloud: Len; selbst gehostet: wer
  hostet) registriert eine App im eBay Developers Program und trägt sie per Env ein.
- **Ein eBay-Konto je Firma.** Jede Firma verbindet ihr eigenes Verkäuferkonto per OAuth
  (Einstellungen → Marktplätze). Das Erneuerungs-Token (18 Monate) liegt verschlüsselt in
  `marketplace_connections`, das Zugangs-Token (2 Stunden) nur im Speicher des Admin-Prozesses.
- **Abgleich alle fünf Minuten** im Worker (`apps/admin/src/lib/ebay.ts`):
  1. Bestand und Preis zu eBay – nur Angebote, deren verkaufbarer Bestand (`stock_levels`) oder
     Preis sich seit der letzten Übertragung geändert hat
  2. Bestellungen von eBay – geändert seit dem letzten Lauf, nur bezahlte; Storno vor dem Versand
     wird übernommen
  3. Versand zu eBay – mit Sendungsnummer, wenn der Versanddienst bekannt ist
- **Aufrufe** ohne SDK in `packages/db/src/ebay.ts`, nach eBays OpenAPI-Beschreibungen
  (`developer.ebay.com/develop/api/spec/…`): Inventory, Fulfillment, Taxonomy, Account,
  Notification, Identity.

## Einrichtung durch den Betreiber (einmalig)

1. Konto im **eBay Developers Program** anlegen (developer.ebay.com, „Join“), Firmendaten wie im
   Impressum.
2. Unter „Application Keys“ einen **Production-Schlüsselsatz** anlegen (für Tests zusätzlich
   Sandbox). Notieren: App ID (Client ID) und Cert ID (Client Secret).
3. **Kontolöschungen** (Pflicht, sonst bleiben die Production-Schlüssel gesperrt): unter
   „Alerts & Notifications“ → „Marketplace Account Deletion“
   - E-Mail für Hinweise
   - Endpunkt: `<APP_URL>/api/ebay/konto-loeschung` (wawisys Cloud:
     `https://app.wawisys.com/api/ebay/konto-loeschung`)
   - Prüfwort (Verification token): 32–80 Zeichen aus A–Z, a–z, 0–9, `_` und `-`, zum Beispiel
     `openssl rand -hex 24`. Derselbe Wert kommt nach `EBAY_VERIFICATION_TOKEN`.
   - Erst die Env setzen und ausrollen, dann speichern – eBay prüft den Endpunkt sofort. Danach
     „Send Test Notification“.
4. **RuName** anlegen („User Tokens“ → „Get a Token from eBay via Your Application“ →
   „Add eBay Redirect URL“): Datenschutz-Adresse (`https://wawisys.com/datenschutz`), „auth
   accepted URL“ = `<APP_URL>/api/ebay/verbinden`, „auth declined URL“ = dieselbe Adresse. „OAuth
   Enabled“ muss an sein. Der angezeigte RuName (z. B. `Firma-wawisys-PRD-…`) kommt nach
   `EBAY_RUNAME`.
5. Env setzen (Admin-Container, `.env.example`):

   ```
   EBAY_CLIENT_ID=…
   EBAY_CLIENT_SECRET=…
   EBAY_RUNAME=…
   EBAY_ENVIRONMENT=production   # oder sandbox
   EBAY_VERIFICATION_TOKEN=…
   ```

6. Ausrollen. Unter Einstellungen → Marktplätze erscheint „Mit eBay verbinden“; die Adressen für
   Schritt 3 und 4 stehen dort unter „Angaben für das eBay Developers Program“.

Zum Ausprobieren: Sandbox-Schlüsselsatz, `EBAY_ENVIRONMENT=sandbox`, Testnutzer unter
developer.ebay.com → „Sandbox user“. Für Sandbox-Konten müssen Geschäftsrichtlinien ebenfalls
angelegt werden.

## Was der Händler tut

1. eBay-Verkäuferkonto (gewerblich) mit **Geschäftsrichtlinien** für Versand, Zahlung und
   Rücknahme bei eBay
2. Einstellungen → Marktplätze → „Mit eBay verbinden“; wawisys schaltet die Richtlinien für die
   Schnittstelle ein und legt den Versandort aus der Firmenadresse an (braucht Straße, PLZ, Ort,
   Telefon)
3. Richtlinien wählen und speichern
4. Im Artikel „Bei eBay verkaufen“: je Variante Kategorie, Preis (leer = Shop-Preis), Merkmale;
   „Bei eBay einstellen“

## Regeln

- **Bestand:** Auf eBay steht der verkaufbare Bestand wie im Shop (ohne abgelaufene Chargen, nur
  verkaufbare Lager).
- **Bestellungen** kommen als „bezahlt“ mit Kanal `ebay`, Zahlart „Bei eBay bezahlt“, Steuer je
  Variante. Unbekannte SKU: Position ohne Bestandsbuchung, Hinweis in der Notiz. Reicht der Bestand
  nicht, geht ab, was da ist, und die Notiz nennt den Fehlbestand.
- **Mails:** Keine Bestellbestätigung von wawisys (die schickt eBay). Rechnung und Versandmail wie
  bei Shop-Bestellungen, an die Adresse, die eBay nennt.
- **Storno und Erstattung** nur bei eBay. Vor dem Versand übernimmt wawisys das Storno beim
  Abgleich (Bestand zurück). In wawisys selbst lässt sich eine eBay-Bestellung nicht stornieren.
- **Kontolöschung:** Meldet eBay ein geschlossenes Konto, löscht wawisys die Verbindung dieses
  Verkäufers und den Mitgliedsnamen als Käufer in allen Bestellungen. Bestellung und Rechnung
  bleiben wegen der Aufbewahrungspflicht.
- **Versanddienste** (wawisys → eBay): DHL → `DHL`, Deutsche Post → `DeutschePost`, DPD, Hermes,
  GLS, UPS. „Anderer“: Versand ohne Sendungsnummer.

## Noch zu prüfen mit dem ersten echten Konto

Aus der Doku gebaut, gegen nachgebaute Antworten getestet – mit Sandbox- oder Live-Konto prüfen:

- Bilder als WebP aus dem Shop (eBay lädt sie selbst; sonst JPEG-Ausgabe ergänzen)
- Versanddienst-Codes und Pflichtmerkmale je Kategorie
- Produktsicherheit (GPSR): Hersteller und verantwortliche Person verlangt eBay in der EU je nach
  Kategorie; die Felder (`regulatory`) gibt es im Angebot, wawisys füllt sie noch nicht

## Amazon (danach)

Aus der SP-API-Doku (developer-docs.amazon/sp-api):

- Anmeldung mit Login with Amazon: Erneuerungs-Token gegen Zugangs-Token (1 Stunde) unter
  `https://api.amazon.com/auth/o2/token`; EU-Endpunkt `https://sellingpartnerapi-eu.amazon.com`,
  Amazon.de `A1PA6795UKMFR9`
- Für viele Händler muss die App öffentlich sein: Entwicklerprofil als öffentlicher Entwickler,
  Datenschutz-Fragebogen, Freigabe über `sellercentral…/apps/authorize/consent` mit state
- Angebote: Listings Items API 2021-08-01 mit `LISTING_OFFER_ONLY` auf vorhandene Produkte (per
  EAN); Bestellungen: Orders API; Versand: `confirmShipment`
- Lieferadressen nur mit Restricted Data Token und der Rolle für Adressdaten, die Amazon gesondert
  prüft
