# App-Marktplatz – Konzept

Stand 26.10.2026 · Auftrag von Len: „ein Marktplatz für Apps und Entwickler, anhand des Modells
von Shopify“. Phase F im Sprintplan. Offene Entscheidungen stehen am Ende.

## Ziel

Händler erweitern wawisys mit Apps, ohne dass wawisys jede Funktion selbst bauen muss
(Bewertungen, Newsletter, Buchhaltung, Marktplätze, Versanddienste …). Entwickler und Agenturen
bekommen einen Ort, an dem sie Apps anbieten und daran verdienen. wawisys verdient an
erfolgreichen Apps mit und behält die Kontrolle über Qualität, Datenschutz und Tempo der Shops.

## Wie Shopify es macht (Vorbild)

| Baustein        | Shopify                                                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Partnerkonto    | Kostenloses Partner- bzw. Dev-Dashboard; Entwicklungs-Shops zum Testen                                                                               |
| App-Arten       | Öffentliche Apps im App Store, eigene Apps (Custom Apps) für einen einzelnen Händler                                                                 |
| Installation    | OAuth mit Scopes (z. B. `read_products`); der Händler sieht die Rechte und stimmt zu                                                                 |
| Schnittstellen  | Admin GraphQL API (neue öffentliche Apps seit 04/2025 nur GraphQL), Webhooks                                                                         |
| Im Admin        | Eingebettete App (iFrame) mit App Bridge und Session-Token, eigene Navigation                                                                        |
| Im Shop         | Theme-App-Erweiterungen: App-Blöcke und App-Embeds, die der Händler im Editor platziert                                                              |
| Pflichten       | Datenschutz-Webhooks (Datenauskunft, Kundendaten löschen, Shopdaten löschen), Abrechnung nur über die Billing-API                                    |
| Abrechnung      | Abo, einmalig oder nutzungsbasiert über Shopify; Shopify zahlt monatlich aus                                                                         |
| Abgabe          | 0 % auf die erste Mio. US-$ Umsatz (seit 06/2025 einmalig über die Laufzeit statt jährlich), darüber 15 %                                            |
| Prüfung         | Jede öffentliche App wird vor der Aufnahme geprüft (Installation, Sicherheit, Abrechnung, Listing)                                                   |
| Qualitätssiegel | „Built for Shopify“: strengere Vorgaben (Admin-Tempo nach Web Vitals, Einfluss auf das Shop-Tempo, Bewertungen) → besseres Ranking und Kennzeichnung |
| Listing         | Kategorien, Screenshots, Preise, Bewertungen nur von Händlern, die die App installiert hatten                                                        |

Quellen: [Revenue-Share-Änderung](https://shopify.dev/changelog/update-to-shopifys-app-developer-revenue-share),
[Built for Shopify](https://shopify.dev/docs/apps/store/built-for-shopify/criteria),
[Performance-Vorgaben](https://shopify.dev/changelog/performance-integration-and-category-specific-requirements-come-into-practice).

## Übertragung auf wawisys

### Beteiligte

- **Händler** installieren Apps, sehen die verlangten Rechte und zahlen über ihre wawisys-Rechnung.
- **Entwickler/Partner** (Agenturen, Freelancer, SaaS-Firmen) haben ein Partnerkonto unter
  `partner.wawisys.com`. Dort legen sie Apps an, bekommen Testfirmen und sehen ihre Umsätze.
- **wawisys** prüft Apps, betreibt den Marktplatz unter `apps.wawisys.com` (öffentlich, für
  Suchmaschinen), rechnet ab und zahlt aus.

### App-Arten

1. **Eigene App** – nur für eine Firma, ohne Prüfung. Das ersetzt langfristig die heutigen
   API-Schlüssel für Integrationen und ist der Einstieg für Agenturen.
2. **Öffentliche App** – im Marktplatz gelistet, geprüft, mit Abrechnung über wawisys.

### Technik – was es schon gibt und was dazukommt

| Baustein    | Heute in wawisys                                                       | Für Apps                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rechte      | API-Scopes und Rollen an einer Stelle (`packages/db/src/roles.ts`)     | Scopes je App, dieselbe Liste; der Händler stimmt bei der Installation zu                                                                                                                                                                                                                                                                                                                                                                     |
| Anmeldung   | OAuth 2.1 mit PKCE und Firmenwahl für den Claude-Connector             | Derselbe Server, erweitert um registrierte Apps mit Client-Secret; Token je Firma, beim Deinstallieren sofort ungültig                                                                                                                                                                                                                                                                                                                        |
| Daten       | REST-API `/api/v1` mit OpenAPI, Webhooks mit Signatur und Wiederholung | Unverändert nutzbar; Webhooks je App statt je Firma                                                                                                                                                                                                                                                                                                                                                                                           |
| Admin       | –                                                                      | **Admin-Erweiterungen:** App-Seite im iFrame unter „Apps“ im Menü, kurzlebiges Session-Token (JWT) statt Cookies, kleine JS-Brücke für Navigation, Hinweise und Bestätigungen (wie App Bridge)                                                                                                                                                                                                                                                |
| Shop        | Shop-Template mit festen Bereichen                                     | **Shop-Blöcke:** Der Händler setzt App-Blöcke an vorgesehene Stellen (Produktseite, Warenkorb, Fuß). Blöcke liefert die App als HTML-Schnipsel, die wawisys serverseitig abruft, zwischenspeichert und bereinigt einfügt. Fremdes JavaScript nur als ausgewiesenes, asynchrones „App-Embed“ mit Größen- und Tempo-Budget. So bleiben die Shops schnell, und Matomo, der Cookie-Banner und die Einwilligung bleiben unter Kontrolle des Shops. |
| Datenschutz | AV-Vertrag Händler ↔ wawisys                                           | Pflicht-Webhooks `customers/data_request`, `customers/redact`, `shop/redact`; App-Anbieter schließt mit dem Händler einen AV-Vertrag (Vorlage von wawisys), Datenschutzangaben im Listing                                                                                                                                                                                                                                                     |

### Abrechnung

- Apps rechnen **nur über wawisys** ab (wie Shopify): Abo (monatlich/jährlich), einmalig,
  nutzungsbasiert mit Obergrenze, Testzeitraum. Der Händler stimmt jeder Belastung im Admin zu.
- wawisys zieht den Betrag zusammen mit dem eigenen Abo ein und zahlt Entwicklern **monatlich**
  aus (Gutschrift, Mindestbetrag z. B. 25 €).
- **Vorschlag Abgabe** (Entscheidung Len): 0 % auf die ersten 250.000 € Umsatz je Partner über
  die gesamte Laufzeit, darüber 15 %. Das liegt unter Shopifys Grenze von 1 Mio. US-$, reicht
  aber für einen kleineren Markt und bleibt für Entwickler deutlich attraktiver als 20–30 % bei
  anderen Plattformen. Alternative wie Shopify: 0 % bis 1 Mio. €, danach 15 %.
- **Steuern und Recht** (vor dem Start mit Steuerberater klären): Rolle von wawisys als
  Vermittler oder Kommissionär, Gutschriftverfahren, Umsatzsteuer für Entwickler im EU-Ausland
  (Reverse Charge), Pflichten aus der P2B-Verordnung (EU 2019/1150: transparente Ranking-Kriterien,
  Beschwerdeweg, Begründung bei Sperrung) und dem Digital Services Act für Marktplätze.

### Prüfung und Qualität

- **Prüfung vor der Aufnahme:** Die Installation klappt, die verlangten Scopes passen zum Zweck,
  die Deinstallation räumt auf, Pflicht-Webhooks sind umgesetzt, die Abrechnung läuft nur über
  wawisys, die Admin-Seite ist mobil benutzbar (Regel 6), der Text ist deutsch und es gibt eine
  Datenschutzerklärung.
- **Siegel „Gebaut für wawisys“:** schnelle Admin-Seite, Shop-Blöcke ohne messbaren Einfluss auf
  das Shop-Tempo (Budget z. B. < 20 ms serverseitig, kein blockierendes JavaScript), Antwortzeit im
  Support, Bewertung ≥ 4. Das Siegel bringt ein besseres Ranking und eine Kennzeichnung.
- **Laufende Kontrolle:** Fehlerquote der Webhooks, Beschwerden, Sperren bei Verstößen mit
  Begründung (P2B).

### Marktplatz (apps.wawisys.com)

Kategorien, Suche, App-Seite mit Screenshots, Preisen, Rechten („Diese App darf: Bestellungen
lesen …“), Datenschutzangaben, Bewertungen nur von Firmen, die die App installiert hatten, und
„Installieren“, das in den Admin führt. Die Seiten werden serverseitig gerendert und haben eine
Sitemap, damit Suchmaschinen sie finden. Das Design lässt Len gerade erstellen.

### Shop-Blöcke: Daten statt HTML (entschieden mit F3, 02.01.2027)

Geplant waren HTML-Blöcke. Gebaut sind Daten (Titel, Text, Tabelle), die der Shop selbst darstellt:

- Fremdes HTML im Shop müsste gefiltert werden. Dafür wäre eine neue Bibliothek nötig, und jede Lücke
  darin träfe Kasse und Kundenkonto.
- Der Block passt immer zum Design des Shops, auch nach einem Wechsel des Designs.
- Was sich nicht als Text oder Tabelle sagen lässt, läuft als Seite der App in einem abgeschotteten
  iFrame, das erst nach einem Klick des Besuchers lädt.

## Phasen (Sprintplan, Phase F)

| Sprint                     | Inhalt                                                                                                                           | Ergebnis                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| F1 Partner und eigene Apps | Partnerkonto, App anlegen, Client-ID/Secret, OAuth-Installation mit Scopes für die eigene Firma, Webhooks je App, Deinstallation | Eine Agentur verbindet ihre Integration ohne API-Schlüssel |
| F2 Admin-Erweiterungen     | Menüpunkt „Apps“, iFrame-Seite, Session-Token, JS-Brücke, Testfirmen für Partner                                                 | App-Seite erscheint mobil und am Desktop im Admin          |
| F3 Shop-Blöcke             | Block-Stellen auf der Artikelseite, im Hintergrund abgeholte Daten statt HTML, interaktive Seite erst nach Klick                 | Eine App zeigt eine Größentabelle auf der Artikelseite     |
| F4 Marktplatz              | Listing, Prüfung, Bewertungen, `apps.wawisys.com` nach Lens Design                                                               | Erste geprüfte App ist öffentlich installierbar            |
| F5 Abrechnung              | Billing-API (Abo, einmalig, nutzungsbasiert), Zustimmung im Admin, Einzug, Gutschrift und Auszahlung                             | Erste bezahlte App, erste Auszahlung                       |

Voraussetzung für F5: wawisys hat ein eigenes Abo-Modell für Händler (Konzept: Geschäftsmodell
noch offen) und ein Zahlungskonto für Einzüge.

## Offene Entscheidungen (Len)

1. Abgabe: 0 % bis 250.000 € und danach 15 % oder wie Shopify 0 % bis 1 Mio. €.
2. ~~Registrierungsgebühr für Partner~~ – entschieden am 01.01.2027: keine.
3. ~~Eigene Apps (F1) vor dem Marktplatz freigeben?~~ – entschieden am 01.01.2027: ja. Jede Firma ab
   Tarif Shop legt sie in ihrer Verwaltung an, das Portal `partner.wawisys.com` kommt später
   ([EIGENE-APPS.md](EIGENE-APPS.md)).
4. Erste eigene Apps von wawisys als Vorzeigebeispiele (z. B. Bewertungen, Newsletter)?
5. Steuerliche Rolle beim Einzug und Auszahlen (mit Steuerberater).
