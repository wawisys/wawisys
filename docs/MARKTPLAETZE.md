# Marktplätze (Phase N)

wawisys stellt Artikel bei eBay.de, Amazon.de und OTTO ein, gleicht den Bestand ab, holt bezahlte
Bestellungen und meldet den Versand zurück. eBay steht in den ersten Abschnitten, Amazon ab
„Amazon“, OTTO ab „OTTO“. Plan und Stand: `docs/SPRINTPLAN.md`, Phase N.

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
  3. Versand zu eBay – mit Sendungsnummer, wenn der Versanddienst bekannt ist; Teillieferungen
     (seit L3) einzeln mit ihren Positionen (`shipping_fulfillment` je Sendung, Position über
     `order_items.channel_line_id`, bei älteren Bestellungen über die SKU)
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
4. Im Artikel „Bei eBay verkaufen“: Kategorie, Preis (leer = Shop-Preis), Merkmale;
   „Bei eBay einstellen“. Hat der Artikel mehrere Varianten, wird er ein Angebot mit Auswahl
   (Variantengruppe); dann gelten Kategorie und Merkmale für alle, Häkchen und Preis je Variante

## Regeln

- **Bestand:** Auf eBay steht der verkaufbare Bestand wie im Shop (ohne abgelaufene Chargen, nur
  verkaufbare Lager).
- **Befristete Rabatte** (Sprint N12, alle drei Marktplätze): gehen nur mit, wenn der Händler sie je
  Marktplatz einschaltet. Start und Ende kommen mit dem nächsten Abgleich an. Ohne eigenen Preis gilt
  der Rabattpreis aus dem Shop, ein eigener Preis sinkt um denselben Prozentsatz. Der Marktplatz
  bekommt nur den neuen Preis, keinen Streichpreis und kein Enddatum: Steht der Abgleich still,
  bleibt der Rabattpreis dort bis zum nächsten erfolgreichen Abgleich.
- **Variantengruppen** (ab zwei Varianten): je Variante ein Artikel und ein Angebot wie sonst,
  dazu eine Gruppe `inventory_item_group` mit dem Schlüssel = Artikel-ID; veröffentlicht wird mit
  `publish_by_inventory_item_group`, nach jeder Änderung erneut, beendet mit
  `withdraw_by_inventory_item_group`. Die Optionen des Artikels (Größe, Farbe) sind `variesBy`
  und kommen je Variante als Merkmal dazu. Haben Varianten eigene Bilder, wechselt das Bild mit der
  ersten Option. Abgewählte Varianten verlassen die Gruppe beim nächsten Aktualisieren; ihr
  Angebot löscht wawisys bei eBay. In wawisys hängt die Gruppe an `marketplace_listings.details.groupKey`;
  Bestand, Preis und Bestellungen laufen weiter je SKU.
- **Alte Einzelangebote** eines Artikels mit mehreren Varianten bleiben, bis der Händler „Als Gruppe
  neu einstellen“ tippt: wawisys beendet und löscht die Einzelangebote und stellt die Gruppe mit
  Kategorie und Merkmalen der ersten Variante ein. eBay wandelt Einzelangebote nicht um –
  Beobachter und Verkaufszähler der alten Angebote gehen verloren.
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

## Amazon

Gebaut nach Amazons API-Modellen (github.com/amzn/selling-partner-api-models) und der SP-API-Doku
(developer-docs.amazon.com/sp-api). Aufrufe in `packages/db/src/amazon.ts`, Ablauf in
`apps/admin/src/lib/amazon.ts`.

### Wie es zusammenhängt

- **Eine App je Installation** im Solution Provider Portal (SPP) von Amazon, per Env eingetragen.
  Damit fremde Firmen sie freigeben können, ist sie eine **öffentliche App** (Website-Freigabe);
  im Entwurf geht das schon zum Testen mit `AMAZON_APP_DRAFT=true` (Freigabe mit `version=beta`).
- **Ein Verkäuferkonto je Firma.** Freigabe über Seller Central Deutschland: Zustimmung →
  Amazon ruft die **Anmelde-Adresse** `/api/amazon/anmelden` auf → wawisys schickt mit seinem
  state zurück → Amazon kommt mit `spapi_oauth_code` an der **Rücksprung-Adresse**
  `/api/amazon/verbinden` an (Code 5 Minuten gültig). Das Erneuerungs-Token liegt verschlüsselt
  in `marketplace_connections`, das Zugangs-Token (1 Stunde) nur im Speicher. Amazon verlangt,
  die Freigabe einmal im Jahr zu erneuern; die Einstellungsseite erinnert 30 Tage vorher.
- **Nur Amazon.de** (`A1PA6795UKMFR9`), EU-Endpunkt `sellingpartnerapi-eu.amazon.com`. Seit 2023
  ohne AWS-Signatur, nur `x-amz-access-token`.
- **Angebote auf vorhandene Produkte** (Listings Items 2021-08-01, `LISTING_OFFER_ONLY`,
  Produkttyp `PRODUCT`): ASIN (wawisys sucht sie per EAN im Katalog), Zustand neu, Preis mit
  Steuer, Bestand vom Händler versendet. Texte und Bilder kommen vom Amazon-Produkt. Neue
  Produkte bei Amazon anlegen kann wawisys nicht.
- **Abgleich alle fünf Minuten** wie bei eBay: geänderter Bestand und Preis per `PATCH` (merge, je
  Angebot ein Aufruf, 5 je Sekunde erlaubt); Bestellungen über **Orders 2026-01-01**
  (`searchOrders`, `lastUpdatedAfter`, nur `fulfilledBy=MERCHANT`, mit Käufer, Adresse und
  Beträgen – ohne Restricted Data Token); Versand über **Orders v0** `confirmShipment` (dafür
  gibt es in 2026-01-01 keinen Ersatz).

### Einrichtung durch den Betreiber (einmalig)

1. **Solution Provider Portal** (solutionproviderportal.amazon.com) mit dem Seller-Central-Konto
   der Firma anmelden, **Entwicklerprofil** als öffentlicher Entwickler ausfüllen: Firmendaten wie
   im Impressum, Datenschutz-Fragen (wawisys speichert Erneuerungs-Tokens verschlüsselt,
   Käuferdaten nur in der Bestellung, Löschung mit der Firma).
2. **Rollen** beantragen: „Product Listing“, „Inventory and Order Tracking“ und „Direct-to-Consumer
   Shipping“ (die Rolle für Lieferadressen – Amazon prüft sie gesondert, ohne sie kommen
   Bestellungen ohne Adresse).
3. **App registrieren** („Add new app client“), Typ SP-API, die drei Rollen wählen:
   - OAuth Login URI: `<APP_URL>/api/amazon/anmelden` (wawisys Cloud:
     `https://app.wawisys.com/api/amazon/anmelden`)
   - OAuth Redirect URI: `<APP_URL>/api/amazon/verbinden`
4. Notieren: **App ID** (`amzn1.sellerapps.app.…`) und unter „LWA credentials“ **Client ID** und
   **Client Secret**.
5. Env setzen (Admin-Container, `.env.example`) und ausrollen:

   ```
   AMAZON_APP_ID=amzn1.sellerapps.app.…
   AMAZON_CLIENT_ID=amzn1.application-oa2-client.…
   AMAZON_CLIENT_SECRET=…
   AMAZON_APP_DRAFT=true   # bis Amazon die App veröffentlicht hat
   ```

6. Mit dem eigenen Seller-Central-Konto unter Einstellungen → Marktplätze „Mit Amazon verbinden“
   testen. Für fremde Firmen die App bei Amazon zur Veröffentlichung einreichen; danach
   `AMAZON_APP_DRAFT=false`. Die LWA-Zugangsdaten muss der Betreiber alle 180 Tage im SPP
   erneuern (Amazon erinnert per Mail).

### Was der Händler tut

1. Professionelles Verkäuferkonto bei Amazon.de mit Versandvorlage (Seller Central)
2. Einstellungen → Marktplätze → „Mit Amazon verbinden“, in Seller Central zustimmen
3. Im Artikel „Bei Amazon verkaufen“: je Variante ASIN (vorgeschlagen per EAN), Preis (leer =
   Shop-Preis); „Bei Amazon einstellen“

### Regeln

- **Bestand und Preis** wie bei eBay; Preis mit Steuer (`value_with_tax`).
- **Bestellungen:** UNSHIPPED, PARTIALLY_SHIPPED und SHIPPED kommen als „bezahlt“ mit Kanal
  `amazon`, Zahlart „Bei Amazon bezahlt“; PENDING (noch nicht bezahlt) wartet, CANCELLED vor dem
  Versand storniert in wawisys. Beträge aus `proceeds` je Position: Ware nach Rabatt und
  Versandanteil, brutto. Rechnungsadresse = Lieferadresse (Amazon nennt keine andere).
- **Käuferdaten:** Amazons Regeln für Entwickler (Data Protection Policy) erlauben Käuferdaten nur
  für die Bestellung. wawisys legt deshalb **kein Kundenkonto** an; Adresse und Amazons
  Weiterleitungs-E-Mail stehen nur an Bestellung und Rechnung (Aufbewahrungspflicht).
- **Versand:** Amazon verlangt eine Sendungsnummer. Mit Nummer meldet wawisys sie mit dem
  Versanddienst (DHL → `DHL`, Deutsche Post → `Deutsche Post`, DPD, GLS, UPS, Hermes; sonst
  `Other` mit Namen). Ohne Nummer meldet wawisys nichts und schreibt in die Notiz, dass der Händler
  den Versand in Seller Central bestätigt. Teillieferungen (seit L3) gehen einzeln mit ihren
  Positionen und der Sendungsnummer als `packageReferenceId` an `confirmShipment`.
- **Storno und Erstattung** nur in Seller Central.

### Noch zu prüfen mit der App im Entwurf

- Ob Amazon für `LISTING_OFFER_ONLY` in Kategorien weitere Pflichtangaben verlangt (z. B.
  Versandvorlage `merchant_shipping_group`, Bearbeitungszeit, GPSR) – Amazons Meldung steht dann am
  Angebot
- Ob `ITEM` in `proceeds` für Amazon.de brutto ist (so erwartet; wawisys erkennt getrennte Steuer
  an der Summe)
- Versanddienst-Namen in Amazons Liste (vor allem Deutsche Post und Hermes)
- Amazon-Business-Bestellungen (Nettopreise) und Rechnungen über Amazons Umsatzsteuer-
  Berechnungsservice (VCS): Erstellt Amazon die Rechnung, schickt wawisys trotzdem eine eigene –
  dann in den Einstellungen klären, wer die Rechnung stellt

## OTTO

Gebaut nach der OpenAPI von OTTO Market (`api.otto.market/docs/openapi.json`: Products V5,
Availability V1, Orders V4, Shipments V1, ShippingProfiles V1) und der Anleitung für
Service-Partner (`api.otto.market/docs/sp-integration`). Aufrufe in `packages/db/src/otto.ts`,
Ablauf in `apps/admin/src/lib/otto.ts`.

### Wie es zusammenhängt

- **Eine App je Installation** in OTTO Partner Connect (OTTO Market Apps), per Env eingetragen.
  Für fremde Firmen ist sie eine **öffentliche App**; zum Testen reicht eine Sandbox-App.
- **Ein Partner-Konto je Firma.** Der Händler installiert die App über den Installationslink
  (wawisys hängt einen state an) → OTTO schickt ihn zum **Post-Installation-Redirect**
  `/api/otto/anmelden` → wawisys startet die Anmeldung bei OTTO (Authorization Code, Scopes
  `installation partnerId`) → OTTO kommt mit `code` am **Authorization Callback**
  `/api/otto/verbinden` an → wawisys holt die **Installations-ID** (`GET /v1/apps/{appId}/installation`).
  Ist die App schon installiert, schickt OTTO den Installationslink nur in die Übersicht – dafür
  gibt es „App schon installiert – anmelden“ (gleich die Anmeldung).
- **Kein Erneuerungs-Token.** wawisys speichert die Installations-ID verschlüsselt in
  `marketplace_connections` und holt bei Bedarf ein Entwickler-Token (Client Credentials, Scope
  `developer`) und damit ein Installations-Token (30 Minuten, nur im Speicher) für die Scopes
  `products availability orders shipments shipping-profiles`.
- **Angebote mit eigenen Produktdaten.** Anders als bei Amazon baut OTTO die Produktseite aus
  den Daten des Händlers: Titel, Beschreibung (als HTML-Absätze), Bilder (JPG) und EAN aus dem
  Artikel, dazu OTTO-Kategorie, Marke aus OTTOs Markenliste, Merkmale der Kategorie und Angaben
  zur Produktsicherheit (GPSR). Products V5 arbeitet asynchron: wawisys überträgt alle Varianten
  eines Artikels (`productReference` = Artikel), prüft den Vorgang sofort und dann bei jedem
  Abgleich; angenommene Varianten bekommen das Versandprofil und werden online geschaltet.
- **Abgleich alle fünf Minuten** wie bei eBay: laufende Übertragungen prüfen, Bestand bis 200
  SKUs je Aufruf, Preis nur bei Änderung, Bestellungen (`GET /v4/orders`, geändert seit dem
  letzten Lauf), Versand (`POST /v1/shipments`).

### Einrichtung durch den Betreiber (einmalig)

1. Als **Service-Partner** registrieren (servicepartner.otto.market) und in OTTO Partner Connect
   die Berechtigung „Sandbox Apps“ beantragen (später „Private Production Apps“, dann „Public
   Production Apps“ mit Qualitätsprüfung und Schulung durch OTTO).
2. Unter OTTO Market Apps eine **App anlegen**:
   - Homepage: `https://wawisys.com`
   - Authorization Callback URL: `<APP_URL>/api/otto/verbinden` (wawisys Cloud:
     `https://app.wawisys.com/api/otto/verbinden`)
   - Post Installation Redirect URL: `<APP_URL>/api/otto/anmelden`
   - Scopes: Installation, PartnerId, Products, Availability, Orders, Shipments, Shipping Profiles
3. Notieren: **App ID**, **Client ID**, **Client Secret** und den **Installationslink** aus den
   App-Details. Ohne IP-Beschränkung laufen die Zugangsdaten nach 180 Tagen ab – rechtzeitig neue
   anlegen und eintragen.
4. Env setzen (Admin-Container, `.env.example`) und ausrollen:

   ```
   OTTO_APP_ID=…
   OTTO_CLIENT_ID=…
   OTTO_CLIENT_SECRET=…
   OTTO_INSTALL_URL=https://…   # Installationslink der App
   OTTO_ENVIRONMENT=sandbox     # oder production
   ```

5. Mit einem Sandbox-Testpartner unter Einstellungen → Marktplätze „Mit OTTO verbinden“ testen.
   Die Adressen für Schritt 2 stehen dort unter „Angaben für OTTO Partner Connect“.

### Was der Händler tut

1. Verkäuferkonto bei OTTO Market mit mindestens einem **Versandprofil** (OTTO Partner Connect)
2. Einstellungen → Marktplätze → „Mit OTTO verbinden“, App installieren, bei OTTO anmelden
3. Versandprofil wählen, Angaben zur Produktsicherheit prüfen (Firma, Anschrift, E-Mail oder
   Website), speichern
4. Im Artikel „Bei OTTO verkaufen“: Kategorie und Marke suchen und wählen, Merkmale ausfüllen,
   Preis (leer = Shop-Preis); „Bei OTTO einstellen“

### Regeln

- **Pflicht für jede Variante:** EAN (nicht mit 2 beginnend), mindestens ein Bild, Marke,
  Kategorie, Händler für die Produktsicherheit. Was fehlt, nennt wawisys vor dem Übertragen;
  was OTTO ablehnt, steht mit Grund an der Variante.
- **Merkmale:** die der Kategorie als Felder; Optionen der Varianten (z. B. Farbe, Größe) gehen
  je Variante als Merkmal mit und gelten vor gleichnamigen Angaben am Artikel.
- **Produktsicherheit:** OTTO verlangt mindestens einen Händler (`DISTRIBUTOR`). Ein abweichender
  Hersteller je Artikel kommt als zweite Adresse (`MANUFACTURER`) dazu. In Kategorien mit
  Lebensmittel-Angaben (`additionalRequirements` mit `foodInformation`) nennt wawisys die Firma
  als Lebensmittelunternehmer (`FOOD_BUSINESS_OPERATOR`).
- **Bilder:** OTTO nimmt nur JPG und PNG. wawisys verlinkt `…/media/<bild>-<breite>.jpg`; die
  Storefront erzeugt die Datei beim ersten Abruf aus dem WebP und legt sie daneben ab.
- **Abschalten statt löschen:** OTTO löscht keine Produkte. „Bei OTTO abschalten“ setzt die
  Variante inaktiv (`/v5/products/active-status`), „Wieder anbieten“ aktiv.
- **Bestellungen:** ANNOUNCED (noch nicht freigegeben, ohne Adresse) wartet; PROCESSABLE kommt
  als „bezahlt“ mit Kanal `otto`, Zahlart „Bei OTTO bezahlt“, Nummer = OTTO-Bestellnummer. OTTO
  führt jedes Stück als eigene Position – wawisys fasst sie je SKU zusammen; stornierte fallen
  weg. Versandkosten aus `initialDeliveryFees`. Sind alle Positionen storniert, storniert
  wawisys vor dem Versand ebenfalls.
- **Käuferdaten:** In der Rechnungsadresse steht bei OTTO nur eine Weiterleitungsadresse.
  wawisys legt wie bei Amazon **kein Kundenkonto** an; Adressen und E-Mail stehen nur an
  Bestellung und Rechnung.
- **Versand:** OTTO verlangt für Pakete Sendungsnummer **und** Retouren-Sendungsnummer (DHL,
  Hermes oder GLS) je Position. Bei OTTO-Bestellungen fragt wawisys sie beim Versenden mit ab.
  Fehlt eins davon (oder ist der Dienst bei OTTO unbekannt, z. B. Deutsche Post), meldet wawisys
  nichts und schreibt in die Notiz, dass der Händler den Versand in OTTO Partner Connect meldet.
  Teillieferungen gehen mit so vielen offenen Positionen je SKU, wie im Paket sind. Absender ist
  die Firmenadresse (Ort, PLZ, Land).
- **Storno und Erstattung** nur in OTTO Partner Connect.

### Noch zu prüfen mit der App in der Sandbox

- Werte von `relevance` bei den Merkmalen (wawisys zeigt HIGH und MANDATORY zuerst) und ob
  OTTO für die Lebensmittel-Erkennung `additionalRequirements` so liefert
- Name der Partner-ID im Token (wawisys liest `partnerId`, sonst `sub`, nur zur Anzeige)
- Mehrere Retourenadressen: dann verlangt OTTO `returnAddressCarrierId` – noch nicht gebaut
- Preisänderungen (`/v5/products/prices`) laufen asynchron; Fehler zeigt nur OTTO Partner Connect
