# wawisys – Konzept v1: Schlanke Warenwirtschaft + Multi-Tenant-Shop

24.10.2026 · Len

## Zielbild & Abgrenzung

wawisys ist eine Multi-Tenant-SaaS auf app.wawisys.com: Eine Firma registriert sich, legt Artikel und Bestand an und hat in unter 30 Minuten einen mobilen Shop auf ihrer eigenen Domain live. Phase 1 deckt nur den Weg "Artikel anlegen → verkaufen → Bestellung abwickeln" ab.

| Bereich | weclapp / plentyONE | wawisys MVP |
| --- | --- | --- |
| Artikel & Varianten | Voll, inkl. Stücklisten, Sets | Artikel + einfache Varianten (Größe/Farbe), Bilder, Preise |
| Lager | Mehrlager, Lagerplätze, Chargen | 1 Lager, Bestand pro Variante, Auto-Abbuchung bei Bestellung |
| Aufträge | Angebot → Auftrag → Lieferschein → Rechnung | Bestellung → bezahlt → versendet, Rechnung als PDF |
| Kanäle | Marktplätze (Amazon, eBay, Otto) | Nur eigener Shop |
| CRM / Buchhaltung | Integriert bzw. DATEV-Schnittstelle | Kundenliste, CSV-Export (DATEV später) |
| Shop | Eigener CMS-Shop / Ceres | 1 mobile-first Template, Logo/Farben/Texte anpassbar |

**Bewusst nicht im MVP:** Marktplätze, Mehrlager, Einkauf/Bestellwesen beim Lieferanten, B2B-Preislisten, Mehrsprachigkeit. Der öffentliche App-Store folgt später – API, Webhooks, Importer und Claude-MCP sind aber Teil des MVP (siehe nächster Abschnitt).

## Funktionsumfang MVP

Elf Module reichen, um einen Shop rechtssicher zu starten; alles andere kommt in Phase 2.

| Modul | Muss im MVP | Details |
| --- | --- | --- |
| Account & Team | Ja | Registrierung, E-Mail-Verifizierung, Login (Magic Link + Passwort), Passwort vergessen und ändern, Einladen per E-Mail, Rollen nach Aufgaben: Inhaber, Verwaltung, Lager, Versand, Buchhaltung, Kundenservice (Sprint C7) |
| Firmenprofil | Ja | Firmendaten, USt-ID, Kleinunternehmer-Schalter, Bankdaten für Rechnung |
| Artikel | Ja | Titel, Beschreibung, SKU, EAN, Preis brutto, Steuersatz 19/7 %, Varianten, Bilder, Kategorie, aktiv/inaktiv, CSV-Import |
| Lager | Ja | Bestand pro Variante, Buchungsjournal (Eingang, Verkauf, Korrektur), Warnung bei Mindestbestand |
| Bestellungen | Ja | Liste mit Status (neu, bezahlt, versendet, storniert), Detail, Tracking-Nr., Storno mit Rückbuchung |
| Kunden | Ja | Automatisch aus Bestellungen, Gastkauf, optional Kundenkonto |
| Rechnungen | Ja | Fortlaufende Nummernkreise, PDF, E-Mail an Kunden; ab 2027 E-Rechnung für B2B mitdenken |
| Zahlung | Ja | Drei Anbieter, pro Shop einzeln aktivierbar: Stripe Connect (Karte, Klarna, Apple/Google Pay), Mollie Connect (iDEAL, Bancontact, Karte, Klarna – stark in NL/BE), PayPal Complete Payments (PayPal, Später bezahlen, Lastschrift). Geld fließt jeweils direkt an den Händler |
| Versand | Ja | Versandzonen + Pauschalen, Gratis-ab-Schwelle; DHL-Label in Phase 2 |
| Shop-Einstellungen | Ja | Logo, Farben, Startseiten-Banner, Pflichtseiten (Impressum, AGB, Widerruf, Datenschutz), Domain |
| Dashboard | Light | Umsatz heute/30 Tage, offene Bestellungen, niedriger Bestand |

**Mobile Admin:** Das Backend selbst ist ebenfalls mobile-first (PWA), damit Händler Bestellungen und Bestand am Handy pflegen – das ist ein klares Differenzierungsmerkmal gegenüber weclapp und plentyONE.

## Migration, Plugins & Claude-MCP

Der Wechsel ist das stärkste Verkaufsargument: Händler verbinden ihren alten Shop oder ihre alte WaWi per API-Schlüssel, und wawisys übernimmt Artikel, Bestand, Kunden und Bestellhistorie in einem Lauf – inklusive 301-Weiterleitungen, damit SEO-Rankings erhalten bleiben.

### Importer

| Quelle | Zugang | Übernommen wird | Besonderheit |
| --- | --- | --- | --- |
| Shopify | Admin GraphQL API (Custom-App-Token), alternativ CSV | Produkte + Varianten, Bilder, Kollektionen → Kategorien, Bestand, Kunden, Bestellungen, URLs | Bulk Operations für große Kataloge; Handles als Slugs übernehmen |
| WooCommerce | REST API v3 (Consumer Key/Secret), alternativ CSV | Einfache + variable Produkte, Attribute, Kategorien, Bestand, Kunden, Bestellungen | Variable Produkte → Varianten; Permalinks für 301-Liste |
| Shopware 6 | Admin API (Integration, OAuth Client Credentials) | Produkte + Varianten, Eigenschaften, Kategorien, Medien, Kunden, Bestellungen | Shopware 5 nur per CSV |
| plentyONE | REST API (API-Benutzer) | Artikel + Varianten, Merkmale, Bestände, Kontakte, Aufträge | Mehrere Lager werden im MVP zu einem Bestand summiert |
| weclapp | REST API (AuthenticationToken) | Artikel, Bestände, Kunden, Aufträge, Rechnungen als Archiv | Alte Belegnummern bleiben als Referenz erhalten |
| Billbee | REST API (API-Schlüssel + Benutzer/API-Passwort) | Artikel, Bestände, Kunden, Aufträge | Auf Lens Wunsch (25.10.) ergänzt; Billbee ist meist Auftragsverwaltung neben einem Shop |
| Alles andere | CSV/XLSX mit Mapping-Assistent | Artikel, Bestand, Kunden | Fallback |

Ablauf eines Imports:

1. **Verbinden:** Zugangsdaten mit reinen Leserechten eingeben.
2. **Vorschau:** Anzahl Artikel/Kunden/Bestellungen, Mapping von Steuersätzen, Kategorien und Attributen prüfen.
3. **Probelauf** in einen Test-Shop, Fehlerliste ansehen.
4. **Import** als Hintergrund-Job mit Fortschrittsanzeige und Protokoll.
5. **Delta-Sync** bis zum Umzugstag (neue Bestellungen und Bestände nachziehen).
6. **Umzug:** Domain umstellen, 301-Liste alter URLs aktiv.

### Plugins & App-Store

Erweiterbarkeit entsteht in drei Stufen; die erste gehört ins Fundament, weil Importer und MCP darauf aufbauen. Die Importer werden selbst als erste Apps gebaut – das beweist, dass die API trägt.

| Stufe | Umfang | Wann |
| --- | --- | --- |
| Öffentliche API + Webhooks | REST-API mit API-Keys pro Tenant und Scopes; Events wie order.created, stock.changed, product.updated | MVP |
| Apps (OAuth) | Drittanbieter installieren Apps per OAuth, erhalten Scopes, binden Admin-Seiten (iFrame) und Shop-Blöcke ein | Phase 2 |
| App-Store | Verzeichnis, Review-Prozess, Abrechnung über Stripe | Phase 3 |

### Claude-MCP

Ein Remote-MCP-Server macht wawisys direkt aus Claude bedienbar – nach demselben Muster wie bei inhouseticket und wytboard. Endpoint `app.wawisys.com/mcp` (ENTSCHEIDUNGEN.md, Punkt 26), Streamable HTTP, Login per OAuth; jeder User sieht nur seinen Tenant und darf nur, was seine Rolle erlaubt.

| Tool | Zweck | Schreibt |
| --- | --- | --- |
| wawisys\_search\_products | Artikel und Varianten suchen | Nein |
| wawisys\_upsert\_product | Artikel anlegen, Texte und Preise ändern | Ja |
| wawisys\_adjust\_stock | Bestand mit Grund buchen | Ja |
| wawisys\_low\_stock | Artikel unter Mindestbestand | Nein |
| wawisys\_list\_orders | Bestellungen nach Status/Zeitraum | Nein |
| wawisys\_update\_order | Status setzen, Tracking-Nr. eintragen | Ja |
| wawisys\_sales\_report | Umsatz, Top-Artikel, Vergleich zum Vorzeitraum | Nein |
| wawisys\_import | Migration starten und Status abfragen | Ja |

Typischer Einsatz: "Schreib SEO-Beschreibungen für alle Artikel ohne Text" oder "Welche Artikel laufen diese Woche leer?". Schreibende Tools sind als solche markiert, damit Claude vor Änderungen nachfragt.

## Onboarding-Flow: Firma → Shop → eigene Domain

Der Händler ist nach 6 Schritten live; die Domain ist optional, der Shop läuft sofort unter einer Subdomain.

1. **Registrieren** auf app.wawisys.com/signup: E-Mail, Passwort, Firmenname → Tenant wird angelegt.
2. **Firmendaten** erfassen: Adresse, USt-ID, Kleinunternehmer ja/nein, Logo.
3. **Shop anlegen:** Name + Slug → sofort erreichbar unter `slug.shops.wawisys.com` (Wildcard-Subdomain mit Wildcard-SSL).
4. **Erste Artikel** anlegen oder per CSV importieren; Bestand setzen.
5. **Zahlung verbinden:** Händler aktiviert Stripe, Mollie und/oder PayPal und durchläuft das jeweilige Partner-Onboarding (Stripe Connect, Mollie OAuth, PayPal Partner Referral); KYC liegt beim Zahlungsanbieter, nicht bei uns.
6. **Eigene Domain verbinden** (optional):
   1. Händler gibt `shop.firma.de` oder `firma.de` ein.
   2. App zeigt DNS-Einträge: `CNAME shop → shops.wawisys.com` bzw. für die Root-Domain einen `A`-Record auf unsere Ingress-IP; dazu ein `TXT _wawisys-verify` mit Token.
   3. Hintergrund-Job prüft alle 5 Minuten DNS + TXT; nach Treffer wird automatisch ein Let's-Encrypt-Zertifikat ausgestellt (On-Demand-TLS).
   4. Status in der App: ausstehend → verifiziert → SSL aktiv → live. Die Subdomain leitet danach per 301 auf die eigene Domain.

**Pflicht vor Livegang:** Impressum, AGB, Widerrufsbelehrung und Datenschutz müssen befüllt sein, sonst bleibt der Shop im Wartungsmodus.

## Architektur & Stack

Zwei Apps teilen sich eine Datenbank; der Ingress entscheidet allein anhand des Hostnamens, welcher Shop ausgeliefert wird – so funktionieren Subdomains und eigene Domains ohne Sonderlogik pro Kunde.

```
   Händler / Team                        Endkunde
   Admin-PWA auf app.wawisys.com         Shop auf firma.de oder slug.shops.wawisys.com
          │                                     │
          ▼                                     ▼
 ┌──────────────────────────────────────────────────────────────────────┐
 │ Ingress / Reverse Proxy                                              │
 │ Routing per Hostname · Wildcard-SSL + On-Demand-SSL (Let's Encrypt)  │
 └──────────────────────────────────────────────────────────────────────┘
          │ app.wawisys.com                     │ Subdomains + eigene Domains
          ▼                                     ▼
   Admin-App (Next.js)                   Storefront (Next.js)
   Artikel, Lager, Bestellungen,         Shop-Auflösung per Hostname,
   Kunden, Einstellungen, Domains        Template, Warenkorb, Checkout
          │                                     │
          └──────────────┬──────────────────────┘
       ┌─────────────┬───┴──────────┬─────────────────┐
       ▼             ▼              ▼                 ▼
   Postgres      Storage + CDN   Jobs / Queue      Extern
   RLS per       Produktbilder   DNS-Check, Mails, Stripe, Mollie,
   tenant_id     WebP / AVIF     Rechnungs-PDFs    PayPal, Mail
```

| Baustein | Empfehlung | Warum |
| --- | --- | --- |
| Framework | Next.js 15, TypeScript | SSR für SEO, Admin + Shop in einem Monorepo, Claude Code kennt es sehr gut |
| Datenbank | Postgres + Drizzle ORM | Row-Level-Security für Mandantentrennung |
| Auth | Auth.js oder Supabase Auth | Magic Link, Rollen, Mehr-Tenant-Mitgliedschaft |
| Custom Domains | Caddy On-Demand-TLS (selbst gehostet) oder Vercel Domains API | Automatische Zertifikate für beliebig viele Händler-Domains |
| Zahlung | Stripe Connect Express, Mollie Connect, PayPal Complete Payments | KYC und Auszahlung liegen beim Anbieter; ein gemeinsames Payment-Interface im Code (createPayment, refund, webhook) kapselt alle drei |
| UI | Tailwind + shadcn/ui | Schnell, mobile-first, gut für Claude-generierten Code |

Mandantentrennung: Shared Database, `tenant_id` in jeder Tabelle, RLS-Policies – günstiger und einfacher als eine Datenbank pro Kunde und für den MVP ausreichend.

## Datenmodell (Kern)

Jede fachliche Tabelle trägt `tenant_id`; Postgres Row-Level-Security verhindert, dass ein Händler je Daten eines anderen sieht.

| Tabelle | Wichtigste Felder | Beziehung |
| --- | --- | --- |
| tenants | id, name, slug, plan, tax\_mode | Wurzel |
| users / memberships | user\_id, tenant\_id, role (owner, staff) | n:m User ↔ Tenant |
| shops | tenant\_id, name, theme\_settings (JSON), status | 1 Shop pro Tenant im MVP |
| domains | shop\_id, hostname, verify\_token, dns\_status, ssl\_status | n pro Shop |
| products | tenant\_id, title, slug, description, category\_id, active | 1:n variants |
| variants | product\_id, sku, ean, options (JSON), price\_gross, tax\_rate | 1:n stock\_movements |
| stock\_movements | variant\_id, qty (+/−), reason, order\_id, created\_at | Journal; Bestand = Summe |
| customers | tenant\_id, email, name, addresses (JSON) | 1:n orders |
| orders | tenant\_id, number, customer\_id, status, totals, payment\_provider, payment\_ref | 1:n order\_items |
| order\_items | order\_id, variant\_id, title\_snapshot, qty, price, tax | Snapshot zum Kaufzeitpunkt |
| invoices | order\_id, number, pdf\_url, issued\_at | Nummernkreis pro Tenant |
| shipping\_rates | tenant\_id, zone, price, free\_from | – |
| legal\_pages | tenant\_id, type (imprint, terms, …), content | – |

Bestand wird als Journal geführt (`stock_movements`), nicht als überschreibbares Feld – so bleibt jede Änderung nachvollziehbar, wie bei weclapp. Zahlungsanbieter liegen in einer eigenen Tabelle payment\_accounts (tenant\_id, provider stripe|mollie|paypal, account\_id, verschlüsselte Tokens, aktiv), damit weitere Anbieter ohne Schemaänderung dazukommen.

## Shop-Template (mobile-first)

Ein einziges Template mit Einstellungen statt Theme-Code: Händler ändern Logo, 2 Farben, Schrift (3 Paare), Banner und Texte – kein Liquid/PHP. Ziel: Lighthouse Mobile ≥ 95, LCP < 2 s.

| Seite | Inhalt |
| --- | --- |
| Startseite | Hero-Banner, Kategorien-Kacheln, Bestseller/Neu, USP-Leiste |
| Kategorie | 2-Spalten-Grid mobil, Filter als Bottom-Sheet, Sortierung |
| Produkt | Swipe-Galerie, Varianten-Chips, Sticky Add-to-Cart, Lieferzeit, Bestandsanzeige |
| Warenkorb | Slide-in-Drawer, Gratis-Versand-Fortschritt |
| Checkout | 1 Seite: E-Mail → Adresse → Versand → Zahlarten aller aktiven Anbieter (Stripe Payment Element, Mollie-Methoden, PayPal-Buttons); Gast als Standard |
| Danke / Bestellstatus | Bestellnummer, Status-Link ohne Login |
| Rechtliches | Impressum, AGB, Widerruf, Datenschutz, Versand & Zahlung – im Footer verlinkt |

**Technik:** Server-Rendering pro Hostname, Bilder über CDN mit WebP/AVIF und `srcset`, Schema.org `Product`/`Offer`, automatische sitemap.xml und robots.txt pro Shop, Cookie-Banner nur wenn Tracking aktiviert. Deine Erfahrung aus LeanTheme (Shopify OS 2.0) lässt sich hier direkt als Section-Baukasten übertragen – in Phase 2 dann frei anordnbare Sections.

## Roadmap & Claude-Code-Start

Sechs Bau-Phasen, jede endet mit etwas Testbarem; der erste echte Shop geht nach Phase C live, Wechsel-Kunden ab Phase E.

- [ ] **Phase A – Fundament:** Monorepo, Auth, Tenants, RLS, Admin-Shell (mobile), Firmenprofil, API-Keys mit Scopes
- [ ] **Phase B – Warenwirtschaft:** Artikel + Varianten, Bilder-Upload, CSV-Import, Lagerjournal, Kunden, öffentliche REST-API + Webhooks
- [ ] **Phase C – Shop & Checkout:** Template, Warenkorb, Zahlung über Stripe, Mollie und PayPal, Bestellungen, Rechnungs-PDF, Mails, Rechtstexte, Subdomain live
- [ ] **Phase D – Eigene Domain:** Domain-Verifizierung, On-Demand-SSL, 301 von Subdomain, Status-UI
- [ ] **Phase E – Wechsel & Claude:** Importer Shopify, WooCommerce, Shopware 6, plentyONE, weclapp, Billbee; Delta-Sync, 301-Redirect-Liste; Remote-MCP-Server mit OAuth
- [ ] **Phase F – App-Marktplatz** nach dem Modell von Shopify (Len, 26.10.; [APP-MARKTPLATZ.md](APP-MARKTPLATZ.md)): Partnerkonto, eigene und öffentliche Apps, OAuth mit Scopes, Admin-Erweiterungen, Shop-Blöcke, Prüfung, Abrechnung über wawisys
- [ ] **Phase M – Marketing-Seite `wawisys.com`** (Len baut selbst, Design beauftragt): SEO, robots.txt, sitemap.xml, Matomo, Cookie-Banner mit Einwilligung
- [ ] **Phase 2 danach:** Retouren/Teilerstattung/Gutschrift (C8, vorgezogen), Versandetiketten über Sendcloud und Rabattcodes (P1/P2, vorgezogen am 26.10.), DATEV-Export, E-Rechnung (ZUGFeRD/XRechnung), Section-Editor, Marktplätze

**Startprompt für Claude Code (Phase A):**

```
Du baust wawisys, ein Multi-Tenant-Warenwirtschaftssystem mit Shop.
Stack: Next.js 15 (App Router, TypeScript), Postgres (Supabase oder Neon), Drizzle ORM,
Auth.js (E-Mail Magic Link + Passwort), Tailwind + shadcn/ui, Zod, pnpm Monorepo.

Phase A – lege an:
1. Monorepo: apps/admin (app.wawisys.com), apps/storefront (Shops per Hostname), packages/db, packages/ui.
2. DB-Schema: tenants, users, memberships(role owner|staff), shops, domains.
   Jede fachliche Tabelle hat tenant_id; aktiviere Postgres Row-Level-Security mit
   current_setting('app.tenant_id'). Migrationen mit Drizzle.
3. Signup-Flow: E-Mail, Passwort, Firmenname -> Tenant + Owner-Membership + Shop mit Slug.
4. Admin-Shell mobile-first: Bottom-Navigation (Dashboard, Artikel, Bestellungen, Kunden, Mehr),
   Desktop: Sidebar. Seite "Firmenprofil" (Adresse, USt-ID, Kleinunternehmer, Logo-Upload).
5. Storefront-Middleware: Hostname -> shop auflösen (slug.shops.wawisys.com oder Eintrag in domains),
   unbekannter Host -> 404. Platzhalter-Startseite mit Shopname.
6. Seed-Skript mit 1 Demo-Tenant, 1 Shop, Test-User.
7. Tabelle api_keys (tenant_id, hash, scopes) – Importer und MCP-Server nutzen später dieselbe API.
Liefere README mit .env-Beispiel und lokalem Start. Schreibe Tests für RLS-Isolation zweier Tenants.
Frag nach, bevor du von diesem Stack abweichst.
```

## Offene Entscheidungen

Diese Punkte sollten vor Phase A geklärt sein, weil sie Architektur oder Kosten festlegen.

- [ ] **Hosting:** Vercel (einfach, Custom Domains per API, aber US-Anbieter) oder mittwald (Domain liegt bereits dort, wytboard läuft dort) bzw. Hetzner mit Caddy (DSGVO-freundlich, On-Demand-TLS selbst betrieben)? Prüfen: Wildcard-DNS für \*.shops.wawisys.com und On-Demand-SSL für Händler-Domains müssen auf dem gewählten Hosting laufen.
- [x] **Produktname & Domain:** Entschieden – wawisys auf wawisys.com (bei mittwald registriert): app.wawisys.com, shops.wawisys.com, mcp.wawisys.com.
- [x] **Geschäftsmodell:** Entschieden (26.10., Len) – drei Tarife ohne Umsatzbeteiligung: Start 1,90 €/Monat oder 10 €/Jahr, Shop 12,90 € oder 100 €, Team 29,90 € oder 250 € (netto, monatlich kündbar). Werte in `apps/web/src/lib/pricing.ts`, Begründung ENTSCHEIDUNGEN.md, Punkt 32. Abrechnung nur über PayPal (Punkt 33); Abrechnung und Tarifgrenzen im Produkt folgen in Phase T.
- [ ] **Zielgruppe:** Nur DE/AT/CH-Händler (dann Rechtstexte-Partner wie IT-Recht Kanzlei/Händlerbund anbinden) oder auch NL?
- [ ] **Datenbank-Provider:** Supabase (Auth + Storage inklusive) oder reines Postgres + eigenes Auth?
- [x] **Erster Importer:** Entschieden (25.10.) – Shopify zuerst; WooCommerce und Shopware 6 in E2, plentyONE, weclapp und Billbee danach.
- [x] **App-Modell:** Entschieden (26.10., Len) – offener Marktplatz für Drittentwickler nach Shopify-Vorbild ([APP-MARKTPLATZ.md](APP-MARKTPLATZ.md)); offen bleibt die Höhe der Abgabe (Vorschlag 0 % bis 250.000 €, danach 15 %)
