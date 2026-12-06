# Entscheidungen

Abweichungen vom Startprompt im Konzept und Festlegungen, die nicht aus dem Code hervorgehen.

## 2026-10-24 – Phase A

1. **Next.js 16 statt 15.** 16.4 ist die aktuelle Hauptversion; `src/proxy.ts` ersetzt dort die
   Middleware. Gleiche Basis wie wytboard.
2. **Better Auth statt Auth.js** (von Len am 25.10. bestätigt). Der Startprompt nennt Auth.js. Auth.js v5
   ist weiterhin nur als Beta erschienen; wytboard und inhouseticket laufen auf Better Auth, und
   der Claude-MCP-Server (Phase E) soll „nach demselben Muster“ entstehen – dort über
   `@better-auth/oauth-provider`. Better Auth ist in `apps/admin/src/lib/auth.ts` gekapselt; ein
   Wechsel zurück beträfe diese Datei, die Auth-Tabellen und die Login-Aktionen.
3. **Tenant erst nach bestätigter Adresse.** Better Auth antwortet bei schon registrierten
   Adressen absichtlich gleich wie bei neuen. Firmenname und Slug liegen deshalb bis zur
   Bestätigung am Konto (`user.signup_company`, `signup_slug`), der Tenant entsteht in
   `afterEmailVerification`. Ist der Slug bis dahin vergeben, führt die App auf `/onboarding`.
4. **Hosting: mittwald** (Len, 25.10.), Container-Stack im Projekt WAWIWU wie bei wytboard.
   Postgres läuft als Container im Stack (eigenes Image mit Rollen), kein Supabase/Neon.
   Anleitung: [DEPLOYMENT.md](DEPLOYMENT.md).
5. **Uploads vorerst im Dateisystem** (`STORAGE_DIR`, ausgeliefert unter `/media/…`, nur PNG/JPG/WebP
   nach Dateisignatur). Object Storage + CDN folgt mit den Produktbildern in Phase B.
6. **UI-Komponenten von Hand im shadcn-Stil** (`packages/ui`) statt per `shadcn`-CLI; weitere
   shadcn-Komponenten lassen sich später dazukopieren.
7. **Shops direkt unter `wawisys.com`** (Len, 25.10.): `<slug>.wawisys.com` statt
   `<slug>.shops.wawisys.com` – `*.shops` ließ sich bei mittwald nicht anlegen, eine Wildcard
   direkt unter der Domain ist laut mittwald-FAQ möglich. `demo.wawisys.com` ist unser Demo-Shop
   zum Vorstellen bei Kunden. Händler leiten ihre eigene Domain per DNS-Eintrag auf ihre
   Subdomain (Phase D). Weil Shops und eigene Dienste denselben Namensraum teilen, sperrt
   `RESERVED_SLUGS` (`packages/db/src/slug.ts`) Namen wie `app`, `mcp`, `demo`, `hello` und `mail`.
   Lokal entsprechend `<slug>.localhost:3101`.
8. **Ein Ingress pro Shop statt Wildcard** (25.10.): Das mStudio lehnt `*.wawisys.com` als „keine
   gültige Subdomain“ ab. Die Admin-App legt deshalb für jeden Shop `<slug>.wawisys.com` über die
   mittwald-API an (`apps/admin/src/lib/shop-domains.ts`): nach jeder Shop-Anlage und alle
   10 Minuten als Abgleich, fehlende werden nachgeholt. mittwald setzt DNS und Zertifikat selbst,
   ein neuer Shop ist nach 1–2 Minuten erreichbar. Dafür braucht der Admin-Container ein
   mittwald-API-Token (`MITTWALD_API_TOKEN`) – ⚠ das Token darf alles, was Lens Konto darf.
9. **Hintergrund-Jobs: eigene kleine Warteschlange in Postgres** (Len: „Variante 1“, 25.10.).
   Tabelle `jobs` mit RLS, Abholen über `claim_job()` (SECURITY DEFINER, `FOR UPDATE SKIP LOCKED`),
   Worker im Admin-Prozess (`apps/admin/src/lib/jobs/worker.ts`). Statt pg-boss, weil pg-boss ein
   eigenes Schema mit Besitzerrechten anlegt und seine Tabellen keine RLS hätten. Hängt ein Job
   länger als 15 Minuten, wird er erneut aufgenommen (höchstens 3 Versuche). Ein eigener
   Worker-Container ist später möglich, ohne den Code zu ändern.
10. **Varianten: Teilmenge der Kombinationen** (25.10.): Ein Artikel muss nicht jede Kombination
    anbieten (z. B. kein „M / Rot“). Nötig für Importe aus Shopify & Co.; im Formular
    „Nicht anbieten“ und „wieder aufnehmen“ je Kombination.
11. **REST-API: Anlegen und Aktualisieren per SKU** (25.10.): `POST /api/v1/products` gleicht wie der
    CSV-Import per SKU ab (gleiche Logik, `applyGroup`) – Importer in Phase E und eigene Skripte
    verhalten sich damit identisch. `stock` im Body ist der Zielbestand und wird als Korrektur
    gebucht. Das Limit (120 Anfragen/Minute je Schlüssel) zählt im Speicher des Admin-Prozesses;
    bei mehreren Admin-Containern in Postgres zählen.
12. **Webhooks als Outbox** (25.10.): Ereignisse werden in der Transaktion der Änderung als Jobs
    eingereiht (keine verlorenen oder falschen Meldungen), signiert mit HMAC-SHA256 (Header
    `X-Wawisys-Signature: t=…,v1=…`), bis zu 6 Versuche (1 Min. … 12 Std.). Ziele werden gegen
    interne Adressen geprüft (SSRF), Weiterleitungen nicht verfolgt; das Geheimnis liegt mit
    AES-256-GCM verschlüsselt in der Datenbank. Bekannte Lücke: DNS kann sich zwischen Prüfung
    und Aufruf ändern (DNS-Rebinding) – vor öffentlichen Apps (Phase F) die Verbindung auf die
    geprüfte IP festnageln.
13. **Shops vor dem Livegang als Vorschau sichtbar** (25.10.): Bis die Rechtstexte stehen (Sprint
    C6), zeigt die Storefront Shops mit Status `draft` mit einem deutlichen Hinweis „Vorschau – noch
    nicht geöffnet“, mit `noindex` und gesperrter robots.txt. So lassen sich Shop und Demo-Shop
    zeigen; Bestellungen sind ohnehin erst ab C3 möglich. In C6 wird entschieden, ob der
    Wartungsmodus für Besucher zusätzlich eine Sperrseite bekommt.
14. **Shop-Theme ohne Code** (25.10.): ein Template, Händler wählen zwei Farben (Kontrast wird
    geprüft), eines von drei Schriftpaaren, Banner und Vorteile-Leiste (`packages/db/src/theme.ts`).
    Shops sind immer hell. Preise im Shop in der Textschrift mit Tabellenziffern, nicht in Mono.
15. **Warenkorb auf dem Server** (25.10.): Körbe liegen in der Datenbank (`carts`, `cart_items`,
    RLS), im Browser nur die zufällige Korb-ID in einem httpOnly-Cookie je Shop – technisch
    notwendig, daher ohne Einwilligung. Mengen werden beim Hinzufügen auf den Bestand begrenzt;
    reserviert wird erst beim Bestellen (C3). Offen: ein Job, der Körbe ohne Änderung seit
    30 Tagen löscht (spätestens zum Livegang C6).
16. **Bestellungen** (25.10.): Bestellen ist eine Transaktion (`placeOrder` in
    `packages/db/src/queries/orders.ts`): Bestellung mit Positionen als Schnappschuss (Titel, SKU,
    Preis, Steuersatz), Bestand als Verkauf buchen – reicht er nicht mehr, wird alles
    zurückgerollt –, Kunde per E-Mail finden oder anlegen, Korb löschen, Webhook `order.created`
    und Mails als Jobs. Nummern je Tenant ab 1001 (Advisory-Lock). Steuer ist in Bruttopreisen
    enthalten und wird je Zeile gerundet; der Versand wird anteilig wie die Waren besteuert.
    Die Statusseite `/bestellung/<token>` braucht kein Login, nur den zufälligen Link aus der Mail.
    Shops im Entwurf nehmen **Testbestellungen** an (`orders.test`, sichtbar markiert), damit
    Händler und Demo den Ablauf vorführen können. Erste Zahlart ist Vorkasse (IBAN im
    Firmenprofil); Stripe, Mollie und PayPal folgen hinter derselben Auswahl.
17. **Mollie zuerst, Schlüssel je Händler** (25.10., Len): Abweichend vom Konzept (Stripe
    Connect zuerst) startet die Kartenzahlung mit Mollie. Jeder Händler trägt seinen eigenen
    API-Schlüssel unter Mehr → Zahlung ein (geprüft bei Mollie, verschlüsselt mit
    `PAYMENT_SECRET`, das die Storefront statt `AUTH_SECRET` bekommt). Keine Partnerfreigabe nötig;
    Mollie Connect (OAuth, Gebühr für wawisys) kommt, wenn fremde Händler dazukommen. Shops im
    Entwurf bieten Mollie nur mit `test_…`-Schlüssel an, geöffnete nur mit `live_…`. Bei Online-
    Zahlung gehen die Mails erst bei „bezahlt“ raus; Abbruch, Ablauf oder Fehler stornieren die
    Bestellung, buchen den Bestand zurück und legen die Artikel wieder in den Korb. Den Status
    fragen wir immer selbst bei Mollie ab (Webhook und Rückkehr des Kunden), weil Mollie-Webhooks
    nicht signiert sind. Stripe und PayPal folgen hinter derselben Zahlartenauswahl.
18. **Bestellabwicklung** (25.10.): Übergänge neu → bezahlt (Vorkasse von Hand, Mollie
    automatisch) → versendet (Versanddienst und optional Sendungsnummer, Mail an den Kunden);
    neu oder bezahlt → storniert (Bestand zurück, Mail an den Kunden). Versendetes wird nicht
    storniert – Retouren und Teilerstattungen kommen später. Bei bezahlter Mollie-Bestellung wird
    **zuerst bei Mollie erstattet**, erst danach storniert; lehnt Mollie ab, bleibt die Bestellung
    unverändert. Bei Vorkasse überweist der Händler selbst zurück. Stornieren dürfen nur Inhaber
    (es geht um Geld), Zahlung bestätigen und versenden auch Mitarbeiter. Das Dashboard zählt
    Umsatz nach Zahlungstag (Berliner Zeit); vor der Eröffnung mit Testbestellungen, gekennzeichnet.
19. **Rechnungen** (25.10.): Die Rechnung entsteht beim Versand (Lieferdatum = Versandtag, § 14
    Abs. 4 UStG) und geht als PDF an die Versandmail. Nummern fortlaufend je Tenant (`RE-00001`),
    Testbestellungen in eigener Reihe (`TEST-00001`, sichtbar als „Testrechnung“), damit keine
    Lücken in der echten Reihe entstehen. Alle Angaben werden beim Erstellen eingefroren
    (`invoices.data`) und die PDF unter `invoices/` im Speicher abgelegt – nicht über `/media`
    erreichbar; Kunden laden sie über den geheimen Link der Statusseite. Die App darf Rechnungen
    nur anlegen und lesen (UPDATE/DELETE entzogen, GoBD); Korrekturen kommen später als
    Stornorechnung. Fehlen im Firmenprofil Anschrift oder Steuernummer/USt-ID, warnt die
    Bestellseite; Versand geht trotzdem, die Rechnung wird nachgeholt. `InvoiceData` folgt den
    Begriffen der E-Rechnung (EN 16931), XRechnung/ZUGFeRD ist damit nur ein weiteres Format.
    PDF mit `pdf-lib` (reines JavaScript, Standardschrift Helvetica).
20. **Rechtstexte, Widerrufsfunktion, Livegang** (25.10.): Impressum (aus dem Firmenprofil plus
    Ergänzungen) und „Versand & Zahlung“ (aus Versandzonen mit Lieferzeit und Zahlarten) entstehen
    automatisch. AGB, Widerrufsbelehrung und Datenschutz schreibt der Händler. Für die
    Widerrufsbelehrung gibt es das gesetzliche Muster mit Firmendaten, einschließlich
    Gestaltungshinweis 3 in der Fassung ab 19.06.2026 (BGBl. 2026 I Nr. 28). Für AGB und
    Datenschutz gibt es keine Vorlagen – keine Rechtsberatung, Verweis auf Rechtstexte-Dienste.
    Die **Widerrufsfunktion nach § 356a BGB** steht hervorgehoben im Fuß jeder Shop-Seite
    („Vertrag widerrufen“): ein Formular mit Name, Vertrag und E-Mail, dann „Widerruf bestätigen“.
    Die Eingangsbestätigung mit Inhalt, Datum und Uhrzeit geht sofort per Mail raus, der Händler
    bekommt einen Hinweis. Widerrufe sind unveränderbar gespeichert und der Bestellung
    zugeordnet, wenn Nummer und E-Mail passen. Die Bestellbestätigung trägt AGB und
    Widerrufsbelehrung (§ 312f Abs. 2 BGB). Eröffnen geht nur, wenn die Pflichtpunkte erledigt
    sind: Firmenprofil, die drei Texte, Versandzone und eine Zahlart für echtes Geld; der Server
    prüft das erneut. Entscheidung zu Punkt 13: Shops im Entwurf bleiben als Vorschau sichtbar,
    ohne Sperrseite. Kein Cookie-Banner, solange es kein Tracking gibt (nur das technisch
    notwendige Korb-Cookie). Körbe, die 30 Tage unverändert sind, löscht der Worker stündlich.
21. **Backup** (25.10.): Das Projekt-Backup von mittwald sichert alle Volumes. Dazu kommt ein
    täglicher `pg_dump` (Dienst `backup`), weil eine Dateikopie der laufenden Datenbank nicht
    sicher konsistent ist (docs/DEPLOYMENT.md).
22. **Eigene Domains der Händler** (25.10.): Der Händler trägt drei DNS-Einträge ein:
    einen A-Record auf die Ingress-IP von mittwald (`45.144.186.31`, `SHOP_INGRESS_IP`), den TXT
    `domainVerification=<Projekt-ID>` am Hostnamen für mittwald und unseren TXT
    `_wawisys-verify.<domain>` mit einem Token je Shop. Kein CNAME, weil am selben Namen sonst
    kein TXT stehen darf. mittwalds Nachweis ist für alle Shops gleich und belegt nicht, welchem
    Händler die Domain gehört, daher unser eigener. Ablauf als Job alle 5 Minuten, 72 Stunden
    lang: Token und A-Record stimmen → `verified` (die Storefront liefert aus) → Ingress anlegen,
    mittwald prüft seinen TXT → Zertifikat da → `active`. Die erste aktive Domain wird
    Hauptadresse; die Subdomain leitet dann dauerhaft weiter.
    Nachtrag 25.10. (Len, Umzug eines bestehenden WooCommerce-Shops): Hauptdomains sind ausdrücklich vorgesehen.
    Zu `firma.de` wird `www.firma.de` automatisch mit angelegt, und umgekehrt. **Jede**
    Adresse außer der Hauptadresse leitet dauerhaft dorthin: die Subdomain, `www` und weitere
    Domains. Hauptadresse wird die zuerst eingetragene Domain, sobald sie ihr Zertifikat hat,
    nicht die, die zufällig früher fertig ist. Next.js antwortet dafür mit 308
    statt 301, beides heißt „dauerhaft“. Route-Handler wie der Mollie-Webhook leiten nicht weiter.
    Erprobt am 25.10.: Ein Ingress für eine fremde Domain entsteht abgeschaltet
    (`isEnabled: false`, `ownership.verified: false`) und bleibt es bis zum Nachweis. Ein
    dokumentiertes Limit für die Zahl der Ingresses gibt es nicht; die API antwortet bei zu vielen
    Aufrufen mit 429, dann versucht es der nächste Lauf erneut. Offen: Ob mittwald seinen TXT am
    Hostnamen oder an der Hauptdomain erwartet, klärt der erste echte Test.
23. **Erster Importer: Shopify** (25.10., Len). Zugang nur lesend über die Admin GraphQL API
    (Version 2026-07, Abfragen gegen das Schema geprüft). Neue Custom Apps im Shopify-Admin gibt
    es seit 2026 nicht mehr. Der Händler legt deshalb im Dev Dashboard eine eigene App mit
    `read_products`, `read_inventory` und `read_customers` an und gibt wawisys Client-ID und
    Secret. wawisys holt damit per Client Credentials Grant ein Token, das 24 Stunden gilt. Das
    geht nur, wenn App und Shop in derselben Organisation liegen. Das Token einer alten Admin-App
    (`shpat_…`) geht weiterhin. Der Zugang liegt verschlüsselt (AUTH_SECRET). Eine offizielle
    wawisys-App mit „Mit Shopify verbinden“ (OAuth) kommt später und braucht ein Shopify-
    Partnerkonto.
    **Übernommen werden:** Artikel mit Optionen und Varianten, Preise (netto in brutto
    umgerechnet, wenn der Shop netto führt), Bestand (negativ wird 0), Barcode als EAN (nur
    gültige), Bilder (nur von cdn.shopify.com, mit Alt-Text), erste Kollektion bzw. Produkttyp
    als Kategorie, Status sowie Kunden mit E-Mail (vorhandene bleiben unverändert).
    **Abgleich:** Der Shopify-Handle wird zum Slug. Steuersätze kennt Shopify nicht je Artikel,
    daher gilt ein Standardsatz mit Ausnahmen je Produkttyp. Abgeglichen wird per SKU, wie beim
    CSV-Import. Fehlende SKUs werden `SHOPIFY-<Variant-ID>`, doppelte bekommen die
    Artikel-ID angehängt. `import_refs` merkt sich, was schon übernommen ist. Der Import ist
    wiederholbar und dient bis zum Umzugstag als Abgleich, ohne Dubletten.
    **Weiterleitungen:** Alte Adressen kommen in `redirects` (`/products/…`, `/collections/…`,
    `/collections/all`, `/cart`, `/search`). Die Storefront prüft sie, bevor sie 404 meldet.
    Bestellungen bleiben in Shopify (Archiv dort).
24. **WooCommerce als zweite Quelle, gemeinsamer Umzugs-Ablauf** (25.10., Len: „E2 weiter mit
    woocommerce“). REST-API v3, Schlüssel „Lesen“ aus WooCommerce. Basic-Auth, bei 401 (manche
    Hoster entfernen den Header) die Schlüssel als Parameter, nur über https.
    **Schutz:** Die Shop-Adresse gibt der Händler an und wird vor jedem Lauf gegen interne Ziele
    geprüft (SSRF wie bei Webhooks). Bilder kommen nur vom Shop selbst (mit/ohne www).
    **Übernahme:** einfache und variable Artikel. Merkmale mit „für Varianten“ werden Optionen,
    andere Merkmale nicht. Varianten mit „beliebigem“ Wert lassen sich nicht abbilden und werden
    mit Hinweis übersprungen, ebenso gruppierte und externe Artikel. Variantenbilder hängen an
    ihrer Variante. Die Steuerklassen (Sätze für DE) werden als Vorschlag übernommen. Nicht
    geführter Bestand wird 0 und erscheint als Hinweis. EAN kommt aus `global_unique_id`.
    **Weiterleitungen:** Alte Adressen aus dem Permalink, Kategorien unter `/product-category/`
    und `/produkt-kategorie/`, dazu `/shop`, `/warenkorb`, `/cart`, `/checkout`. Die Produkt-
    und Kategorieseite prüft die Weiterleitungen vor 404 (falls ein alter Slug kollidierte).
    **Gemeinsamer Ablauf:** Jede Quelle ist ein Adapter (`apps/admin/src/lib/importers`). Probelauf,
    Abgleich, Bilder, Kunden, Bericht und Weiterleitungen laufen in einem Job
    (`lib/jobs/shop-import.ts`). Der Shopify-Import nutzt denselben Ablauf; das ist erneut
    getestet. Weitere Quellen (Shopware 6, plentyONE, weclapp) brauchen nur einen Adapter.
25. **Shopware 6 als dritte Quelle** (25.10., Len). Admin-API über eine Integration (Zugangs-ID
    `SWIA…` und Schlüssel). Der Händler gibt ihr eine Rolle mit Leserechten. Token per OAuth
    Client Credentials, 10 Minuten gültig, wird erneuert. Gelesen wird über die Search-API mit
    Varianten, Medien, Kategorien und SEO-Adressen.
    **Übernahme:** Varianten sind eigene Artikel und erben leere Felder (Preis, Steuer, Bilder)
    vom Hauptartikel. Preis in der Systemwährung, brutto. Steuersatz je Artikel aus Shopware;
    der Standardsatz gilt nur, wenn einer fehlt. Eigenschaftsgruppen werden Optionen, in ihrer
    Reihenfolge. Bei mehreren Kategorien zählt die tiefste. Variantenbilder hängen an ihrer
    Variante.
    **Weiterleitungen:** alle nicht gelöschten SEO-Adressen von Artikel, Varianten und
    Kategorie, dazu die technischen `/detail/<id>` sowie `/checkout/cart`, `/checkout/confirm`,
    `/search` und `/account`.
    **Schutz:** Die Shop-Adresse wird gegen interne Ziele geprüft. Bilder kommen vom Shop und
    seinen Subdomains, weil Shopware Medien oft auf `media.…` legt.
26. **Claude-MCP als Route der Admin-App** (25.10., Len: „E3“; Muster aus wytboard ADR-008).
    Statt eigener Domain `mcp.wawisys.com` läuft der Server unter `https://app.wawisys.com/mcp`:
    Better Auth, Rechte und Datenbank sind dort schon da – ein Container und ein Zertifikat
    weniger. Offizielles SDK `@modelcontextprotocol/sdk` 1.32.0, Streamable HTTP, zustandslos
    mit JSON-Antworten.
    **Werkzeuge:** die acht aus dem Konzept (`wawisys_search_products`, `…_upsert_product`,
    `…_adjust_stock`, `…_low_stock`, `…_list_orders`, `…_update_order`, `…_sales_report`,
    `…_import`). Schreibende sind als solche markiert, damit Claude vorher nachfragt.
    **Bewusst nicht dabei:** Storno und Erstattung (Geld) und Einstellungen. Den Umzug starten
    nur Inhaber bzw. ein Schlüssel mit allen Rechten.
    **Zugang 1 – API-Schlüssel** (`wws_…`) mit ihren Berechtigungen je Werkzeug, für Claude
    Code und Desktop. Die API-Schlüssel-Seite zeigt den fertigen Befehl `claude mcp add`.
    **Zugang 2 – OAuth 2.1** für den claude.ai-Connector:
    - `@better-auth/oauth-provider` 1.7.12, offene Registrierung, PKCE (S256), Tokens nur als
      SHA-256-Hash, gültig nur für genau `/mcp` (RFC 8707). Discovery unter `/.well-known/…`
      (RFC 8414/9728), 401 mit `resource_metadata`.
    - Die Anmeldeseite kehrt nach Passwort oder Anmeldelink zur OAuth-Anfrage zurück.
    - Die Zustimmungsseite `/oauth/consent` zeigt den Host der Weiterleitung:
      claude.ai/claude.com als „Adresse von Anthropic“, alles andere mit Warnung und
      Pflicht-Häkchen. Dort wählt die Person auch die Firma (`oauth_tenant`, RLS).
    - Die Prüfung jedes Tokens läuft über die SECURITY-DEFINER-Funktion
      `mcp_oauth_actor(hash, resource)`: nur gültige, nicht widerrufene Tokens dieser Ressource,
      aktive Apps, nur solange die Person Mitglied ist. Die Rolle wird bei jeder Anfrage neu
      gelesen.
    - Trennen unter Mehr → API-Schlüssel löscht Zuordnung, Zustimmung und Tokens.
      **Grenzen und Protokoll:** Anfrage 1 MB, 20 Nachrichten je Batch, Limit je Token wie die
      REST-API. Je Werkzeug eine Zeile `[mcp] {tool, tenant, token, ok, ms}`, nie Inhalte.
27. **Team und Rollen** (26.10., Len: „C7 Team und Rollen“). Sechs feste Rollen statt frei
    konfigurierbarer Rechte: Inhaber, Verwaltung, Lager, Versand, Buchhaltung, Kundenservice.
    Die Rechte stehen an einer Stelle (`packages/db/src/roles.ts`) und gelten gleich für Admin,
    REST-API und Claude: Seiten und Server-Aktionen prüfen `requirePermission(…)`, das Menü
    blendet aus, was die Rolle nicht darf. Claude bekommt über den Connector genau die Rechte
    der Rolle (vorher: Mitarbeiter = alles außer Umzug); API-Schlüssel behalten ihre Scopes,
    `orders:write` heißt bezahlt markieren und versenden, nie stornieren.
    **Einladung:** Link per Mail, 7 Tage gültig, nur für die eingeladene Adresse; in der
    Datenbank nur der SHA-256-Hash. Eine neue Einladung an dieselbe Adresse ersetzt die alte.
    Ohne Konto legt die Person auf der Einladungsseite Name und Passwort fest – die Adresse gilt
    als bestätigt, weil der Link nur in der Mail an sie steht. Mit Konto meldet sie sich an
    und tritt bei. Annehmen läuft über die SECURITY-DEFINER-Funktion `accept_invitation`.
    **Schutz:** Der letzte Inhaber kann weder herabgestuft noch entfernt werden; sich selbst
    entfernt man nicht. Entfernen löscht Mitgliedschaft und Claude-Firmenwahl sofort; jede
    Anfrage liest die Rolle neu. Der Verlauf (`team_events`) ist für die App nur
    lesend und einfügend.
28. **Warenwirtschaften als Umzugsquellen: weclapp, plentyONE, Billbee** (26.10., Len: „jetzt
    die wawi anbindungen“). Gleicher Ablauf wie bei den Shops (Mehr → Umzug), nur lesend. Den
    Abgleich, die Bilder und die Weiterleitungen übernimmt wie bisher der gemeinsame Job.
    **weclapp:** REST-API v2 unter `https://<firma>.weclapp.com`, API-Token eines eigenen
    Benutzers mit Rolle nur „Lesen“. Varianten fasst ein Variantenartikel zusammen. Preise kommen
    aus GROSS1, sonst aus NET1 plus Steuer (Steuerart → Satz über `tax/findSalesTax`). Bilder gibt
    es nur mit Token – der Job schickt dafür Kopfzeilen der Quelle mit. Kein Shop, also keine
    Weiterleitungen.
    **plentyONE:** REST unter der Systemadresse, Anmeldung mit einem Backend-Benutzer, der nur
    REST-Leserechte hat. Erst ab Vertrag Expand. Preise sind brutto (Standard-Verkaufspreis, sonst
    der Preis der Hauptvariation). Varianten sind die Variationen mit Attributen. Je Artikel
    gibt es zwei Abrufe (Variationen, Texte); bei 200 je Minute wartet der Client am Limit.
    Weiterleitungen alter plentyShop-Adressen: `/<urlPath>_<Artikel>[_<Variation>]`,
    `/<urlPath>/a-<Artikel>`, Kategorien nach `nameUrl`.
    **Billbee:** `api.billbee.io` mit dem Entwicklerschlüssel von wawisys (`BILLBEE_API_KEY`,
    bei Billbee je Anwendung beantragt) und Basic-Auth aus Benutzer und API-Passwort des
    Händlers. Ohne Schlüssel bleibt Billbee aus. Billbee kennt keine Varianten, jede SKU wird ein
    Artikel. Höchstens 2 Abrufe je Sekunde und Endpunkt. Bilder liegen meist bei den
    angebundenen Shops – jede Bildadresse wird vor dem Laden wie ein Webhook gegen interne Ziele
    geprüft.
    **Gemeinsam:** Stücklisten, Sets und Dienstleistungen werden nicht übernommen (Hinweis im
    Bericht). Steuersätze außer 19/7/0 % werden zum Standardsatz, mit Hinweis. Ein echter Test
    gegen jedes System steht aus; gebaut ist nach den offiziellen OpenAPI-Beschreibungen.

29. **Shop-Tempo ohne Seiten-Cache** (26.10., Sprint C9). Gemessen statt vermutet: Die
    Shop-Seiten antworten in 50 ms, das LCP bremste allein das Client-JavaScript (Gegentest
    ohne Skripte: LCP 3,0 → 2,0 s simuliert). Ein Cache mit gezieltem Leeren hätte alle
    Schreibwege (Admin, REST-API, Claude, Umzug, Bestellungen) an den Shop koppeln müssen und
    bringt hier nichts; er kommt erst, wenn die Antwortzeit messbar wird. Stattdessen: LCP-Bild
    per Preload mit hoher Priorität, `cx` statt tailwind-merge im Shop (sich widersprechende
    Klassen dürfen dort nicht gemeinsam vorkommen). Lighthouse lokal mit
    `--throttling-method=devtools` messen – die Simulation auf localhost rechnet die Skripte
    dem LCP zu, weil sie dort vor dem ersten Zeichnen fertig sind.

30. **Marketing-Seite als eigene App `apps/web`** (26.10., Len: Auftrag in
    `docs/design/PROMPT-CLAUDE-CODE.md`). Statisch gerendert, ohne Datenbank und ohne Login, eigenes
    Image und eigener Container – fällt sie aus, laufen Admin und Shops weiter, und ein Fehler auf
    der Marketing-Seite kann keine Kundendaten berühren. Kein Tracking und kein Cookie-Banner;
    Matomo aus Phase M ist zurückgestellt. Texte nur mit belegten Aussagen: Die Vorlage nannte
    Stripe und PayPal als fertige Anbieter und `/signup` als Adresse – auf der Seite stehen
    Mollie und Vorkasse („Stripe und PayPal folgen“) und `/registrieren`. Neue Tokens für die
    dunklen Sektionen (`ink-*`) und für kleinen Text auf Tönungen (`brand-text`, `info-text`,
    `warning-text`), weil `brand` auf `brand-soft` bei 11 px nur 4,2:1 erreicht (DESIGN.md).

31. **App-Marktplatz, erster Teil: Katalog und eigene Apps** (26.10., Len: Auftrag in
    `docs/design/PROMPT-CLAUDE-CODE.md`, Prompt 2; Katalog in eigenem Paket und neues Recht
    `apps:write` von Len gewählt). Der Katalog ist Code (`packages/apps`) – die Marketing-Seite
    braucht so keine Datenbank, und ein ungültiger Eintrag bricht schon die Tests. Die Liste
    steht öffentlich unter `wawisys.com/apps` statt unter `apps.wawisys.com` (F4) – eine Domain
    weniger, solange es nur eigene Apps gibt. `app_installations` ist zugleich der Verlauf: Die
    App-Rolle darf nur `uninstalled_at`/`uninstalled_by` ändern und nichts löschen. Was eine App
    heute „darf“, ist die Freigabe beim Installieren; die eigenen Apps laufen weiter über ihre
    Seiten mit den Rechten der Person – Tokens je App, die diese Freigabe durchsetzen, kommen mit
    OAuth (F1, zweiter Teil). Gegenüber der Vorlage: Stripe und PayPal stehen auf „Bald“ statt
    „Eingebaut“, Sendcloud ist eine wawisys-App (Sprint P1) statt eines erfundenen Partners,
    und die neuen Rechte der Vorlage (`invoices:*`, `discounts:write`, `orders:write`,
    `storefront:blocks`) fehlen, bis es die Funktionen gibt.

32. **Preise: drei Tarife ohne Umsatzbeteiligung** (26.10., Len). Start 1,90 €/Monat oder
    10 €/Jahr, Shop 12,90 € oder 100 €, Team 29,90 € oder 250 €, jeweils zzgl. 19 % USt, monatlich
    kündbar; Leistungen je Tarif in `apps/web/src/lib/pricing.ts` – einzige Quelle für Karten,
    FAQ und strukturierte Daten. Es gibt keine Testphase, deshalb heißen alle Knöpfe „Jetzt
    starten“. Die Seite verspricht mehr, als das Produkt heute durchsetzt: Registrierung ohne
    Tarifwahl, keine Abrechnung, keine Grenzen für Bestellungen, Artikel und Nutzer, und die
    Shops zeigen schon heute keinen wawisys-Hinweis. Das braucht einen eigenen Sprint, bevor
    Tarife verkauft werden. Angekündigte Apps zeigen „Preis folgt“ statt eines Platzhalters.

33. **Abrechnung der Tarife nur über PayPal** (26.10., Len). Händler zahlen ihr Abo über
    PayPal-Abonnements (Subscriptions-API, ein Plan je Tarif und Zahlungsrhythmus); die
    Zahlungen ihrer Kunden laufen davon getrennt über Mollie. Geplant in Phase T (SPRINTPLAN).
    Nachgetragen am selben Tag (Len): Preise netto, PayPal zieht brutto ein (netto + 19 % USt);
    Demo und nordfaden bleiben kostenlos; der Start-Shop zeigt „Shop mit wawisys“; nach einer
    fehlgeschlagenen Zahlung 30 Tage Frist, dann wird der Shop geschlossen, die Daten bleiben.

34. **PayPal-Abos: zwei Pläne, Betrag je Abschluss** (26.10., Sprint T1; Vorlage wanalyse S16).
    Bei PayPal liegt je Takt ein Plan (monatlich, jährlich) mit 19 % USt obendrauf; jeder
    Abschluss setzt seinen Nettobetrag aus `packages/db/src/plans.ts`. So bleibt eine Preisänderung
    eine Zeile im Code, laufende Abos behalten ihren Preis. PayPal ist die Wahrheit: Rückkehr und
    Webhook lösen nur einen Abgleich aus, die beim Anlegen mitgegebene Firma (`custom_id`) wird
    gegengeprüft. Der Webhook findet die Firma über die schmale Funktion
    `subscription_tenant(paypal_id)`. Lokal gibt es keinen Webhook (PayPal erreicht localhost
    nicht) – dort reicht der Abgleich nach der Rückkehr. Tarifwechsel kommen mit T2; bis dahin
    gibt es ein neues Abo erst, wenn kein anderes mehr gilt, damit nichts doppelt abgebucht wird.

35. **Entwicklerregeln und Sicherheitsprüfung** (26.10., Len). wawisys bekommt eigene
    Entwicklerregeln (`docs/ENTWICKLERREGELN.md`, gekürzt aus inhouseticket und wanalyse), und die
    CI prüft zusätzlich die ganze Git-Historie auf Geheimnisse (gitleaks, das Repo ist öffentlich)
    und die Abhängigkeiten auf Lücken ab „hoch“; Dependabot schlägt Updates vor. Aus der
    Sicherheitsprüfung des Codes am selben Tag folgten:
    - **Abrufe von Nutzer-Adressen nur über `safeFetch`** (`apps/admin/src/lib/safe-fetch.ts`,
      Node `https.request` mit eigener DNS-Auflösung, keine neue Abhängigkeit). Die Sperre
      interner Ziele sitzt im Verbindungsaufbau – eine Prüfung vorab ließe DNS-Rebinding durch.
      Verworfen: undici als Abhängigkeit (`connect.lookup`), weil Bordmittel reichen.
    - **API-Schlüssel hängen an der Person, die sie angelegt hat**: Sie gelten nur, solange sie
      im Team ist und Schlüssel führen darf, und nie mit mehr Rechten als ihre heutige Rolle
      (Migration 0039, `scopesWithinRole`). Verworfen: Schlüssel beim Entfernen widerrufen –
      deckt das Herabstufen nicht ab und ginge bei einem vergessenen Aufruf verloren.
    - **Eigenes Limit für Anmeldung, Magic Link und Registrierung** je E-Mail-Adresse und IP
      (`lib/auth-limit.ts`), weil Better Auth nur Anfragen an seinen Router zählt und die
      Formulare `auth.api.*` direkt aufrufen. Dazu ein Limit an der Kasse (je Shop 5 Bestellungen
      pro Stunde und Adresse, 10 je IP).
    - Content-Security-Policy in allen drei Apps; `'unsafe-inline'` für Skripte, solange Next.js
      die RSC-Daten inline schreibt (Nonces würden jede Seite dynamisch machen).

36. **Restpunkte der Sicherheitsprüfung** (26.10., Len).
    - **Stornieren** (mit Mollie-Erstattung) dürfen Inhaber und Verwaltung (`orders:cancel`).
    - **Rückbuchung oder Erstattung bei PayPal sperrt sofort**, ohne die 30-Tage-Frist: Der
      Abgleich fragt bei jedem Lauf die Zahlungen des Abos ab; ist die neueste zurückgebucht oder
      erstattet, gilt das Abo nicht mehr (`subscriptions.reversed_at`) und wird bei PayPal
      gekündigt, damit dort nichts weiter abgebucht wird. Der Händler schließt neu ab. Der
      Webhook hört dafür zusätzlich auf `PAYMENT.SALE.REFUNDED` und `PAYMENT.SALE.REVERSED`.
    - **Unbestätigte Domains werden nach 24 Stunden entfernt** (`delete_unverified_domains`,
      stündlich im Worker), damit niemand eine fremde Domain durch bloßes Eintragen blockiert.

37. **Shop gestalten mit Claude, als Entwurf** (27.10., Len). Händler lassen ihr Shop-Design über
    den Claude-Connector gestalten. Claude schreibt nur in einen Entwurf auf dem Standard-Template,
    veröffentlicht wird im Admin durch einen Menschen – es gibt bewusst kein MCP-Werkzeug dafür.
    Gestaltet wird aus einer geprüften Auswahl (Layout-Varianten, Abschnitte, Schriftpaare, Ecken,
    Abstände, Farben mit Kontrastprüfung), nicht mit eigenem CSS oder HTML: Shops liegen unter
    `*.wawisys.com` auf derselben Site wie der Admin, eigener Code wäre ein Einfallstor und bräche
    Template-Updates. Bilder nur aus vorhandenen. Neues Recht `shop:design`; ein Entwurf und die
    letzten 10 veröffentlichten Versionen. Geplant als Phase G (SPRINTPLAN).
    Umsetzung G3: Claude ändert höchstens 30-mal je Firma und Stunde; was Claude angefasst hat,
    trägt im Admin und im Verlauf „per Claude“. Wählt Claude ein Artikelbild als Banner, wird es
    kopiert, damit das Löschen des Artikels das Banner nicht zerstört.

38. **Kein Shop ohne Abo** (27.10., Len). „Shop eröffnen“ verlangt ein gültiges Abo (Start oder
    Shop, monatlich oder jährlich); der Punkt steht als erster in der Prüfliste und wird auch beim
    Eröffnen auf dem Server geprüft. Interne Firmen (Demo) sind ausgenommen. Endet das Abo eines
    geöffneten Shops, siehe Punkt 42.

39. **Rechtstexte, Betreiber Studio Luy UG** (27.10., Len). Betreiber von wawisys ist die Studio Luy
    UG (haftungsbeschränkt), HRB 195975, statt Len Messerschmidt e.K. Die Daten stehen zentral in
    `packages/legal` (Website, Admin, AVV-PDF). Die freigegebenen AGB und die Datenschutzerklärung
    werden nur ergänzt, nicht neu geschrieben: Auftragsverarbeitungsvertrag (`/avv`, Bestandteil
    der AGB), Unterauftragsverarbeiter (`/unterauftragsverarbeiter`, nur mittwald), Meldeweg nach
    dem DSA, Hinweis für Kunden der Shops. Bei der Registrierung eine Pflicht-Checkbox (AGB mit
    AVV, Unternehmer); gespeichert wird der Stand je Person (`legal_acceptances`). Neuer Stand →
    Inhaber bestätigen im Admin. Die Ergänzungen sind Entwurf zur anwaltlichen Prüfung
    (LEGAL_TODO.md). Payment für Händler (Mollie Connect, PayPal Partner) später als eigenes
    Projekt.
40. **App „Cookie-Banner“ für die Shops** (27.10., Len). Aus Lens Modul `@wawisys/consent`
    (Präferenz-Center, Google Consent Mode v2, Protokoll). Händler tragen nur Kennungen ein
    (Google-Tag, Meta Pixel) – kein eigener Code, wie in Punkt 37. Google lädt standardmäßig erst
    nach Einwilligung. Dafür erlaubt die CSP der Storefront die festen Hosts von Google und Meta;
    andere fremde Hosts bleiben gesperrt. Banner nur, solange die App installiert ist.
    Protokoll mit gekürzter IP (X-Real-IP) und gehashtem User-Agent, nicht änderbar,
    Aufbewahrung je Firma (Standard 3 Jahre). Für die Tests des Moduls kommen jsdom und Testing
    Library als Entwicklungsabhängigkeiten nur in `packages/consent` dazu.
41. **Tracking auf wawisys.com vorbereitet, aus** (27.10., Len). Matomo und Google Ads mit
    demselben Banner, aktiv nur, wenn beim Bauen der Website `MATOMO_URL`/`MATOMO_SITE_ID` bzw.
    `GOOGLE_ADS_ID` gesetzt sind; dann öffnet die CSP genau diese Hosts und die
    Datenschutzerklärung nennt die Dienste. Ohne Kennungen ist die Seite wie bisher frei von
    Cookies und Drittanbietern. Nie in den Shops der Händler, nie im Admin.
42. **Tarife greifen, Wechsel mit Erstattung** (27.10., Len; Sprint T2). Grenzen an einer Stelle
    (`PLAN_LIMITS` in `packages/db/src/plans.ts`), geprüft in der Datenbank-Schicht, damit Admin,
    REST-API, Claude und Importe dieselbe Regel haben: Start 20 Bestellungen/Monat, 50 Artikel,
    1 Nutzer; Shop 2, Team 5 Nutzer (offene Einladungen zählen mit). Bestellungen über der
    Grenze gehen immer durch – mit der ersten darüber im Monat eine Mail an den Inhaber und ein
    Hinweis im Dashboard; Testbestellungen zählen nicht. REST-API, API-Schlüssel, Webhooks und
    Claude erst ab Shop; nach einem Downgrade ruhen sie (403 bzw. keine Zustellung), nichts wird
    gelöscht. **Ohne Abo gelten die Grenzen von Start**, damit niemand vor dem Abschluss mehr
    nutzt als bezahlt. **Upgrade sofort** (höherer Tarif oder monatlich → jährlich): neues
    PayPal-Abo, nach dessen Bestätigung wird das alte gekündigt und der nicht genutzte Rest der
    letzten Zahlung über PayPal anteilig erstattet (Len: „Sofort, Rest erstatten“) – PayPal
    rechnet bei Abos nicht selbst anteilig ab. **Downgrade zum Laufzeitende**: neues Abo mit
    `start_time`, nur wenn Artikel und Nutzer in die neuen Grenzen passen. Kein Wechsel bei offener
    Zahlung. **Ohne gültiges Abo schließt der Shop** (zurück in den Entwurf, Daten bleiben): nach
    30 Tagen offener Zahlung (Hinweise an Tag 1, 14 und 25), nach einer Rückbuchung und zum Ende
    eines gekündigten Abos – Letzteres ist die offene Frage aus Punkt 38, entschieden wie bei der
    offenen Zahlung. Ein neues Abo und „Shop eröffnen“ öffnen ihn wieder. Der Start-Shop zeigt
    „Shop mit wawisys“ in der Fußzeile. Die Erstattung erscheint noch nicht als Gutschrift; das
    kommt mit den Rechnungen an Händler (T3).
43. **Eigenes Shop-Design aus Claude oder Figma** (27.10., Len; Konzept `docs/DESIGN-IMPORT.md`).
    Ergänzt Punkt 37. Drei Stufen, alle werden gebaut: Theme v3 mit deutlich mehr Design-Tokens
    (Farben mit Kontrastprüfung, Schriften getrennt, eigene Schrift als WOFF2-Upload mit
    Lizenzbestätigung, Knopf-, Karten-, Kopfzeilen- und Banner-Stil); Übernahme eines Entwurfs aus
    Figma oder Claude über den Claude-Connector (keine eigene Figma-Anbindung) bzw. als Token-Datei
    im Admin, mit Übernahme-Bericht; Zusatz-CSS nur über feste Ankerpunkte (`data-wws`), geprüft
    mit Erlaubnisliste, ohne Zugriff auf Pflichtangaben und Kasse. Weiter gilt: nur im Entwurf,
    veröffentlicht wird im Admin. Alles drei nur in den Tarifen Shop und Team; Start behält die
    Gestaltung von heute, erweiterte Werte bleiben nach einem Downgrade gespeichert.
44. **Mollie Connect, ohne Gebühr** (28.10., Len). Händler verbinden ihr Mollie-Konto im Admin
    (Einstellungen → Zahlung → „Mit Mollie verbinden“) statt einen Schlüssel zu kopieren; der
    Schlüssel bleibt als Weg für Entwickler. OAuth-App „wawisys“ im Mollie-Partnerkonto der Studio
    Luy UG, Rückkehr `https://app.wawisys.com/api/mollie/verbinden`, Zugang in `deploy/.env`
    (`MOLLIE_CLIENT_ID`, `MOLLIE_CLIENT_SECRET`). Berechtigungen fest: payments, refunds (je
    read/write), profiles.read, organizations.read, onboarding.read – eine neue verlangte eine neue
    Zustimmung aller Händler. Gespeichert werden Erneuerungs- und Zugriffs-Token verschlüsselt
    (PAYMENT_SECRET), dazu das Website-Profil und ob Mollie das Konto für echtes Geld freigeschaltet
    hat. Eine Verbindung gilt für Test und live: Testbestellungen laufen als Testzahlung
    (`testmode`), echte erst nach der Freischaltung. **Keine Gebühr an Zahlungen** (Len: „0 %“) –
    keine Application Fees. Trennen widerruft das Token bei Mollie.
45. **Abos für Händler fest eingebaut, kostenlos, nur über Mollie** (27.10., Len; Phase S, auf `main` seit 28.10.;
    [ABOS.md](ABOS.md)). Kundenabos nach dem Vorbild Seal Subscriptions sind Teil von wawisys,
    keine App im Marktplatz, weil sie Checkout, Bestellungen und Mollie von innen brauchen; der
    Händler schaltet sie unter Einstellungen → Abos ein (Standard: aus). Alle Funktionen gibt es in
    jedem Tarif, auch Start, ohne Grenze bei der Zahl der Abos und ohne Gebühr; Verlängerungen
    zählen als normale Bestellungen. Abbuchungen laufen nur über Mollie-Mandate (Karte,
    SEPA-Lastschrift, PayPal über Mollie); ohne Mollie bleibt der Rechnungsmodus. Kundenabos heißen
    im Code `subscription_contracts`, damit sie nicht mit dem Tarif (`subscriptions`) verwechselt
    werden. Mit Mollie Connect (Punkt 44) braucht die App dafür zusätzlich `customers` und
    `mandates` (lesen/schreiben) – am 28.10. ergänzt, solange erst ein Händler verbunden war.
46. **Abschluss eines Abos** (29.10., Sitzung; Sprint S2, [ABOS.md](ABOS.md)). Ein Vertrag
    entsteht erst mit der bezahlten ersten Bestellung, in derselben Transaktion wie „bezahlt“
    (Mollie: Rückkehr oder Webhook; Vorkasse: Zahlungseingang von Hand) – eine abgebrochene Zahlung
    hinterlässt keinen Vertrag, das Storno der ersten Bestellung beendet ihn. Je Abo-Plan einer
    Bestellung ein Vertrag; alle teilen Mollie-Kunde und Mandat der ersten Zahlung
    (`sequenceType: "first"`). Der Grundpreis je Position wird beim Abschluss festgehalten
    (`subscription_lines.base_price`): Folgepreise sind die, die in der Kasse standen, und ändern
    sich nicht stillschweigend mit dem Artikelpreis – ein Preis-Sync bräuchte eine Klausel in den
    AGB und kommt höchstens als Einstellung. „Nur im Abo“ gilt nur, solange es für die Variante
    einen Plan gibt; schaltet der Händler Abos aus, ist der Artikel wieder einmalig kaufbar. Der
    Kündigungsbutton (§ 312k BGB) ist schon in S2 voll wirksam: Passen Abo-Nummer und E-Mail und
    ist die Kündigung ordentlich zum nächstmöglichen Termin, ist das Abo sofort gekündigt (nach der
    letzten Lieferung der Mindestlaufzeit); sonst wird sie gespeichert
    (`subscription_cancellations`) und der Händler prüft. Ob die Angaben zu einem Abo passen, sagt
    die Seite nicht – das steht nur in der Mail an die Adresse des Abos. Der Knopf steht im Fuß,
    solange Abos an sind oder noch eins läuft.
47. **Kein eingebettetes CSS im Shop, Lasttest als Werkzeug** (29.10., Len; Messung
    [scripts/lasttest](../scripts/lasttest/README.md)). `inlineCss` bettete das ganze CSS mit
    allen 18 wählbaren Schriften zweimal in jede Seite (HTML und RSC-Daten, Produktseite 274 KB).
    Lighthouse Mobile war mit und ohne gleich (94–99 bzw. 95, LCP ≈ 2,9 s), der Durchsatz ohne
    um ein Fünftel höher. Zusammen mit einmal geladenen Daten je Anfrage (Produkt, Kategorie)
    schafft ein Shop-Prozess lokal ≈ 26 statt ≈ 16 Besuche/s. Grenze ist die Rechenzeit des einen
    Node-Prozesses, nicht die Datenbank. Ein Zwischenspeicher für ganze Seiten ist offen
    (eigener Proxy vor dem Shop oder Next „Cache Components“) und wird vor dem Bau entschieden.
48. **Verlängerung eines Abos** (29.10., Sitzung; Sprint S3 Schritt 1, [ABOS.md](ABOS.md)). Ein
    stündlicher Planer im Worker legt den Zyklus an, sobald der Termin im Vorlauf der Erinnerung
    liegt (Einstellung, Standard 3 Tage; die Erinnerung ist zugleich die SEPA-Vorabankündigung und
    nennt eine Preisänderung durch Staffel oder Probezeit). Zum Termin entsteht die Bestellung aus
    den Abo-Positionen – Grundpreis vom Abschluss, Rabatt der Staffel, Versand neu berechnet –
    mit `orders.subscription_contract_id` und Nummer der Lieferung; ein eindeutiger Index
    (Abo, Lieferung) und der Primärschlüssel des Zyklus verhindern Doppelte, auch bei mehreren
    Workern. Abbuchung außerhalb der Transaktion als Job, mit Idempotenz-Schlüssel je Bestellung
    bei Mollie; ohne Webhook fragt der Planer nach einer Stunde selbst nach. Termine bleiben am
    Starttermin verankert, auch wenn spät gezahlt wurde. Fehlt Bestand: überspringen (Standard)
    oder bis zu 7 Tage täglich neu versuchen. Rechnungsmodus: Vorkasse-Bestellung mit
    Bankverbindung, der Zahlungseingang von Hand zählt die Lieferung. Eine abgelehnte Abbuchung
    storniert in Schritt 1 die Bestellung und pausiert das Abo; Wiederholungen folgen in Schritt 2.
    Ein Testabo (Shop im Entwurf) verlängert sich als Test.
49. **Abgelehnte Abbuchung und Zahlungslink** (29.10., Sitzung; Sprint S3 Schritt 2). Lehnt
    Mollie eine Abbuchung ab, bleibt die Bestellung offen und die Ware reserviert; der Planer bucht
    nach einstellbaren Tagen erneut ab (Standard 1, 3, 7 nach dem Termin), jeder Versuch mit
    eigenem Idempotenz-Schlüssel. Nur „failed“ zählt als Fehlversuch – abgebrochen oder abgelaufen
    heißt meist, der Kunde hat den Zahlungslink nicht abgeschlossen. Nach dem letzten Versuch:
    storniert, Bestand frei, Abo pausiert oder beendet (Einstellung, Standard pausieren). Bei jedem
    Fehlschlag bekommt der Kunde eine Mail mit „Zahlungsart aktualisieren“: Auf der Bestellseite
    bezahlt er die Lieferung als neue erste Zahlung über seinen Mollie-Kunden, und das Abo
    übernimmt das neue Mandat. Im Rechnungsmodus zeigt dieselbe Seite „Jetzt online bezahlen“,
    sofern Mollie verbunden ist; nach einstellbaren Tagen (Standard 7) folgt eine
    Zahlungserinnerung. Abbuchung und Zahlungslink sperren die Bestellung, bevor sie bei Mollie
    eine Zahlung anlegen – so entsteht nie eine zweite.
50. **Kundenportal ohne Passwort** (29.10., Len; Sprint S4 Schritt 1). Unter `/abo` gibt der Kunde
    seine Adresse ein; gibt es Abos, kommt ein Anmeldelink (30 Minuten, einmal, nur der Hash in
    der DB; die Seite antwortet immer gleich, Bremse je IP und Adresse). Danach gilt eine Sitzung
    als Cookie je Shop für 2 Stunden und für alle Abos der Adresse bei dieser Firma. Aktionen nur,
    wenn der Händler sie erlaubt: pausieren bis Datum, nächste Lieferung überspringen, Termin
    verschieben (Grenzen einstellbar, Standard 90 bzw. 28 Tage), Lieferadresse; kündigen immer,
    über denselben Weg wie der Kündigungsbutton. Pause und Verschieben setzen einen eigenen Anker
    für den Takt (`schedule_anchor`, `anchor_cycle`); ist die nächste Lieferung schon bestellt,
    gilt eine Terminänderung erst danach. Jede Änderung steht im Verlauf als „durch Kunde“, der
    Kunde bekommt eine Bestätigung, bei Pause und Kündigung auch der Händler. Zahlungsart ändern
    ohne offene Lieferung (Schritt 2): Kleinstbetrag abbuchen und sofort erstatten (Len).
51. **Inhalt ändern im Kundenportal** (29.10., Sitzung; Sprint S4 Schritt 2). Intervall wechseln
    geht nur zu Plänen, die für alle Artikel des Abos gelten; die neuen Bedingungen ersetzen die
    alten, die nächste Lieferung bleibt an ihrem Termin, danach gilt der neue Takt. Tauschen nur
    gegen lieferbare Artikel desselben Plans, deren heutiger Preis wird zum Grundpreis. Menge 1–99.
    Einmal-Artikel (höchstens 10) kommen mit der nächsten Verlängerung, ohne Abo-Rabatt; fehlt
    Bestand, warten sie auf die übernächste, statt die Lieferung aufzuhalten. Ändert sich der
    Inhalt, wird eine noch nicht bestellte Lieferung neu geplant (neue Erinnerung mit neuem
    Betrag); ist sie schon bestellt, gilt die Änderung ab der übernächsten. Zahlungsart ändern:
    erste Zahlung über 0,01 € mit Mollie-Kunde, das neue Mandat gilt sofort (aus dem
    Rechnungsmodus wird damit Abbuchung), der Cent wird per Job erstattet. Tauschen und
    Einmal-Artikel sind ab Werk aus; der Händler schaltet sie unter Einstellungen → Abos ein.
52. **Abos im Admin** (30.10., Len; Sprint S5 Schritt 1). „Abos“ steht am Rechner in der
    Seitenleiste, auf dem Handy als Reiter unter „Bestellungen“ (die Leiste unten hat fünf
    Plätze); sichtbar, sobald es einen Abo-Plan oder ein Abo gibt. Händler-Aktionen nutzen die
    Funktionen des Kundenportals als „Händler“ – ohne Kundengrenzen, im Verlauf mit Benutzer, der
    Kunde bekommt eine Mail. Dazu nur für den Händler: Pause auf Widerruf und fortsetzen, Kündigung
    durch den Shop (zum nächsten Termin oder sofort), Kündigungen aus dem Kündigungsbutton
    übernehmen (außerordentlich sofort, sonst zum nächstmöglichen Termin) oder mit Grund ablehnen,
    Verlängerung jetzt auslösen (Takt ab heute), Bestätigung erneut senden. Preisänderungen kommen
    mit Schritt 2: senken jederzeit, erhöhen nur mit Mail an den Kunden mindestens 4 Wochen vorher
    und Hinweis aufs Kündigungsrecht (Len, 30.10.; AGB-Muster anwaltlich prüfen).
53. **Werkzeuge für Abos im Admin** (30.10., Sitzung; Sprint S5 Schritt 2). Preisänderung je
    Position: senken sofort, erhöhen mit Mail und frühestens 4 Wochen danach (`pending_price`,
    wird mit der ersten Lieferung ab dem Stichtag zum Grundpreis). Massenaktionen (verschieben,
    pausieren, Intervall, Preise übernehmen) mit Vorschau je Abo, ausgeführt als Hintergrund-Job
    mit einer Transaktion je Abo; einen eigenen „Rabatt“ gibt es nicht – Rabatte hängen am Plan.
    Ein von Hand angelegtes Abo startet im Rechnungsmodus ohne Bestellung aus der Kasse; seine
    erste Lieferung legt der Planer an (jede Planer-Bestellung gilt als Verlängerung, ihr Storno
    beendet das Abo nicht). Auf Wunsch bekommt der Kunde einen 7 Tage gültigen Link, über den er
    per 0,01 € seine Zahlungsart hinterlegt – danach wird abgebucht. Kalender und Prognose rechnen
    die Lieferungen im Takt voraus (Pause bis Datum zählt, Pause auf Widerruf nicht). CSV-Export
    der Liste nur mit Abo-Recht und Recht zum Kundenexport.
54. **Demo-Abos und Mailschutz** (30.10., Len). Demo-Abos legt der Händler selbst an:
    Einstellungen → Abos → „Demo-Abos anlegen“ (50 Abos, erfundene Kunden
    `demo-abo-N@example.com`), nur solange der Shop im Entwurf ist; „entfernen“ storniert offene
    Testbestellungen (Bestand per Gegenbuchung zurück – Lagerjournal, Rechnungen und Widerrufe
    sind unveränderlich) und löscht Abos und Kunden. Kein Shell-Zugriff auf den Server nötig.
    Der Mailversand schreibt Adressen, die es per Definition nicht gibt (example.com/.net/.org,
    .test, .example, .invalid, .localhost), nicht an – außer lokal, wo Mailpit alles fängt.
55. **Kündigung mit Grund und Rückhalteangebot** (30.10., Len; Sprint S6 Schritt 1). Kündigt ein
    angemeldeter Kunde im Kundenportal, wählt er einen Grund aus der Liste des Händlers
    (Einstellungen → Abos, bis zu 8, vorbelegt; „Anderer Grund“ mit Freitext immer dabei). Hat
    der Grund ein Angebot – längeres Intervall, x % für n Lieferungen (1–50 %, 1–12 Lieferungen,
    zusätzlich zum Abo-Rabatt), pausieren (7–365 Tage), nächste Lieferung überspringen –, kommt
    ein zweiter Schritt; „Nein danke, jetzt kündigen“ ist dort gleich groß wie „Angebot annehmen“.
    Der Kündigungsbutton `/kuendigen` (§ 312k BGB) bleibt ohne Angebote und ohne Umweg. Angebote
    gelten unabhängig von den erlaubten Kundenaktionen und Pausengrenzen (der Händler bietet sie
    selbst an), höchstens eins je Abo in 365 Tagen, und nur, was gerade passt (kein Pausieren,
    Überspringen oder Intervall, wenn die nächste Lieferung schon bestellt ist; „Längeres
    Intervall“ nur mit passendem Plan). Grund und Angebot stehen im Verlauf (`retention_accepted`,
    bzw. `reason`/`offerDeclined` an `cancelled`) – Grundlage der Auswertung in S9. Rabattcodes
    für Abos warten auf Sprint P2.
56. **Firma löschen** (30.10., Len). Unter Mehr → Firmenprofil kann die Inhaberin bzw. der Inhaber
    die Firma endgültig löschen; Bestätigung durch Eintippen des Firmennamens. Die Datenbank
    (`delete_tenant`, SECURITY DEFINER) verweigert bei internen Firmen (Demo, nordfaden), echten
    Rechnungen (Aufbewahrungspflicht – dann nur Shop schließen), laufendem Tarif und verbundener
    eigener Domain (deren Ingress bei mittwald räumt „Domain entfernen“ ab). Alles Übrige hängt
    per ON DELETE CASCADE an `tenants`; Bilder, Schriften und Testrechnungen im Speicher löscht
    der Admin. Das Konto bleibt.
57. **Mehrartikel-Rabatt und Gratis-Geschenk am Plan** (30.10., Len; Sprint S6 Schritt 2). Ein
    Plan kann ab n verschiedenen Artikeln im selben Abo (2–20) einen höheren Rabatt geben; es gilt
    je Lieferung der günstigere von Staffel und Mehrartikel-Rabatt, im Korb und bei jeder
    Verlängerung. Ein Geschenk ist ein Artikel (Menge 1–10) zur n-ten Lieferung (1–52): 0-€-Position
    mit Lagerbuchung (`order_items.gift`), Lieferung 1 in der Bestellung aus der Kasse, später in
    der Verlängerung. Ohne Bestand fehlt nur das Geschenk (Sicherungspunkt), im Verlauf steht
    „Geschenk fehlte“. Beides wird wie alle Bedingungen beim Abschluss festgehalten – laufende Abos
    behalten ihre Bedingungen. Kasse und Produktseite nennen beides.
58. **Probezeit und feste Termine** (30.10., Len; Sprint S7 Schritt 1). Probezeit am Plan: x Tage
    (1–90), die erste Lieferung mit y % Rabatt (100 = gratis), die zweite nach Ablauf zum normalen
    Preis, danach der Takt von dort. Hinweismail mindestens 3 Tage vorher („Deine Probezeit endet“,
    neuer Preis, bis wann kündigen) – auch wenn Erinnerungen sonst aus sind. Probezeit und
    Mindestlaufzeit schließen sich aus. Kostet die erste Bestellung 0 €, bucht Mollie 0,01 € fürs
    Mandat ab und erstattet sie sofort; im Rechnungsmodus gilt sie gleich als bezahlt.
    Feste Termine: 1–4 Tage im Monat (1–28) mit Bestellschluss 0–14 Tage; die Bestellung aus der
    Kasse wird sofort bezahlt und zum ersten Termin geliefert (Hinweis „nicht früher versenden“ an
    der Bestellung), alle weiteren Lieferungen und Abbuchungen an den Terminen. Pause, Verschieben
    und Intervallwechsel landen auf dem nächsten Termin. Beides zusammen geht nicht.
59. **Prepaid und Geschenk-Abo** (30.10., Sitzung; Sprint S7 Schritt 2). Prepaid am Plan: 2–24
    Lieferungen (höchstens 24 Monate), eine Zahlung und eine Rechnung über den Block; Versand je
    Lieferung wird gleich mitberechnet (Gratis-Grenze gilt fürs einzelne Paket). Die weiteren
    Lieferungen legt der Planer als Aufträge über 0 € an, Zahlart „Vorab bezahlt“, sofort bezahlt,
    ohne eigene Rechnung, Position „Lieferung 3 von 6, bezahlt“. **Abweichung vom Plan:** keine
    automatische Abbuchung des nächsten Blocks – das wäre bei Verbrauchern eine stillschweigende
    Verlängerung einer festen Laufzeit (§ 309 Nr. 9 BGB). Stattdessen am Plan „endet“ oder „weiter
    je Lieferung“ (dann jederzeit kündbar); einen neuen Block kauft der Kunde aktiv im Portal, er
    wird mit der ersten Lieferung danach abgebucht. Vor der letzten bezahlten Lieferung kommt eine
    Mail. Während eines Blocks sind Menge, Tausch, Einmal-Artikel und Intervallwechsel gesperrt;
    eine Kündigung wirkt nach der letzten bezahlten Lieferung, Rückhalteangebote gibt es keine.
    Geschenk-Abo: nur, wenn alle Abos im Korb Prepaid sind; Lieferadresse = beschenkte Person,
    Rechnungsadresse = Schenkende, optional Geschenkmail (ohne Preise) und Grußtext fürs Paket. Ein
    Geschenk-Abo endet immer nach dem Block, auch wenn der Plan weiterlaufen würde.
60. **Abo-Boxen** (30.10., Sitzung; Sprint S7 Schritt 3). Eine Box ist ein Artikel mit eigenem
    Preis und der Einstellung „kuratiert“ oder „selbst zusammenstellen“ (Artikel → Abo-Box); es
    gibt sie nur im Abo. Gebucht wird der Bestand der Inhalte, nicht der Box; der Inhalt steht im
    Positionstext („2 × Espresso, 1 × Decaf“) und als Momentaufnahme an der Position (Packzettel,
    Rechnung, Storno bucht ihn zurück). Kuratiert: Inhalt je Liefermonat (Berliner Kalender) im
    Voraus planen; ohne Plan für den Monat ist die Box nicht bestellbar und eine Lieferung fällt
    aus. Selbst zusammenstellen: genau N Artikel aus einer Kategorie (Wiederholung erlaubt, keine
    Boxen), fester Boxpreis statt Staffel nach Anzahl – mehrere Größen gehen als eigene Boxen.
    Der Kunde ändert die Auswahl im Kundenportal, solange die nächste Lieferung noch nicht bestellt
    ist; das ist zugleich der Stichtag. Von Hand angelegte Abos können keine Box enthalten.
61. **Mitgliedschaften** (31.10., Sitzung; Sprint S8 Schritt 1). Ein Abo-Plan kann eine
    Mitgliedschaft sein (Mitgliederrabatt 1–50 %, kein Gratis-Geschenk). Mitglied ist, wer ein
    solches Abo hat, das läuft oder gekündigt noch läuft; pausiert oder nach gescheiterter Zahlung
    nicht. Nach dem Ende bleibt der Zugang bis zum Ende der bezahlten Zeit (`access_until`, der
    Termin, der nicht mehr kommt); fristlos oder „sofort“ vom Shop gekündigt endet er sofort.
    Zugeordnet wird über die E-Mail wie im Kundenportal, nicht über die Kundennummer. Artikel
    haben eine Lieferart: „Ohne Versand“ heißt kein Lager, kein Porto, keine Versandzone nötig; eine
    Bestellung ohne versendete Position gilt mit der Zahlung als erledigt (Status „versendet“,
    angezeigt als „Erledigt“) und bekommt so ihre Rechnung. Boxen werden immer versendet. Das
    Merkmal „Mitglied“ am Kunden wird live aus den Abos gerechnet (Liste, Filter, Export, API);
    die Spalte `customers.member` hält nur den zuletzt gemeldeten Stand, damit der stündliche
    Planer Änderungen per Webhook `customer.updated` (mit `member`) meldet.
62. **Mitgliedervorteile** (31.10., Sitzung; Sprint S8 Schritt 2). Mitglied ist im Shop, wer im
    Kundenportal per Anmeldelink angemeldet ist und dessen Adresse gerade eine Mitgliedschaft hat
    (ENTSCHEIDUNGEN 61) – ein eigenes Kundenkonto gibt es nicht. Der Mitgliederrabatt (höchster
    Satz aller Mitgliedschaften) gilt nur auf Einzelkäufe, nicht auf Abo-Positionen, und nur, wenn
    die E-Mail der Bestellung die der Anmeldung ist; die Kasse trägt sie deshalb fest ein.
    Artikel und Kategorien können „nur für Mitglieder“ sein (die Kategorie gilt für alle Artikel
    darin): Für andere fehlen sie in Listen, Filtern, Startseite und Kundenportal (Einmal-Artikel),
    die Seite zeigt nur den Hinweis mit Anmeldung (danach zurück zur Seite), Korb und Kasse lehnen
    sie ab. Sie stehen nie in der Sitemap und tragen `noindex`, auch für Mitglieder.
63. **Digitale Artikel und Ausgaben** (31.10., Sitzung; Sprint S8 Schritt 3). Dateien hängen am
    Artikel (höchstens 200 MB, ohne Endung im gemeinsamen Speicher, daher nie über /media
    erreichbar). Ohne Datum gehört eine Datei zum Artikel – jeder bezahlte Kauf bekommt sie. Mit
    Datum ist sie eine Ausgabe: Einzelkauf und erste Abo-Bestellung bekommen die beim Kauf
    aktuelle, jede bezahlte Abo-Bestellung alle Ausgaben, die zwischen Bestelltag und Bestelltag
    plus Intervall (bei Prepaid mal Lieferungen) erscheinen. Gerechnet wird live aus den bezahlten,
    nicht erstatteten Bestellungen; was bezahlt ist, bleibt nach Kündigung abrufbar, löscht der
    Händler die Datei, ist sie für alle weg. Abgerufen wird über die Bestellseite und unter „Mein
    Abo“ mit signierten Links (24 Stunden, HMAC mit einem aus `PAYMENT_SECRET` abgeleiteten
    Schlüssel – kein neues Secret), die Berechtigung wird bei jedem Abruf neu geprüft; ausgeliefert
    wird immer als Anhang. Liegt ein Artikel mit Dateien im Korb, verlangt die Kasse die Zustimmung
    zum sofortigen Download mit Verlust des Widerrufsrechts (§ 356 Abs. 5 BGB); der Zeitpunkt steht
    an der Bestellung (`digital_consent_at`), die Bestellmail bestätigt sie. Hochgeladen wird per
    PUT direkt auf die Platte statt über eine Server-Action. Eine Mail zu jeder neuen Ausgabe gibt
    es noch nicht.
64. **Frontend-Umzug: Design übernehmen** (31.10., Len; Phase U). Beim Umzug wählt der Händler,
    ob er sein bisheriges Design übernimmt oder mit der wawisys-Vorlage startet. Übernehmen heißt:
    Die Website (öffentliche Startseite und ihre Stylesheets, ohne JavaScript, über safeFetch mit
    Grenzen) wird ausgelesen und in Theme-Einstellungen übersetzt – über dieselbe Zuordnung wie
    Figma-Tokens –, als Entwurf mit Bericht; fremdes HTML oder CSS kommt nie in den Shop
    (Punkte 37 und 47). Der Händler bestätigt, dass ihm die Website gehört. Das Logo wird nur
    übernommen, wenn die Firma noch keins hat. Nur in den Tarifen Shop und Team, wie Theme v3.
    Reihenfolge: Phase U vor S9; Inhaltsseiten mit Blog (U3); Rechtstexte aus dem alten Shop nur
    als Entwurf (Lens Freigabe der Empfehlungen).
65. **Theme-Export übernehmen** (31.10., Sitzung; Phase U, U2). Neben der Website lässt sich ein
    Export übernehmen: Shopify-Theme als ZIP (nur `config/settings_data.json`, erstes Farbschema
    bzw. ältere Felder, Schriften, Ecken), WordPress `theme.json` (Styles vor Palette, Verweise
    `var:preset|…` aufgelöst) und Design-Tokens; Shopware 6 direkt über die Verbindung des Umzugs.
    Alles läuft durch dieselbe Zuordnung und denselben Bericht. Hochgeladen wird per PUT
    (höchstens 30 MB), weil Theme-ZIPs über der Grenze von Server-Actions liegen; das ZIP wird
    ohne neue Abhängigkeit gelesen (nur die eine Datei, höchstens 4 MB entpackt). Logos stecken
    nicht in den Exporten – der Bericht sagt das.
66. **App „ChatGPT Ads“** (31.10., Len). Nachbau der WordPress-Plugins „ChatGPT Product Feed“ und
    „OpenAI Ads – Conversions“ (Studio Luy) als eine wawisys-App (`chatgpt-ads`, Marketing).
    **Feed:** CSV im OpenAI-Produktschema unter einer geheimen Adresse
    `/chatgpt-feed/<token>.csv` (Hosted URL in ChatGPT Ads), bei jedem Abruf live aus der
    Datenbank erzeugt und 5 Minuten zwischengespeichert – statt der stündlichen Datei des Plugins;
    „Neue URL erzeugen“ tauscht das Token, die alte Adresse liefert sofort 404. Eine Zeile je
    Variante (`group_id` = Artikel), nicht im Feed: nur für Mitglieder, nur im Abo, Abo-Boxen;
    ohne Bild oder mit Preis 0 übersprungen. Bilder als WebP (andere Formate speichert wawisys
    nicht). `ads_metadata` mit `product_line` (Kategorie) und `custom_label_1` wie im Plugin.
    **Conversions:** Pixel-Basiscode bindet wawisys selbst ein, als `ConsentScript` der
    gewählten Kategorie – ohne App „Cookie-Banner“ lädt er nicht; die Content-Security-Policy
    erlaubt dafür nur `bzrcdn.openai.com` und `bzr.openai.com`. Die Bestellseite löst
    `order_created` einmal je Browser aus (nur am Bestelltag, keine Test- oder Abo-Folgebestellungen).
    Die Kasse merkt jede Bestellung vor (Einwilligung, `__oppref`, `__obref`, IP und User-Agent
    nur mit Einwilligung); beim ersten Status aus „Senden bei“ (neu, bezahlt, versendet) legt ein
    Hook in `packages/db` genau einen Job an, der Worker sendet an die Conversions API mit
    derselben ID wie der Pixel (`wws-<Bestell-ID>`), Kundendaten SHA-256-gehasht, drei
    Wiederholungen bei 429/5xx. Mit Consent-Pflicht wird ohne Einwilligung übersprungen. Der
    API-Schlüssel liegt mit secret-box verschlüsselt (kein neues Secret); Testmodus
    `validate_only` ist Standard. Recht `settings:write`; die App verlangt `products:read` und
    `orders:read`. Quellen: developers.openai.com/ads/conversions-api, /ads/measurement-pixel,
    /commerce/specs/file-upload/products.
67. **Cookie-Consent ausbauen: feste Dienste, CSP je Shop** (31.10., Len; Phase K, K1). Lens
    Plan „1:1 nach Studio Luy“ wird nur in seinen Lücken gebaut – Banner und Präferenz-Center
    sind schon der Nachbau von „Luy Consent“ (Punkt 40), sie sind die Referenz. Kein eigenes
    Script-Snippet für Händler (Punkt 37): Dienste kommen als feste Bausteine mit Kennung –
    Google (GA4/Ads), Meta, Matomo (Cloud oder eigener Server, nur https), TikTok, Pinterest –,
    jeder mit Lade-Code, Hosts, Cookies und Angaben für die Datenschutzerklärung; aktive Dienste
    stehen automatisch in ihrer Kategorie, der Widerruf löscht ihre Cookies. Die CSP der
    Storefront setzt der Proxy je Shop und öffnet fremde Hosts nur für die eingetragenen Dienste
    (ersetzt die feste Liste aus Punkt 40); das Ergebnis bleibt eine Minute im Speicher, eine
    Änderung im Admin greift also spätestens nach einer Minute. Ohne Banner oder bei Fehlern
    gilt die strenge Policy ohne fremde Hosts. Weiter beschlossen (Lens Freigabe der
    Empfehlungen): Playwright als Entwicklungsabhängigkeit für die E2E-Tests (K4); auf
    app.wawisys.com Tracking nur auf Registrieren und Login (ändert Punkt 41, umgesetzt in K4).
68. **Cookie-Banner nur bei Bedarf, Vorschau, Datenschutz-Baustein** (31.10., Sitzung; K2). Der
    Shop zeigt den Banner nur, wenn ein Dienst eingetragen ist (auch Google im Modus „advanced“ –
    ohne Banner könnte niemand einwilligen), eine optionale Kategorie eigene Dienste nennt oder
    der OpenAI-Pixel läuft; sonst weder Banner noch Footer-Link. Die Vorschau im Admin ist eine
    eigene Seite im iframe (eigene Fensterbreite für Handy/Desktop), nur vom Admin selbst
    einbettbar (`frame-ancestors 'self'` nur für /vorschau/…). Der Baustein für die
    Datenschutzerklärung entsteht aus den gespeicherten Einstellungen im Textformat der
    Rechtstexte (keine Tabellen) und ersetzt beim erneuten Übernehmen seinen Abschnitt (bis zur
    nächsten Hauptüberschrift); den Text verantwortet der Händler.
69. **E-Commerce-Ereignisse an die Dienste** (31.10., Sitzung; K3). Der Shop meldet Artikel
    angesehen, in den Warenkorb, Kasse begonnen und gekauft über eine Warteschlange; ein
    Empfänger im Layout sendet sie jedem Dienst in dessen Format – nur mit Einwilligung in dessen
    Kategorie (Google „advanced“: Statistik) und nur, wenn sein Skript geladen ist. Gesendet
    werden nur Artikelnummer, Name, Preis, Menge, Summe und bei Käufen die Bestellnummer, keine
    Kundendaten. Ohne Einwilligung wird verworfen, nicht nachgeholt. Käufe gehen je Browser nur
    einmal raus (nur am Bestelltag, ohne Test- und Abo-Folgebestellungen); die Markierung dafür
    speichert der Browser erst, wenn mit Einwilligung gesendet wurde (§ 25 TDDDG). Matomo bekommt
    nur Warenkorb und Kauf, Pinterest keinen Kassenbeginn – beide kennen das nicht sinnvoll.
70. **Tracking auf app.wawisys.com nur auf Login und Registrieren; Browser-Tests** (31.10., Len;
    K4; ändert Punkt 41). Mit denselben Kennungen wie wawisys.com (beim Bauen gesetzt, sonst aus)
    zeigt der Admin den Banner nur auf /login und /registrieren/… und öffnet nur dort die CSP;
    nach der Registrierung zählt mit Einwilligung die Google-Ads-Conversion „signup_completed“
    (`GOOGLE_ADS_SIGNUP_LABEL`) bzw. ein Matomo-Ereignis. Im eingeloggten Admin lädt nie etwas.
    Playwright und axe kommen als Entwicklungsabhängigkeiten in die Storefront; die Browser-Tests
    laufen lokal gegen die Entwicklungs-DB (nicht in der CI, die keinen laufenden Shop hat).
    Abgleich mit Studio Luy in docs/consent/: Maße, Farben, Texte der Kategorien und Verhalten
    gleich; die Schrift ist bewusst die des Shops, der Standard-Bannertext bewusst neutraler.
71. **Inhaltsseiten und Blog im eigenen Textformat** (31.10., Sitzung; Phase U, U3a). Seiten
    (/seite/<slug>) und Blogbeiträge (/blog/<slug>) speichern Text in einem kleinen, geprüften
    Format statt HTML: Überschriften, Absätze, fett, Links (nur http(s), mailto, eigene Pfade),
    Listen, Bilder nur aus dem eigenen Speicher und Einbettungen als @youtube/@vimeo/@maps mit
    geprüfter Kennung. Einbettungen laden erst nach einem Klick des Besuchers (Zwei-Klick, nichts
    gespeichert; YouTube über youtube-nocookie.com, Vimeo mit dnt=1); dafür erlaubt die CSP aller
    Shops `frame-src` für genau diese drei Hosts. Seiten können in Kopf- oder Fußzeile verlinkt
    werden, „Blog“ erscheint in der Fußzeile, sobald es Beiträge gibt. Recht `shop:design`.
72. **Umzug von Seiten und Blog** (31.10., Sitzung; Phase U, U3b). Quelle ist die Adresse des
    alten Shops: WordPress/WooCommerce über die öffentliche REST-API (vollständiger Inhalt mit
    Datum), alle anderen Systeme (Shopify, Shopware, …) über die Sitemap – Shopify braucht dafür
    kein zusätzliches API-Recht. HTML wird ins Textformat der Inhaltsseiten übersetzt (Punkt 71),
    WordPress-Shortcodes fallen weg, Video-/Karten-iframes werden Zwei-Klick-Einbettungen, Bilder
    kommen in den eigenen Speicher. Alles wird Entwurf; Veröffentlichtes bleibt beim Abgleich
    online. Rechtsseiten bekommen einen Hinweis und keine Weiterleitung – Rechtstexte bleiben unter
    Einstellungen → Rechtstexte. Systemseiten (Warenkorb, Kasse, Konto, Wunschliste) werden
    übersprungen. Grenzen: 300 Seiten, 20 Bilder je Seite, Laden über safeFetch.
73. **Umzugs-Assistent leitet seinen Fortschritt ab** (31.10., Sitzung; Phase U, U4). Ein Ablauf
    in acht Schritten (System → Verbinden → Probelauf → Design → Import → Vorschau → Abgleich am
    Umzugstag → Domain und Eröffnung) über die vorhandenen Bausteine des Umzugs; die einzelnen
    Seiten je Quelle bleiben. Erledigt ist, was die Datenbank zeigt: Verbindung, fertige Läufe,
    Design-Übernahme seit Beginn, bestätigte Domain mit Zertifikat, geöffneter Shop. Ein Lauf zählt
    nur, wenn er etwas gelesen hat (ein Lauf mit falschem Zugang endet sonst auch „fertig“). Eigens
    gespeichert wird nur, was sich nicht ablesen lässt: gewähltes System, Design-Entscheidung,
    „Seiten und Blog überspringen“ und die Bestätigung der Vorschau (`migration_plans`, eine Zeile
    je Firma, RLS). Der Abgleich zählt erst nach der bestätigten Vorschau. „Neu beginnen“ löscht
    nur diesen Stand, nie Verbindungen oder Daten. Claude sieht den Stand über `wawisys_import`
    (status) und kann Seiten und Blog anstoßen (content_dryrun/content_import); Verbinden,
    Design-Entscheidung und Vorschau-Bestätigung bleiben beim Menschen im Admin.
74. **Content, Menü und Hilfe als eigene Bereiche; Menüs im eigenen Editor** (31.10., Len; Phase N).
    Die linke Navigation bekommt über „Einstellungen“ Content (Seiten, Beiträge), Menü und Hilfe;
    auf dem Handy liegen sie unter „Einstellungen“, weil die Leiste unten fünf Plätze hat. Menüs
    für Kopf- und Fußzeile stehen in `shop_menus` (eine Zeile je Ort, Einträge als JSON, RLS) und
    verweisen per ID auf Kategorien, Seiten und Beiträge – Umbenennen und neue Adressen ziehen so
    automatisch nach. Ohne gespeichertes Menü gilt das bisherige Standardmenü, damit bestehende
    Shops unverändert bleiben; die alte Einstellung „Link im Shop“ je Seite speist nur noch dieses
    Standardmenü und ist aus dem Formular verschwunden. Eine Ebene Untermenü nur in der Kopfzeile;
    Rechtstexte bleiben fest in der Fußzeile. Verschieben per Knopf statt Ziehen (Handy, Tastatur).
    Die Hilfe ist eine Gliederung im Code mit Links an die Stellen im Admin; die Apps kommen aus
    dem App-Katalog, ein Test prüft jede Adresse.
75. **Fußzeile 1 und 2 als Menüs; Pflichteinträge; Widerruf und Kündigung als Links** (01.11.,
    Len; Phase N, N4). Die Rechtsseiten (Impressum, AGB, Widerrufsbelehrung, Datenschutz, Versand &
    Zahlung) sind Einträge der Fußzeile 1, „Vertrag widerrufen“, „Verträge hier kündigen“ und „Mein
    Abo“ bilden die Fußzeile 2 (`shop_menus.location` = `footer2`, Migration 0077). Pflichteinträge
    lassen sich verschieben, aber nicht löschen oder umbenennen; fehlen sie in einem gespeicherten
    Menü, hängt `withRequired` sie an, und der Admin lehnt ein Menü ohne sie ab. Kündigung und Mein
    Abo erscheinen erst, wenn der Shop Abos hat (wie bisher). Auf Lens Wunsch sind beide Funktionen
    schlichte Textlinks statt umrandeter Knöpfe – ob das § 356a und § 312k BGB genügt, steht in
    LEGAL_TODO. Die Rechtsseiten stehen unter Content → Seiten mit Status, bearbeitet werden sie
    weiter unter Rechtstexte (Muster, Pflichtangaben, Prüfung für den Livegang). Die Hilfe erklärt
    je Thema „So geht's“ und „Gut zu wissen“ statt nur zu verlinken.
76. **Abo-Kennzahlen: Begriffe** (01.11., Sitzung; S9 Schritt 1). Gerechnet wird in Berliner
    Kalendermonaten. Laufend sind aktive, pausierte und gekündigte Abos, die bis zum Ende beliefert
    werden. Abgang ist eine Kündigung (im Monat der Kündigung, nicht erst zum Laufzeitende), das
    Ende der Laufzeit oder das Ende nach gescheiterter Zahlung (Zeitpunkt: letzte Änderung).
    Abwanderung im Monat = Abgänge unter den am Monatsersten laufenden Abos / deren Zahl – wer im
    selben Monat beginnt und endet, zählt als Abgang, verzerrt die Quote aber nicht. MRR = Betrag der
    nächsten Lieferung je laufendem Abo (mit Staffel und Versand), auf einen Monat umgerechnet
    (Woche = 52/12, Tag = 365/12); Pausen auf Widerruf zählen nicht. Kein Diagramm-Paket:
    Kacheln und Tabellen reichen. Berechnet bei jedem Aufruf (bis einige hundert Abos unkritisch).
77. **Abo-Mails: Händlertexte um einen festen Kern** (01.11., Sitzung; S9 Schritt 2). Bearbeitbar
    sind je Mail Betreff, Überschrift sowie ein eigener Absatz am Anfang und am Ende – mit festen
    Platzhaltern ({kunde}, {shop}, {abo}, {abo_nummer}, {lieferung}, {datum}, {betrag},
    {bestellnummer}); unbekannte Platzhalter lehnt der Admin ab, fehlende Werte bleiben leer. Der
    Kern kommt weiter aus dem Code: Beträge, Termine, Positionen, SEPA-Vorabankündigung,
    Kündigungshinweis (§ 312k BGB), Bank- und Zahlungslinks – so kann eine Vorlage keine
    Pflichtangabe entfernen und Sonderfälle (Probezeit, Prepaid, Geschenk) bleiben richtig. Kein
    eigenes HTML; alles wird beim Rendern maskiert. Eingangsbestätigung und Entscheidung einer
    Kündigung bleiben fest. Vorschau und Testmail laufen durch denselben Code wie der Versand,
    nur mit abgefangenem Versandweg, aus dem neuesten Abo bzw. der neuesten Abo-Bestellung der Firma
    (Sonderfälle mit Beispielwerten). Gespeichert in `mail_templates` (eine Zeile je Firma und
    Mail; alles leer = Zeile weg = Standard).
78. **Abo-Schnittstellen** (01.11., Sitzung; S9 Schritt 3). Jeder Eintrag im Abo-Verlauf läuft
    durch `recordSubscriptionEvent` und meldet sich in derselben Transaktion als Webhook
    (`subscription.created`, `.paused`, `.cancelled`, `.payment_failed`, sonst `.updated`; rein
    interne Hinweise wie „Bestand fehlt“ nicht) – so kann keine Stelle das Melden vergessen. Daten im
    Webhook und in der REST-API sind dieselben (`subscriptionJson`, ohne Adressen; Positionen mit
    SKU, Titel, Menge, Grundpreis). REST unter `/api/v1/subscriptions` statt des Arbeitstitels
    `/subscription-contracts`. Änderungen über API und Claude laufen durch dieselben Funktionen wie
    die Knöpfe im Admin, im Namen der Person, die den Schlüssel angelegt bzw. den Connector
    verbunden hat (ohne Person: abgelehnt); Kunden bekommen dieselben Mails. Direktlink zur Kasse
    per SKU (lesbar, stabil) statt Varianten-ID, Plan als ID; ein zweiter Aufruf legt nichts
    doppelt in den Korb. Pause bis zu einem Datum vor der nächsten Lieferung ist jetzt verboten –
    vorher zog sie Lieferung und Abbuchung vor (galt auch im Kundenportal).
79. **Abo-Umzug per CSV** (01.11., Sitzung; S9 Schritt 4). Eigene Seite unter Abos → „Abos
    umziehen“ (verlinkt auch unter Einstellungen → Umzug) statt eines weiteren Anbieters im
    Artikel-Importer: Abos brauchen Probelauf, Spalten-Zuordnung und Mails, aber keinen Hintergrund-
    Job (bis 5000 Abos in einer Transaktion, Datei bis 2,5 MB, wird nicht gespeichert). Spalten
    werden über bekannte Namen aus Seal, Recharge, Appstle und Stripe vorgeschlagen und lassen sich
    ändern. Nur laufende und pausierte Abos ziehen um; Zeilen mit gleicher Abo-Nummer sind
    Positionen eines Abos. Herkunft steht in `subscription_contracts.import_ref` (z. B. `seal:123`,
    eindeutig je Firma, Migration 0079) – ein zweiter Import legt nichts doppelt an. Artikel per
    SKU, ohne SKU per Titel (nur Artikel ohne Varianten). Fehlt die Adresse, gilt die des Kunden in
    wawisys. Plan: der dem Artikel zugeordnete mit gleichem Intervall (ohne feste Termine und
    Prepaid), immer ohne Probezeit und Einrichtungsgebühr; mit Preis aus der Datei zusätzlich ohne
    Rabatte, der Kunde zahlt weiter genau diesen Preis. Ohne passenden Plan eigene Bedingungen ohne
    Rabatt, benannt nach dem ersten Artikel. Der Takt beginnt beim Termin aus der Datei (Anker
    Lieferung 1), `started_at` bleibt der ursprüngliche Abschluss (für die Bindung nach Startmonat).
    Zahlung: Mollie-Kunde und -Mandat (cst*…/mdt*…) werden übernommen und abgebucht; sonst
    Rechnungsmodus und Mail „Abo umgezogen“ mit 7 Tage gültigem Link „Zahlungsart hinterlegen“ (wie
    beim Abo von Hand, danach wird abgebucht). Mails abschaltbar; die Mail ist unter Abo-Mails
    anpassbar. Anmeldelinks werden nach dem Versand aus dem Job gelöscht (gilt jetzt auch für die
    Begrüßung bei Abos von Hand).
80. **Rabattcodes** (01.11., Len: ein Code je Bestellung, keine Beschränkung auf Artikel, immer
    zusätzlich; P2 Schritt 1). Ein Rabattcode ist ein Preisnachlass, kein Wertgutschein (die laufen
    steuerlich anders und kommen nicht vor). Arten Prozent, fester Betrag (höchstens bis der
    Warenwert 0 ist, Versand bleibt) und Gratisversand; Bedingungen Mindestwarenwert (vor dem
    Rabatt), Zeitraum (Berliner Tage, Ende einschließlich), Einlösungen insgesamt und je
    E-Mail-Adresse, nur erste Bestellung (frühere, nicht stornierte Bestellung mit derselben
    Adresse). Der Code gilt auf die schon geltenden Preise (Abo- und Mitgliederrabatt) und auf
    Einrichtungsgebühren; die Schwelle für Gratisversand der Zone rechnet weiter mit dem Warenwert
    vor dem Rabatt. Der Nachlass wird nach dem Wert der Positionen verteilt (größter Rest) und je
    Position in `order_items.discount` gespeichert; `unit_price`/`line_total` bleiben die Preise
    vor dem Rabatt, Steuer der Position und der Bestellung auf `line_total − discount` – so sinkt
    die Umsatzsteuer je Satz anteilig, und Teilerstattungen (C8) können je Position rechnen.
    `orders.total = subtotal + shipping_cost − discount`; Gratisversand setzt `shipping_cost` auf 0
    (Code steht trotzdem in `orders.discount_code`). Rechnung: Positionen zum vollen Preis, eine
    Zeile „Rabatt (Code …)“, Steueraufschlüsselung nach Rabatt. Einlösungen in
    `discount_redemptions` (je Bestellung eine); gezählt wird in der Bestell-Transaktion mit
    `SELECT … FOR UPDATE` auf dem Code, damit gleichzeitige Bestellungen eine Grenze nicht
    gemeinsam überschreiten. Storno und abgebrochene Zahlung löschen die Einlösung; der Code kommt
    mit dem Korb zurück. Ein Code, der nicht (mehr) gilt, sperrt die Kasse mit Grund, statt still zu
    verfallen. Eingelöste Codes lassen sich nicht löschen (nur pausieren), Code, Art und Wert
    bleiben dann fest. Link `…?rabatt=CODE` auf jeder Shop-Seite: Der Proxy leitet über
    `/rabattlink` (Code und Ziel als Header), der Code kommt in den Korb, weiter geht es ohne den
    Parameter. Deckt der Code alles (0 €) ohne Abo, gilt die Bestellung ohne Mollie als bezahlt.
    Neues Recht `discounts:write` (Inhaber, Verwaltung); Seite unter Kunden → Rabattcodes, auch in
    den Einstellungen. Migration 0080.
81. **Rabattcodes für Abos und in den Schnittstellen** (01.11., Sitzung; P2 Schritt 2). Ein
    Prozent-Code gilt wahlweise nur für die erste Bestellung (Vorgabe), für die ersten n
    Lieferungen (2–99, die erste eingeschlossen) oder für jede Lieferung
    (`discount_codes.subscription_scope`/`subscription_deliveries`, Migration 0081). Fester Betrag
    und Gratisversand gelten nie für Folgelieferungen. Beim Anlegen des Vertrags (erste Zahlung)
    wird der Code als `subscription_contracts.coupon_discount` (`{ code, percent, toDelivery }`)
    festgehalten und wie das Rückhalteangebot auf den Stückpreis jeder Folgelieferung gerechnet
    (nach Abo- und Rückhalterabatt); läuft er aus, gilt die Lieferung danach als Preisänderung
    (Hinweis in der Erinnerung). In den Abo-Bedingungen der Kasse steht, ob der Code auch für
    Folgelieferungen gilt; Admin und Kundenportal zeigen ihn am Abo. Nach der ersten Einlösung sind
    auch diese Felder fest. Eine REST-API für Bestellungen gibt es noch nicht – Code und Nachlass
    stehen im Webhook `order.created` (`discount`, `discount_code`), im Claude-Werkzeug
    `wawisys_list_orders` und im Umsatzbericht (`discounts`; Bestseller nach Rabatt).
82. **Produktbewertungen** (01.11., Len: „ja“ zum Plan R1, nur Käufer und sofort veröffentlichen als
    Vorgabe; Phase R, docs/BEWERTUNGEN.md). Tabellen `reviews`, `review_media`, `review_votes`,
    `review_settings` mit RLS (Migration 0082). Ohne Einstellung sind Bewertungen aus – der Händler
    schaltet sie unter Einstellungen → Bewertungen ein. Abgeben im Shop über eine eigene Route
    `/bewertung` statt Server-Aktion (deren 1-MB-Grenze reicht nicht für Fotos); der Browser
    verkleinert Fotos auf 1600 px, der Server speichert sie über `packages/media` unter
    `reviews/<Firma>/<Artikel>` – **die Storefront schreibt damit erstmals in den gemeinsamen
    Speicher** (Volume war schon beschreibbar). Jede Bewertung ist erst nach dem Klick auf
    „Bewertung bestätigen“ (Seite aus dem Mail-Link, Knopf statt Aufruf, weil Mailprogramme Links
    vorab öffnen) sichtbar; erst dann zeigt sich, ob die Adresse den Artikel gekauft hat – beim
    Absenden nicht, sonst ließe sich fremder Einkauf abfragen. „Nur Käufer“ ohne Kauf löscht die
    Bewertung. Gekauft = bezahlte Bestellung mit einer Variante des Artikels unter derselben
    Adresse; Testbestellungen zählen nur, solange der Shop nicht eröffnet ist. Je Adresse und
    Artikel eine Bewertung, eine neue ersetzt die alte. Schimpfwörter und Links/E-Mail-Adressen im
    Text legen immer zur Prüfung vor; „erst prüfen“ gilt für alle Sterne gleich, Verbergen nur mit
    sachlichem Grund aus einer festen Liste (UWG Anhang Nr. 23b/23c). Anzeige vom Server: Filter
    und Sortierung über die Adresse, Pflichthinweis „So prüfen wir Bewertungen“ aus den
    Einstellungen (§ 5b Abs. 3 UWG), Name gekürzt, `AggregateRating` und die 5 obersten Bewertungen
    im Produkt-JSON-LD, Sterne auf allen Kacheln. „Hilfreich?“ mit zufälliger Kennung im Cookie
    (vom Besucher angeforderte Funktion), gespeichert nur als Hash. Die Bestätigungsmail hat in R1
    einen festen Text; bearbeitbar wird sie mit den Anfrage-Mails in R2. Recht
    `reviews:write` für Inhaber, Verwaltung und Kundenservice.
83. **Bitte um Bewertung per Mail** (01.11., Len: „ja“ zum Plan R2; Phase R). Nur mit Häkchen in
    der Kasse (`orders.review_consent_at`, nicht vorangekreuzt, nur sichtbar mit Bewertungen und
    Anfragen an; BGH VI ZR 225/17) – keine Anfragen für frühere Bestellungen. Geplant in
    `shipOrder` (digitale Artikel laufen bei Zahlung ebenfalls dort durch) als Zeile in
    `review_requests` und Mail-Job mit `run_after` = Versand + x Tage (1–60, Vorgabe 7); keine
    Abo-Verlängerungen, keine Testbestellungen im eröffneten Shop, keine abgemeldeten Adressen.
    Vor jeder Mail wird neu geprüft (Anfragen an, nicht storniert, nicht abgemeldet, nicht alles
    bewertet); höchstens eine Erinnerung nach y Tagen. Jede Mail bekommt einen eigenen Link, in der
    Datenbank nur dessen Hash (`token_hashes`), gültig 60 Tage. Über den Link bewertet man alle
    Artikel der Bestellung ohne Login und ohne zweite Bestätigung (die Mail ging an die Adresse der
    Bestellung) – daher „Verifizierter Kauf“; Prüfregeln wie in R1. Abmelden per Knopf auf der
    Seite aus dem Link, gespeichert als Hash der Adresse (`review_optouts`), gilt für alle
    künftigen Anfragen. Dankeschön: ein Rabattcode aus P2, gezeigt nach der Bewertung – für jede
    Sternezahl, wahlweise nur mit Foto; solche Bewertungen tragen „Mit Dankeschön bewertet“. Der
    Mail-Editor aus S9 ist jetzt eine gemeinsame Komponente; Bewertungsmails (Bitte, Erinnerung,
    Bestätigen) liegen unter Bewertungen → Mails mit dem Recht `reviews:write`, Platzhalter je
    Mail (neu `{artikel}`). Beileger im Paket: Link `…/produkt/<artikel>#bewertung-schreiben`
    öffnet das Formular; einen QR-Code erzeugt wawisys nicht (bräuchte eine neue Bibliothek).
    Migration 0083.
84. **Neue Bibliothek `qrcode`** (01.11., Len: „ja“). Abweichung vom Stack für den QR-Code des
    Beileger-Links (R2): `qrcode` 1.5.4 nur im Admin, erst beim Öffnen der Bewertungsseite im
    Browser geladen; erzeugt ein SVG zum Anzeigen und Herunterladen. Keine Daten verlassen den
    Browser.
85. **Bewertungen verwalten und beantworten (R3 Schritt 1)** (01.11., Len: Vorschläge „ja“).
    Admin-Liste mit Filtern (Sterne, Artikel, Schlagwort, verifiziert, Foto, ohne Antwort, Suche in
    Text/Name/E-Mail; die neuesten 200) und Massenaktionen (veröffentlichen, verbergen mit Grund,
    Schlagwort setzen/entfernen, löschen samt Fotos). Spam bekommt keinen eigenen Status, sondern
    „Verbergen“ mit Grund „Werbung oder Spam“. Schlagworte (`reviews.tags`, höchstens 10 je
    Bewertung, je 30 Zeichen) sieht nur der Händler. Öffentliche Antwort (`reviews.reply`,
    `replied_at`) erscheint im Shop unter der Bewertung – nicht im JSON-LD, weil schema.org dafür
    kein passendes Feld hat; mit Häkchen geht eine Mail an den Kunden (Vorlage „Antwort auf eine
    Bewertung“ im Mail-Editor). Hinweis an den Händler (abschaltbar, Vorgabe an): 1–3 Sterne sofort,
    sonst ein Sammel-Job je Firma um 18 Uhr deutscher Zeit; `reviews.notified_at` merkt, was gemeldet
    ist, bestehende Bewertungen gelten bei der Migration als gemeldet. Empfänger wie bei Bestellungen:
    E-Mail aus dem Firmenprofil, sonst der Inhaber. Kunde löschen anonymisiert seine Bewertungen
    („Ehemaliger Kunde“, E-Mail ersetzt; Text und Fotos bleiben), löscht unbestätigte samt Fotos und
    stoppt offene Bitten um Bewertung. Migration 0084.
86. **Melden und eigene Fragen (R3 Schritt 2)** (01.11., Plan von Len freigegeben). Melden (DSA
    Art. 16): unter jeder veröffentlichten Bewertung, mit Grund (gleiche sachliche Gründe wie beim
    Verbergen, dazu „Gefälscht oder nicht echt“), Text, freiwillig Name und E-Mail und der Pflicht-
    Erklärung „richtig und vollständig“; höchstens 10 Meldungen je IP und Stunde, dieselbe Adresse
    einmal je offener Meldung (`review_reports`). Der Händler bekommt sofort eine Mail und sieht im
    Admin den Reiter „Gemeldet“; er entscheidet einmal für alle offenen Meldungen einer Bewertung:
    bleibt (Begründung) oder verbergen (Grund). Wer eine E-Mail angegeben hat, bekommt die
    Entscheidung; danach wird die Adresse gelöscht. Eigene Fragen (`review_questions`,
    `review_answers`): Auswahl (2–8 Antworten), Skala 0–10 oder kurzer Text, Pflicht oder
    freiwillig, für alle Artikel oder bestimmte Kategorien, unter Bewertungen → Eigene Fragen.
    Antworten stehen an der Karte; nach Auswahl-Antworten filtert der Shop per Link (`?frage=…&
antwort=…`). Gestrichene Optionen zählen im Filter nicht mehr, gelöschte Fragen nehmen ihre
    Antworten mit. Migration 0085.
87. **Bewertungs-Umzug per CSV (R3 Schritt 3)** (02.11., Plan von Len freigegeben). Unter
    Bewertungen → „Import und Export“: CSV/XLSX aus Judge.me, Shopify Product Reviews oder
    WooCommerce hochladen (Quelle wird an den Spalten erkannt), Spalten zuordnen, Probelauf mit
    Zählung und Liste der fehlenden Artikel, dann Hintergrund-Job `review_import` mit Fortschritt
    (wie der Artikel-Import). Artikel-Zuordnung in dieser Reihenfolge: alte Artikel-Nummer aus dem
    Shop-Umzug (`import_refs`), SKU, Handle (Slug oder alte Adresse über die Weiterleitungen),
    eindeutiger Titel. `reviews.import_ref` (eindeutig je Firma; Nummer der Quelle, sonst
    Prüfsumme des Inhalts) verhindert doppelten Import; `reviews.imported_from` steht im Shop als
    „Übernommen von …“, und „So prüfen wir Bewertungen“ bekommt dann einen Satz zur Herkunft.
    Datum, Status (Spam → verborgen mit Grund, nicht freigegeben → Prüfung, Papierkorb zieht nicht
    um), Antwort des Shops (WooCommerce: Antwort-Zeilen mit Eltern-Nummer) und „Verifizierter
    Kauf“ nur aus der Quelle. Keine Mails, kein Hinweis an den Händler. Fotos lädt der Job von den
    Adressen in der Datei: nur https, interne Ziele gesperrt (`safeFetch`), höchstens 10 MB und 5 je
    Bewertung, bis zu 3 Weiterleitungen mit erneuter Prüfung je Station. Hat dieselbe Adresse den
    Artikel hier schon bewertet, wird die Zeile übersprungen. Export: alle bestätigten Bewertungen
    als CSV im Judge.me-Format (Komma) mit E-Mail, Antwort und Foto-Adressen; Ersatzadressen
    (anonymisiert, Import ohne Adresse) bleiben leer. Migration 0086.
88. **Menü: Lager, Bewertungen, Rabattcodes als eigene Bereiche** (02.11., Len). Seitenleiste:
    „Lager“ unter „Artikel“, „Bewertungen“ und „Rabattcodes“ unter „Kunden“, je nach Recht; aktiv
    ist der längste passende Eintrag. Auf dem Handy (unten nur fünf Plätze) als Reiter oben:
    „Artikel | Lager“ und „Kunden | Bewertungen | Rabattcodes“. Die Einstellungen bleiben unter
    Einstellungen: Bewertungen (An/Aus, Regeln, Bitte per Mail, Dankeschön-Code, eigene Fragen,
    Mail-Texte, Beileger-Link) und Lager (siehe Punkt 89); „Rabattcodes“ führt dort weiter auf die
    Liste.
89. **Mehrere Lager** (02.11., Plan von Len freigegeben). `warehouses` je Firma (Name eindeutig,
    Adresse, „Für den Shop“, genau ein Standard-Lager, Reihenfolge), jede Firma hat mindestens das
    „Hauptlager“ (Migration legt es an, alte Buchungen gehören dorthin; neue Firmen bekommen es
    beim ersten Zugriff). Jede Journalzeile trägt ihr Lager; `warehouse_stock` (Bestand je Lager)
    und `stock_levels` (Summe der Shop-Lager = was der Shop als verfügbar zeigt) schreibt nur der
    Trigger, damit lesen Shop, Warenkorb, Feeds und Abos unverändert. Verkauf ohne festes Lager:
    erst Standard-Lager, dann die übrigen Shop-Lager der Reihe nach, bei parallelen Käufen bis zu
    drei Versuche; Storno zurück in die Lager des Verkaufs. Neuer Grund „Umbuchung“ (−/+ als zwei
    Zeilen). „Für den Shop“ umschalten rechnet `stock_levels` per Trigger neu. Löschen nur ohne
    Buchungen und nicht das Standard-Lager (Journal bleibt vollständig). Artikel-Import: Bestand
    gilt fürs Standard-Lager; API (`POST /stock/movements`) und Claude (`wawisys_adjust_stock`)
    nehmen optional `warehouse` (ID oder Name). Lager verwalten mit `settings:write`, buchen mit
    `stock:write`. Migration 0087. Später möglich: Lagerplätze, Regeln je Lager für den Versand,
    Mindestbestand je Lager.
90. **Versandetiketten über Sendcloud – Schritt 1: Verbindung und Gewichte** (03.11., Plan von Len
    freigegeben). Sendcloud API v3 (`panel.sendcloud.sc/api/v3`, HTTP Basic mit Public/Secret Key
    des Händlers), Zugang in `shipping_accounts` (geheimer Schlüssel verschlüsselt mit
    `PAYMENT_SECRET` wie bei den Zahlungsanbietern, RLS). Beim Verbinden prüft wawisys die
    Schlüssel über die Absenderadressen; gibt es nur eine, wird sie übernommen. Einstellungen:
    Absender, Etikett A4 oder A6, Verpackungs- und Standardgewicht (für Varianten ohne Gewicht).
    Je Versandzone eine Standard-Versandart (`shipping_zones.shipping_option_code`/`_name`), live
    aus Sendcloud für die Strecke Deutschland → erstes Land der Zone. Gewicht je Variante in Gramm
    (`variants.weight`) im Artikel, im CSV-Import (Gramm oder kg, z. B. Shopify „Variant Grams“,
    WooCommerce „Weight (kg)“) und in der REST-API; ohne Angabe bleibt das bisherige Gewicht.
    Die Shop-Umzüge übernehmen noch kein Gewicht. Trennen löscht Zugang und Versandarten der
    Zonen. Migration 0088.
91. **Versandetiketten Schritt 2: Etikett aus der Bestellung** (03.11., Plan von Len freigegeben).
    In der Bestellung (Recht „versenden“, nur bezahlt oder versendet, mit Versand) die Karte
    „Versandetikett“: Versandart live aus Sendcloud für das Lieferland, Standard der Zone
    vorausgewählt; Gewicht = Varianten × Menge (ohne Gewicht das Standardgewicht, Box-Inhalte
    statt der Box, Artikel ohne Versand zählen nicht) plus Verpackung, änderbar. Sendcloud
    `POST /shipments/announce`, danach das PDF (`/parcels/{id}/documents/label`, A4 oder A6) im
    Speicher unter `tenants/<id>/labels/` – ausgeliefert nur über die Admin-Route; fehlt es, wird
    es beim Öffnen nachgeladen. Häkchen „gleich als versendet markieren“ (vorbelegt bei bezahlten
    Bestellungen) ruft den normalen Versand auf (Versandmail, Rechnung), Versanddienst aus
    Sendclouds Kürzel. Ohne Häkchen schlägt „Abwickeln“ Dienst und Sendungsnummer des Etiketts
    vor. Höchstens ein aktives Etikett je Bestellung; Storno über Sendcloud (`…/cancel`, auch
    „beantragt“), die Zeile bleibt als „storniert“, die Sendungsnummer verschwindet von der
    Bestellung (Status bleibt). Testbestellungen nehmen immer `sendcloud:letter` (kostenlos).
    Außerhalb der EU (Schweiz, Liechtenstein) kein Etikett aus wawisys, weil Zolldaten fehlen.
    `shipping_labels` mit RLS, Migration 0089.
92. **Versandetiketten Schritt 3: Sammeletiketten und Zustellstatus** (03.11., Plan von Len
    freigegeben). Seite „Etiketten erstellen“ (aus „Bestellungen“, Recht „versenden“): bezahlte
    Bestellungen mit Versand und ohne aktives Etikett, älteste zuerst, je mit Versandart der Zone
    und berechnetem Gewicht; ohne Versandart für das Land nicht wählbar. Höchstens 20 auf einmal
    (Grenze von Sendclouds Sammel-PDF), nacheinander erstellt, Fehler je Bestellung als
    „übersprungen“ mit Grund; Häkchen „gleich versendet“ (vorbelegt). Danach ein gemeinsames PDF
    live von Sendcloud (`/parcel-documents/label?parcels=…`), einzelne PDFs entstehen dabei nicht
    gleich, sondern beim ersten Öffnen. Zustellstatus: Webhook `parcel_status_changed` an
    `/api/sendcloud/webhook/<firma>` – je Firma eine Adresse, die Signatur (HMAC-SHA256,
    Header `Sendcloud-Signature`) wird mit deren Secret Key geprüft, damit ist die Firma aus der
    Adresse bestätigt. Gespeichert: Status-Nummer, Text und Zeitpunkt am Etikett (ältere
    Meldungen überschreiben keine neueren), bei Status 11 „zugestellt“ mit Datum; die Bestellung
    zeigt „Zugestellt“ im Ablauf. Unbekannte Pakete werden still bestätigt. Migration 0090.
93. **DHL direkt – Schritt 1: Zugang** (04.11., Plan von Len freigegeben; Produkte nach Lens
    Wahl: DHL Paket `V01PAK`, Kleinpaket `V62KP`, Paket International `V53WPAK`). Schnittstelle
    Parcel DE Shipping v2 (`api-eu.dhl.com/parcel/de/shipping/v2`), Anmeldung per OAuth (Passwort-
    Fluss: Systembenutzer des Geschäftskundenportals + App-Schlüssel und Secret von wawisys aus
    developer.dhl.com in `DHL_API_KEY`/`DHL_API_SECRET`, Token im Speicher bis kurz vor Ablauf);
    Basic Auth nicht, weil DHL sie abschaltet. Zugang als zweiter Eintrag in `shipping_accounts`
    (`provider = 'dhl'`, Passwort verschlüsselt, dazu `billing_numbers`, `sender`, `sandbox`).
    Abrechnungsnummer = 14 Zeichen, Stellen 11–12 = Verfahren des Produkts (01/62/53). Beim
    Speichern prüft wawisys mit `validate=true` eine Probesendung (legt nichts an); leeres Passwort
    = unverändert. Testmodus nutzt die DHL-Sandbox mit DHLs öffentlichen Test-Zugangsdaten und
    Abrechnungsnummern (`3333333333` + Verfahren + `01`). Zonen-Versandart `dhl-direct:<Produkt>`
    (Paket/Kleinpaket nur Deutschland, International nur Ausland; Zonen, die beides mischen,
    bekommen kein DHL-Produkt); Trennen vergisst nur die Versandarten des eigenen Anbieters.
    Ohne `DHL_API_KEY` zeigt der Admin nur einen Hinweis. Lange Formulare behalten ihre Eingaben
    nach einer Fehlermeldung. Migration 0091.
94. **DHL direkt – Schritt 2: Etiketten** (04.11., Plan von Len freigegeben). Der Anbieter folgt
    der Versandart: `dhl-direct:<Produkt>` → DHL (`POST /orders`, Etikett als PDF direkt in der
    Antwort, A4 oder 100 × 200 mm), sonst Sendcloud. Referenz auf dem Etikett „Bestellung
    <Nr.>“; die Straße wird in Straße und Hausnummer geteilt. E-Mail und Telefon der Kunden gehen
    nicht an DHL (Paketankündigung bräuchte deren Einwilligung). Gewichtsgrenze je Produkt
    (Kleinpaket 1 kg, sonst 31,5 kg) wird vorher geprüft. Testbestellungen gehen immer in die
    DHL-Sandbox, auch wenn der Zugang echt ist. Fehlt das gespeicherte PDF, holt wawisys es mit
    `GET /orders?shipment=…` nach. Storno `DELETE /orders` (nur vor dem Tagesabschluss).
    Sammeletiketten mischen beide Anbieter (gemeinsames PDF siehe Punkt 95). Keine Migration.
95. **`pdf-lib` für Sammel-PDFs** (04.11., Len: „ja“). DHL liefert jedes Etikett als eigenes PDF;
    `pdf-lib` 1.17.1 (MIT, nur im Admin) hängt die Seiten unverändert aneinander – keine
    Skalierung, DHL verlangt die Originalgröße. Sendcloud-Etiketten kommen weiter gesammelt von
    Sendcloud und werden mit den DHL-Etiketten zu einem PDF zusammengefügt; „Alle drucken (PDF)“
    gilt wieder für alle. Dazu: Im DHL-Testmodus sind Systembenutzer und Passwort freiwillig, weil
    die Sandbox DHLs eigene Test-Zugangsdaten nutzt.
96. **DHL direkt – Schritt 3: Zustellstatus** (04.11., Plan von Len freigegeben). DHL meldet nichts
    von selbst (kein Webhook wie bei Sendcloud), also fragt der Worker die Sendungsverfolgung ab
    (Shipment Tracking – Unified, `api-eu.dhl.com/track/shipments`, nur der App-Schlüssel von
    wawisys im Header `DHL-API-Key`). DHL erlaubt anfangs 250 Abfragen am Tag und eine alle 5
    Sekunden: stündlich höchstens `DHL_TRACKING_PER_HOUR` (Standard 10) Sendungen, jede höchstens
    alle 3 Stunden, nur 30 Tage nach dem Etikett, mit 5 Sekunden Pause dazwischen; der Lauf geht
    neben den Jobs her. Nie abgefragte und am längsten nicht abgefragte Sendungen zuerst; bei
    401/403/429 endet der Lauf. Testetiketten (Sandbox) kennt die Sendungsverfolgung nicht und
    werden nicht abgefragt. Die Firmen mit offenen Sendungen liefert `dhl_tracking_tenants()`
    (SECURITY DEFINER, nur Kennungen). Stand und „Zugestellt“ stehen in denselben Spalten wie bei
    Sendcloud; ältere Meldungen überschreiben keine neueren. Migration 0092
    (`tracking_checked_at`). `DHL_API_KEY`/`DHL_API_SECRET` stehen jetzt auch in
    `deploy/compose.mittwald.yml`.
97. **Betreiber-Bereich `/betrieb`** (04.11., Len: „ja“ zu B1–B3, nur seine Adresse, Kundenabos
    gesperrter Firmen pausieren „wenn rechtlich erlaubt“). Zugang nur für bestätigte Adressen aus
    `OPERATOR_EMAILS` (sonst 404), Link unter Mehr. Wie bei wytboard nur Kennzahlen und
    Inhaber-Kontakt je Firma (Tarif, Mitglieder, Artikel, Bestellungen der letzten 30 Tage,
    Shop-Status, Domains, letzte Aktivität) – keine Kunden, Bestellinhalte oder Umsätze einzelner
    Firmen. **Firma sperren** (mit Grund, Mail an den Inhaber): Shop antwortet mit 503
    „vorübergehend nicht erreichbar“ (Suchmaschinen behalten ihn), Admin zeigt Mitgliedern nur
    `/gesperrt` mit Grund (andere, nicht gesperrte Firmen bleiben wählbar), API-Schlüssel und
    Claude ruhen, der Abo-Planer lässt die Firma aus – nichts wird abgebucht oder geliefert.
    Beim **Entsperren** laufen überfällige Abos ab dem Tag im gewohnten Takt weiter; ausgefallene
    Termine werden weder nachgeliefert noch nachträglich abgebucht (sonst kämen mehrere
    Abbuchungen auf einmal). Kunden schreibt wawisys dabei nicht an – das bleibt Sache des Händlers
    (Mail an den Inhaber sagt es). Rechtliche Einschätzung (nicht anwaltlich geprüft, siehe
    `LEGAL_TODO.md`): Nicht abzubuchen, solange nicht geliefert werden kann, ist für die Kunden die
    sichere Seite; die Verträge zwischen Händler und Kunden ändert wawisys nicht. **Person
    sperren:** alle Sitzungen gelöscht, keine neue Anmeldung (Better-Auth-Hook), API-Schlüssel und
    Claude-Zugriffe der Person ruhen; sich selbst nicht. **Löschen:** Firma mit denselben Regeln
    wie beim Inhaber (nie intern, nicht mit echten Rechnungen – 10 Jahre Aufbewahrung, dann
    sperren –, nicht mit laufendem Tarif oder eigener Domain), Name eintippen; Person nur, wenn sie
    keine Firma als Inhaber führt, E-Mail eintippen. Jede Aktion steht im Betreiber-Protokoll
    (wer, wann, was, Grund) – ohne Fremdschlüssel, damit es das Löschen überdauert. Sperren liegen
    in eigenen Tabellen, die die App nicht schreiben darf. Migration 0093.
98. **Krypto-Audit: Format der verschlüsselten Geheimnisse** (06.11., Audit im Modus „fix“, von Len
    freigegeben; `SECURITY_AUDIT.md`). secret-box schreibt jetzt das projektübergreifende Format
    `v1:<keyId>:<base64url(nonce‖daten‖tag)>`: Schlüssel per HKDF-SHA256 statt SHA-256 über das
    Geheimnis, `keyId` als Fingerabdruck des Geheimnisses, Associated Data „tabelle.spalte:tenantId“
    (ein Wert passt nur in seine Spalte und zu seiner Firma). Das Altformat `v1.<iv>.<tag>.<daten>`
    wird weiter gelesen; `upgrade-secrets.js` (mit `--dry-run`) bzw. das Umschlüsseln beim Start
    stellen es um. Verworfen: Datensatz-ID als Kontext – Zahlungs-, Versand- und Importzugänge haben
    je Firma und Anbieter genau eine Zeile, die ID entsteht teils erst beim Einfügen.
99. **Passwörter mit Argon2id** (06.11., Krypto-Audit, von Len freigegeben). Better Auth hasht von
    sich aus mit scrypt N = 2^14, r = 16, p = 1 (32 MiB) – unter der OWASP-Empfehlung. Jetzt
    Argon2id m = 64 MiB, t = 3, p = 1 über `node:crypto` (`crypto.argon2`, ab Node 24.7, im Image
    `node:24-alpine`), PHC-Format, `packages/db/src/passwords.ts`. Keine neue Abhängigkeit.
    Alte scrypt-Hashes werden weiter geprüft und nach der nächsten erfolgreichen Anmeldung ersetzt
    (Hook nach `/sign-in/email`). Verworfen: `argon2`/`@node-rs/argon2` (native Pakete im
    Standalone-Build), bcrypt (schwächer, 72-Byte-Grenze).
100. **Eigene Schlüssel für die Feldverschlüsselung: `ENCRYPTION_KEYS`** (06.11., Krypto-Audit F-03,
     von Len freigegeben). secret-box verschlüsselt nicht mehr mit Schlüsseln aus `AUTH_SECRET`
     bzw. `PAYMENT_SECRET`, sondern mit `ENCRYPTION_KEYS="k1:<base64 32 Byte>[,k0:…]"` (erster
     aktiv, `keyId` im Ciphertext), wie in emuchat. In Produktion Pflicht für Admin und Storefront,
     erzeugt von `deploy/ensure-secrets.mjs`; lokal aus `AUTH_SECRET` abgeleitet. Auch die
     OAuth-Client-Secrets (bisher von Better Auth mit `AUTH_SECRET` verschlüsselt) laufen über
     secret-box (`storeClientSecret`). Altwerte bleiben lesbar; `upgrade-secrets.js` stellt um.
     Neue Abhängigkeit `@noble/ciphers` (2.4.0, schon über Better Auth im Lockfile) in `@wawisys/db`:
     nur, um Better Auths XChaCha20-Poly1305-Altwerte im Migrations-Image ohne Better Auth zu lesen.
     Verworfen: `AUTH_SECRET` weiter nutzen (ein Wechsel hinge an allen gespeicherten Zugängen).

101. **Node 24 bleibt** (25.11., Len). Node 24 ist LTS bis April 2028; ein Wechsel auf 26 bringt
     derzeit nichts außer Risiko. Dependabot ignoriert Major-Sprünge von `node` (Docker) und
     `@types/node`; die PRs #1–#3 und #5 sind geschlossen. Patch- und Minor-Stände der 24er-Reihe
     kommen weiter. Wechsel erst gemeinsam (Docker, `.nvmrc`, `engines`, CI) in einem Schritt.

102. **Kundenprojekte außerhalb dieses Repos** (05.12., Len). Konzepte, Angebote und Code für
     einzelne Kunden (etwa eine eigene Shopify-App auf Basis der Abo-Logik) liegen in eigenen,
     privaten Repos. Wiederverwendbare Logik, die dabei entsteht, kommt als Paket hierher.

103. **wawisys wird Open Source unter AGPL-3.0, Auftritt auf GitHub wie bei üblichen Open-Source-Projekten** (05.12., Len).
     Das Repo wird öffentlich, Lizenz `AGPL-3.0-only` (`LICENSE`, `package.json`): Wer wawisys
     verändert und als Dienst betreibt, muss den Quellcode offenlegen – das schützt das gehostete
     Angebot vor geschlossenen Kopien. Aufbau: README mit Logo, Titelbild,
     Funktionen und Community-Links; `.github/` mit CONTRIBUTING, Verhaltenskodex, CLA,
     Markenrichtlinie, drei Issue-Vorlagen, Labels (`.github/labels.json`,
     `scripts/github-labels.sh`) und Release-Notes per release-drafter (Tags `wawisys/vX.Y.Z`).
     Logo, Titelbild und Screenshots sind Platzhalter unter `.github/assets/`. Die CLA lässt eine
     spätere kommerzielle Zweitlizenz offen. CLA und Markenrichtlinie sind Entwürfe (`LEGAL_TODO.md`).
     Bewusst so: Dependabot öffnet weiter gruppierte Minor-/Patch-Updates (Punkt 101,
     ENTWICKLERREGELN Abschnitt 5) statt nur Sicherheitsupdates; eine CI statt Workflows je Paket.
     Folgt: AGPL § 13 – Verwaltung und Shops brauchen einen Link „Quellcode“ auf das Repo.
     Verworfen: MIT (erlaubt geschlossene gehostete Kopien), Business Source License (nicht
     Open Source im Sinne der OSI).

104. **Selbst hosten neben wawisys Cloud** (05.12., Len). Zwei Wege: Kunden buchen
     wawisys Cloud auf wawisys.com, oder ein Unternehmen betreibt wawisys selbst. Schalter
     `SELF_HOSTED=true` im Admin: neue Firmen mit `plan = 'internal'` (kein Tarif, keine Grenzen),
     keine AGB/AVV-Bestätigung des Cloud-Betreibers, Menüpunkte „Abo-Tarif“ und „Rechtliches“
     ausgeblendet, Händler-Domains nach DNS-Nachweis sofort aktiv. `SIGNUP_ENABLED=false` schließt
     die Registrierung (auch Better Auth `disableSignUp` und das Onboarding). HTTPS übernimmt Caddy
     mit `on_demand_tls`; die Storefront beantwortet `/tls-check` nur für bestehende Shops und
     verifizierte Domains, damit niemand fremde Namen auf den Server zeigen lässt und Zertifikate
     verbraucht. Vorlage `deploy/selbst-hosten/` (Compose, Caddyfile, `.env.example`), Anleitung
     `docs/SELBST-HOSTEN.md`. Die Betreiberdaten in `@wawisys/legal` bleiben die von wawisys Cloud
     (öffentlich, nur in der Cloud angezeigt). mittwald-Kennungen stehen nicht mehr im Repo, sondern
     in `deploy/.env`. Offen: Firma selbst gehostet löschen (interne Firmen sind gesperrt). Link
     „Quellcode“ nach AGPL § 13 erledigt (Punkt 105). Verworfen: Betreiberdaten per Umgebungsvariablen (die
     Marketing-Seite wird statisch gebaut, und selbst gehostet werden sie nicht gebraucht); eigener
     Lizenzserver (widerspricht Open Source).

105. **Ein Code-Repo: wawisys/wawisys; das private Repo nur noch für den Cloud-Betrieb** (06.12., Len).
     Produktcode entsteht ab jetzt nur im öffentlichen Repo `wawisys/wawisys` (Branch, PR, CI
     grün, Squash-Merge; Merge-Commits und Rebase sind abgeschaltet, Branches werden nach dem Merge
     gelöscht). Das private Repo `herrlen/wawisys` hält nur noch, was nicht öffentlich gehört:
     mittwald-Vorlage und Deploy, Kundenprojekte, Notizen. wawisys Cloud zieht dieselben Images wie
     Selbsthoster (`ghcr.io/wawisys/wawisys-*`) mit fester Version – so läuft in der Cloud genau der
     öffentliche Code, und AGPL § 13 ist ohne Sonderstand erfüllt. Versionen: Release in GitHub
     veröffentlichen legt den Tag `wawisys/vX.Y.Z` an, die CI baut dazu Images mit `vX.Y.Z`
     (zusätzlich zu `latest` und `sha-…`). Link „Quellcode“ (§ 13) unten auf „Mehr“ in der
     Verwaltung und in jedem Shop-Fuß, Ziel `SOURCE_URL` (Standard: dieses Repo; wer verändert
     betreibt, trägt sein eigenes ein). Regelsätze für `main` folgen beim Umschalten auf öffentlich
     (im privaten Repo nur mit GitHub Team). Verworfen: zwei Repos mit gleichem Code parallel
     pflegen (laufen auseinander, Cloud wäre ein nicht veröffentlichter Stand).
     Nachtrag 06.12.: Der Link zeigt beim offiziellen Repo auf den laufenden Commit (`GIT_SHA`).
     Leeres `SOURCE_URL` blendet ihn aus – so in wawisys Cloud, solange das Repo privat ist
     (sonst 404 für Besucher; die Rechteinhaberin bindet § 13 nicht, Vorabeinschätzung Anwalt).

106. **Migrationen nach Zeitstempel-Abgleich statt „nur neuere“** (06.12., Len). Drizzles
     `migrate()` führt nur Migrationen aus, deren `when` neuer ist als das der zuletzt
     ausgeführten; eine ältere offene Migration überspringt es still. Das trifft jeden, der zwei
     Entwicklungsstände zusammenführt – vor allem Unternehmen, die wawisys mit eigenen Migrationen
     weiterentwickeln und ein Update von uns hineinmergen (docs/EIGENE-VERSION.md), aber auch uns
     bei einem lange offenen Branch. `runMigrations` (`packages/db/src/migrations.ts`) liest die
     Migrationen weiter mit Drizzles `readMigrationFiles`, prüft aber je Migration, ob ihr `when`
     schon in `drizzle.__drizzle_migrations.created_at` steht. Offene ältere Migrationen werden
     nachgeholt und beim Start gemeldet („Migration … nachgeholt“), schlägt eine fehl, nennt die
     Meldung den Grund. Alles in einer Transaktion mit Advisory-Lock. Tabelle und Inhalt bleiben
     die von Drizzle, bestehende Datenbanken laufen ohne Umstellung weiter (geprüft: In der ganzen
     Historie wurde kein `when` einer Migration nachträglich geändert). Verworfen: Abgleich über
     den Hash (eine nachträglich korrigierte SQL-Datei würde erneut ausgeführt) und Abbruch statt
     Nachholen (der Kunde käme ohne Hilfe nicht weiter; ein echter Konflikt bricht ohnehin mit
     Fehlermeldung ab).
