# wawisys – Sprintplan

Grundlage: Roadmap in Phasen A–F. Jede Phase ist hier in Sprints
geschnitten, die jeweils mit etwas Testbarem enden. Der erste echte Shop geht nach **Phase C**
live, Wechsel-Kunden kommen ab **Phase E**.

Arbeitsweise: Claude Code, vor jedem Sprint Plan zeigen und auf Freigabe durch Len warten. Nach
jeder Aufgabe `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`. Am Sprintende hier
abhaken. Commits: `feat(b1): …`, `fix(b1): …`, `chore(a2): …`

Legende: ☐ offen · ☑ erledigt · ⚠ Risiko oder offene Frage

---

## Phase A – Fundament

### Sprint A1 – Monorepo, Tenants, Auth ☑ (24.10.)

- ☑ pnpm/Turborepo: `apps/admin`, `apps/storefront`, `packages/db`, `packages/ui`
- ☑ Postgres 18 + Mailpit per Docker, Rollen owner/app ([DATENBANK.md](DATENBANK.md))
- ☑ Schema tenants, memberships, company_profiles, shops, domains, api_keys; RLS über `app.tenant_id`
- ☑ Registrierung mit Mailbestätigung → Tenant + Owner + Shop; Login per Passwort und Magic Link
- ☑ Admin-Shell mobile-first, Firmenprofil mit Logo, API-Schlüssel mit Scopes
- ☑ Storefront: Hostname → Shop, unbekannte Hosts 404; Seed; Tests für RLS-Isolation
  **Done:** Registrieren, bestätigen, Firmenprofil pflegen, Shop unter der Subdomain sehen.

### Sprint A2 – Hosting auf mittwald ☑ (25.10.)

- ☑ Dockerfiles (admin, storefront, db mit Rollen), `/health`, Migration beim Start mit Warten auf die DB
- ☑ GitHub Actions: Format, Lint, Typecheck, Tests, DB-Tests, Build, Images nach GHCR
- ☑ `deploy/compose.mittwald.yml`, Anleitung [DEPLOYMENT.md](DEPLOYMENT.md); Stack lokal geprüft
- ☑ Erster CI-Lauf grün, Images öffentlich in GHCR (25.10.)
- ☑ mStudio (Len): Stack „wawi“, Postfächer `no-reply@` und `hello@wawisys.com` (25.10.)
- ☑ Ausgerollt, `app.wawisys.com` → admin mit Let's-Encrypt-Zertifikat (25.10.)
- ☑ `SMTP_PASSWORD` gesetzt, echte Registrierung mit Bestätigungsmail funktioniert (25.10.)
- ☑ Shops direkt unter `<slug>.wawisys.com`, `demo.wawisys.com` als Demo-Shop (Len, 25.10.; `*.shops.wawisys.com` ließ sich im mStudio nicht anlegen)
- ☑ Wildcard `*.wawisys.com` vom mStudio abgelehnt → Ingress pro Shop über die mittwald-API (vorgezogen aus D1, 25.10.)
- ☑ `MITTWALD_API_TOKEN` mit Schreibrecht; eine Test-Subdomain von selbst angelegt, Zertifikat aktiv (25.10.)
- ☑ Demo-Shop `demo` („nordfaden“) live unter demo.wawisys.com (25.10.)
  **Done:** `https://app.wawisys.com/health` antwortet, Registrierung mit echter Mail funktioniert. ☑ 25.10.

## Phase B – Warenwirtschaft

### Sprint B1 – Artikel und Varianten ☑ (25.10.)

- ☑ Schema `categories`, `products` (Optionsgruppen als JSON), `variants` (sku, ean, option_values, price_gross in Cent, tax_rate 19/7/0), RLS; zusammengesetzte Fremdschlüssel halten Varianten und Kategorien beim Tenant des Artikels
- ☑ Artikelliste (Suche in Titel/SKU/EAN, Filter aktiv/inaktiv, Kategorie), mobil als Karten, ab md als Tabelle
- ☑ Artikel anlegen/bearbeiten: Titel, Beschreibung, Kategorie, Varianten-Editor (bis 3 Optionen → alle Kombinationen, bestehende Varianten behalten ihre ID), SKU-Vorschläge, Preis für alle
- ☑ Eindeutige SKU pro Tenant (verständliche Meldung), EAN-Prüfziffer (GTIN-8/12/13/14), Preise als Ganzzahl in Cent
- ☑ Kleinunternehmer: Steuersatz-Feld ausgeblendet, intern 0 %
- ☑ Kategorien anlegen, umbenennen, löschen (Artikel bleiben ohne Kategorie); Löschen mit Rückfrage
  **Done:** T-Shirt mit 3 Größen × 2 Farben anlegen, Preise ändern, deaktivieren; Tenant B sieht nichts. ☑ im Browser und in `catalog.db.test.ts` geprüft.

### Sprint B2 – Bilder und Speicher ☑ (25.10.)

- ☑ `packages/media`: Speichern im Volume `storage` (Admin und Storefront teilen es), relative Pfade, die später als Object-Storage-Schlüssel passen; Lesen ohne sharp (`@wawisys/media/read`)
- ☑ Produktbilder: Upload mehrerer Bilder mit Fortschritt (eine Anfrage je Bild), Reihenfolge per Ziehen oder Pfeilen, Bild je Variante, Alt-Text, Löschen (Dateien werden mit entfernt); Titelbild als Vorschau in der Artikelliste
- ☑ Umwandlung in AVIF und WebP in den Breiten 320–1920 (nie hochskaliert), EXIF-Drehung angewendet, alle Metadaten inkl. GPS entfernt; Format wird mit sharp geprüft, nicht am Dateinamen
- ☑ Logo aus dem Firmenprofil über dieselbe Schnittstelle (PNG, höchstens 1200 px)
- ☑ ⚠ sharp auf Alpine: läuft (musl-Binärdatei im Standalone-Build über Turbopack-Symlink geprüft, 1280 px AVIF in ~0,5 s)
  **Done:** 5 Bilder hochladen, sortieren, einer Variante zuordnen; Storefront kann `srcset` bauen (`@wawisys/media/srcset`) und liefert `/media/…` unter der Shop-Domain aus. ☑ im Browser geprüft.

### Sprint B3 – Lagerjournal ☑ (25.10.)

- ☑ `stock_movements` (Variante, Menge ±, Grund: Wareneingang/Korrektur/Schwund, Verkauf/Storno vorbereitet, Notiz, Bestellung, Benutzer), Vorzeichen passt per CHECK zum Grund
- ☑ Bestand = Summe des Journals, fortgeschrieben per Trigger in `stock_levels` (Entscheidung: Materialisierung statt View – schnell lesbar, Zeilensperre für Verkäufe). Die App darf das Journal nur anhängen und den Bestand nicht schreiben (Rechte entzogen)
- ☑ Buchen als Blatt von unten (Desktop: Dialog): Grund, Menge mit −/+, „Bestand danach“; Journal je Variante mit Benutzer und Notiz
- ☑ Mindestbestand je Variante, Lagerübersicht mit Suche und „Nur niedriger Bestand“, Kachel auf dem Dashboard, Bestand im Artikel
- ☑ Nebenläufigkeit: 5 parallele Verkäufe auf 3 Stück → genau 3 gehen durch, Bestand 0 (`stock.db.test.ts`)
  **Done:** Eingang 10, Korrektur −2, Bestand 8, Warnung unter Mindestbestand. ☑ im Browser und in der DB geprüft.

### Sprint B4 – CSV-Import ☑ (25.10.)

- ☑ Upload CSV/XLSX (CSV: Trennzeichen automatisch, UTF-8 und Windows-1252, BOM; XLSX: erstes Blatt), Spalten-Zuordnung mit Vorschlägen (deutsche Tabellen, Shopify, WooCommerce), Vorschau der ersten Zeilen
- ☑ Probelauf ohne Schreiben: neue/aktualisierte Artikel, Varianten, Fehlerliste mit Zeilennummern
- ☑ Import von Artikeln, Varianten (bis 3 Optionen, Teilmenge der Kombinationen), Kategorien, Preisen, EAN, Bestand (als Korrektur ins Journal) und Mindestbestand als Hintergrund-Job mit Fortschritt; jede Artikelgruppe in eigener Transaktion
- ☑ Erneuter Import aktualisiert per SKU statt zu duplizieren; Bestand als Zielwert – Import ist wiederholbar
- ☑ ⚠ Job-Ausführung: eigene Postgres-Warteschlange (`jobs`, `claim_job()` mit SKIP LOCKED), Worker im Admin-Prozess (ENTSCHEIDUNGEN.md, Punkt 9)
  **Done:** 1.000 Zeilen importieren, Fehler korrigieren, erneut importieren ohne Duplikate. ☑ 1.000 Zeilen in 11 s, zweiter Lauf 8 s, nur Aktualisierungen.

### Sprint B5 – Kunden ☑ (25.10.)

- ☑ Schema `customers` mit RLS: fortlaufende Kundennummer je Tenant ab 10001 (Sperre gegen Doppelvergabe), E-Mail eindeutig und klein, Name/Firma/Telefon, Rechnungs- und abweichende Lieferadresse, interne Notiz
- ☑ Kundenliste mit Suche (Name, Firma, E-Mail, Kundennummer), mobil Karten, Desktop Tabelle; Anlegen, Bearbeiten, Löschen mit Rückfrage (DSGVO); PLZ je Land geprüft
- ☑ CSV-Export für Excel (Semikolon, UTF-8 mit BOM, Schutz vor CSV-Injection), nur für Owner
- ☑ Gastkunden entstehen mit dem Checkout (C3); ☑ Kundenkonto mit Login → Sprint C11
  **Done:** Kunde anlegen, bearbeiten, exportieren. ☑ im Browser geprüft.

### Sprint B6 – REST-API und Webhooks ☑ (25.10.)

- ☑ `/api/v1` mit API-Schlüsseln (Scopes, neu `customers:write`), Limit 120/Minute je Schlüssel (429 mit Retry-After), `last_used_at` höchstens minütlich
- ☑ Artikel: auflisten, lesen, anlegen/aktualisieren per SKU (gleiche Logik wie der Import), löschen; Bestand lesen und buchen; Kunden lesen, anlegen, ändern (PATCH); OpenAPI 3.1 unter `/api/v1/openapi.json`
- ☑ Webhooks: Ziele mit Ereignissen `product.updated`, `product.deleted`, `stock.changed`, `customer.updated`, Testmeldung; Outbox in derselben Transaktion, HMAC-Signatur, Wiederholungen 1 Min. … 12 Std., SSRF-Schutz, Geheimnis verschlüsselt (ENTSCHEIDUNGEN.md, Punkte 11 und 12); `order.created` seit C3
- ☑ Tests: Schlüssel von Tenant A erreicht nie Daten von B (curl: 404/leere Liste), Outbox-Tests in der DB
  **Done:** Mit `curl` und API-Schlüssel Artikel anlegen und Bestand buchen; Webhook kommt signiert an. ☑ 17 API-Prüfungen, 9 Meldungen mit gültiger Signatur, Limit und Wiederholung geprüft.

## Phase C – Shop und Checkout (erster echter Shop)

### Sprint C1 – Shop-Template ☑ (25.10.)

- ☑ Startseite (Banner, Vorteile-Leiste, Kategorie-Kacheln, „Neu eingetroffen“), Kategorie und „Alle Artikel“ (2-Spalten-Grid mobil, Filter als Bottom-Sheet: Optionswerte, Höchstpreis, nur verfügbar; Sortierung), Produktseite (Wisch-Galerie, Varianten-Chips mit nicht angebotenen und ausverkauften Werten, „Nur noch N“, Bild je Variante, Kaufleiste unten fixiert – Warenkorb folgt in C2)
- ☑ Theme-Einstellungen unter Mehr → Shop gestalten: 2 Farben mit Kontrastprüfung, 3 Schriftpaare, Banner (Bild, Titel, Text, Knopf), 3 Vorteile; Logo und Firmenangaben aus dem Firmenprofil
- ☑ Schema.org Product/AggregateOffer, sitemap.xml und robots.txt je Shop, Canonical, Preise mit PAngV-Hinweis bzw. § 19 UStG
- ☑ Vorschau-Modus vor dem Livegang (ENTSCHEIDUNGEN.md, Punkt 13)
- ☑ API: Bilder hochladen (`POST /products/{id}/images`), Skript `scripts/demo-katalog.mjs` füllt einen Shop mit 20 Demo-Artikeln
- ☐ ⚠ Lighthouse Mobile ≥ 95 / LCP < 2 s **nicht ganz erreicht** – Messung 25.10. (Produktions-Build, lokal, simuliertes 4G, 2 Läufe):

  | Seite     | Performance | Barrierefreiheit | Best Practices | SEO* | LCP       | CLS   | TBT        |
  | --------- | ----------- | ---------------- | -------------- | ---- | --------- | ----- | ---------- |
  | Start     | 93          | 100              | 100            | 66   | 3,0 s     | 0,001 | 110–130 ms |
  | Produkt   | 93          | 100              | 100            | 69   | 2,9 s     | 0,001 | 140–160 ms |
  | Kategorie | 91–93       | 100              | 100            | 69   | 3,0–3,1 s | 0     | 150–200 ms |

  Live auf demo.wawisys.com (mittwald, gleiche Einstellungen, 25.10.): Start 92 / LCP 2,4 s, Produkt 93 / 2,2 s,
  Kategorie **98** / 2,1 s; Barrierefreiheit und Best Practices je 100; Server-Antwort 50 ms.

  *SEO niedrig nur wegen der gewollten Sperre im Vorschau-Modus (noindex). Ungedrosselt ist das LCP-Bild nach ~0,3 s gezeichnet; in der Simulation teilt es sich die Leitung mit ~140 KB JavaScript (Next.js-Grundlast). Schon umgesetzt: kein Vorabladen ungenutzter Schriften (+7 Punkte), CSS im HTML, Favicon, ARIA. Nächste Hebel zum Livegang (C6): Caching der Shop-Seiten, weniger Client-JavaScript, Messung mit echten Besucherdaten.
  **Done:** Demo-Shop mit 20 Artikeln am Handy durchklicken, Lighthouse-Messung festgehalten. ☑

### Sprint C2 – Warenkorb und Versand ☑ (25.10.)

- ☑ Warenkorb als Blatt von rechts: Positionen mit Bild der Variante, Mengen-Stepper (begrenzt auf den Bestand), Entfernen, Hinweise bei ausverkauften oder nicht mehr erhältlichen Artikeln, Gratis-Versand-Fortschritt, Lieferland, Zwischensumme, Versand, Gesamt; Zähler im Kopf; „In den Warenkorb“ auf der Produktseite
- ☑ Korb auf dem Server mit RLS, Cookie nur mit Korb-ID (ENTSCHEIDUNGEN.md, Punkt 15)
- ☑ Versandzonen (Länder, Pauschale, Gratis-ab-Schwelle) unter Mehr → Versand; jedes Land nur in einer Zone; Startzone „Deutschland 4,90 €, ab 50 € frei“ für neue und bestehende Tenants
- ☑ Job zum Aufräumen alter Körbe (gebaut in C6)
  **Done:** Warenkorb mit Versandkosten je Land. ☑ im Browser: DE 4,90 € → ab 50 € kostenlos, AT (Zone EU) 9,90 €, Mengengrenze am Bestand.

### Sprint C3 – Checkout und Zahlung ☑ (25.10.)

- ☑ Ein-Seiten-Checkout, Gast als Standard: Kontakt, Lieferadresse (Land stellt die Versandkosten um), abweichende Rechnungsadresse, Zahlart, Anmerkung, Übersicht direkt über „Zahlungspflichtig bestellen“ (§ 312j BGB)
- ☑ Bestellung + Lagerbuchung atomar, Bestellnummern pro Tenant ab 1001, Kunde wird angelegt oder verknüpft (ENTSCHEIDUNGEN.md, Punkt 16)
- ☑ Statusseite per geheimem Link, Bestätigung an den Kunden (mit Bankverbindung) und Hinweis an den Händler als Mail-Jobs, Webhook `order.created`
- ☑ Testbestellungen in Shops im Entwurf; einfache Liste und Detailansicht unter Bestellungen
- ☑ Zahlart Vorkasse (Überweisung), sobald im Firmenprofil eine IBAN steht
- ☑ Mollie mit Schlüssel je Händler (Mehr → Zahlung): Weiterleitung zu Mollie, Status per Webhook und bei Rückkehr, Mails erst bei „bezahlt“, Abbruch storniert und füllt den Korb wieder (ENTSCHEIDUNGEN.md, Punkt 17) – lokal gegen einen Mollie-Nachbau und live mit Lens Testschlüssel geprüft
- ☐ Mollie Connect (OAuth), Stripe und PayPal – später, vorerst nur Mollie (Len, 25.10.) → ☑ Stripe und PayPal mit eigenen Zugangsdaten des Händlers (Len, 12.12.; siehe W4)
- ☐ ⚠ Mollie-Konto für echtes Geld freischalten (Len, vor dem Livegang); Stripe und PayPal vorerst nicht
  **Done:** Testkauf mit Mollie im Testmodus, Bestand sinkt (Stripe und PayPal später). ☑ live auf demo.wawisys.com: Bestellung 1001 bezahlt, Bestand −2, Bestätigung und Händler-Mail verschickt.

### Sprint C4 – Bestellungen im Admin ☑ (25.10.)

- ☑ Liste mit Statusfilter (neu, zu versenden, versendet, storniert), Detail mit Ablauf, Versanddienst und Sendungsnummer (Link zur Sendungsverfolgung), Vorkasse von Hand als bezahlt markieren
- ☑ Storno mit Rückbuchung und Erstattung über Mollie; Mails an den Kunden bei Versand und Storno; Webhook `order.shipped` (ENTSCHEIDUNGEN.md, Punkt 18)
- ☑ Dashboard: Umsatz heute/30 Tage, offene und zu versendende Bestellungen, niedriger Bestand
- ☑ Retouren und Teilerstattungen → Sprint C8
  **Done:** Bestellung versenden und eine stornieren, Bestand und Umsatz stimmen. ☑ im Browser gegen Mollie-Nachbau: Vorkasse bezahlt → versendet mit DHL-Nummer (Mail, Statusseite mit Sendungsverfolgung), Mollie-Bestellung storniert mit Erstattung, Dashboard 5 × 54,80 € = 274,00 €.

### Sprint C5 – Rechnungen und Mails ☑ (25.10., rechtliche Prüfung offen)

- ☑ Fortlaufende Rechnungsnummern pro Tenant (Testreihe getrennt), PDF mit Pflichtangaben nach § 14 Abs. 4 UStG, Nettobeträge und USt je Satz bzw. Kleinunternehmer-Hinweis; unveränderbar abgelegt (ENTSCHEIDUNGEN.md, Punkt 19)
- ☑ Mails: Bestellbestätigung, Händler-Hinweis, Versand mit Rechnung als Anhang, Storno
- ☑ Rechnung im Admin und für Kunden über die Statusseite; Warnung bei unvollständigem Firmenprofil, Rechnung nachholen
- ☑ E-Rechnung für B2B ab 2027 im Datenmodell mitgedacht (`InvoiceData` nach EN 16931) – Ausgabe als XRechnung/ZUGFeRD folgt
- ☑ Stornorechnung/Gutschrift (mit Retouren) → Sprint C8
- ☐ ⚠ Rechnung von Steuerberater/Anwalt prüfen lassen (Len)
  **Done:** Rechnung als PDF, rechtlich vollständig geprüft. ☑ PDF im Browser erzeugt (Versand ohne Pflichtangaben → Warnung, Rechnung nachgeholt; Versand mit Profil → Mail mit Anhang); rechtliche Prüfung steht aus.

### Sprint C6 – Rechtstexte und Livegang ☑ (25.10.)

- ☑ Pflichtseiten Impressum, AGB, Widerruf, Datenschutz, Versand und Zahlung, im Fuß jeder Seite; ohne sie lässt sich der Shop nicht eröffnen (Prüfliste unter Mehr → Shop eröffnen)
- ☑ Widerrufsfunktion „Vertrag widerrufen“ nach § 356a BGB (Pflicht seit 19.06.2026) mit Eingangsbestätigung; Muster-Widerrufsbelehrung mit Firmendaten; AGB und Widerruf in der Bestellbestätigung; Lieferzeit je Versandzone (ENTSCHEIDUNGEN.md, Punkt 20)
- ☑ Status `live` schalten und zurück; kein Cookie-Banner, solange es kein Tracking gibt
- ☑ Job zum Aufräumen alter Körbe (30 Tage, stündlich)
- ☑ Backup: Projekt-Backup von mittwald für alle Volumes plus täglicher `pg_dump`; Wiederherstellung lokal getestet (ENTSCHEIDUNGEN.md, Punkt 21)
- ☑ Überwachung: mittwald-Cronjob alle 5 Minuten auf einem anderen Server, Mail an Len (docs/DEPLOYMENT.md)
- ☐ Lighthouse-Hebel aus C1 (Caching der Shop-Seiten, weniger Client-JavaScript) → Sprint C9
  **Done:** Erster echter Shop live unter `<slug>.wawisys.com`. ☐ technisch bereit, lokal einmal eröffnet und wieder geschlossen; wartet auf Firmenprofil, Rechtstexte und Zahlart für echtes Geld (Len)

### Sprint C7 – Team und Rollen (eingeplant 25.10., Len: „passt so, nimm auf“; gebaut 26.10.)

Vor dem ersten echten Shop: Heute kann sich nur die Person anmelden, die die Firma registriert
hat. Das Datenmodell kennt Inhaber/Mitarbeiter schon, es fehlt das Einladen und feinere Rollen.

- ☑ Einladen per E-Mail (Link 7 Tage, nur für diese Adresse); ohne Konto beim Annehmen Name und Passwort, mit Konto anmelden und beitreten (Mehr → Team)
- ☑ Rollen nach Aufgaben:
  - **Inhaber** – alles, auch Zahlung, Domains, Rechtstexte, Team
  - **Verwaltung** – alles außer Team, Zahlungszugang und Shop eröffnen/schließen
  - **Lager** – Artikel ansehen, Bestand buchen, Wareneingang
  - **Versand** – Bestellungen ansehen, als versendet markieren
  - **Buchhaltung** – Bestellungen, Rechnungen, Umsätze lesen, Zahlung bestätigen
  - **Kundenservice** – Kunden und Bestellungen ansehen, Widerrufe bearbeiten
- ☑ Rechte an einer Stelle (`packages/db/src/roles.ts`): Rollen nutzen dieselben Berechtigungen wie API-Schlüssel und Claude-Zugang – Claude darf für eine Person nie mehr als sie selbst (heute: Mitarbeiter = alle Berechtigungen außer Umzug, ENTSCHEIDUNGEN.md, Punkt 26)
- ☑ Rolle ändern, Personen entfernen; der letzte Inhaber kann nicht entfernt werden; Entfernen sperrt sofort, auch über Claude
- ☑ Nachvollziehbar (Verlauf auf der Team-Seite, nicht änderbar): wer wen wann eingeladen, geändert oder entfernt hat
- ☑ Navigation und Seiten blenden aus, was die Rolle nicht darf; Server-Aktionen prüfen es (Regel 3)
  **Done:** Eine Person als „Versand“ einladen, sie meldet sich an, sieht nur Bestellungen und kann versenden, aber nicht stornieren; entfernen sperrt sofort. ☑ lokal im Browser durchgespielt (Einladungsmail, Konto per Link, nur Dashboard/Bestellungen/Mehr, Versenden ja, Stornieren nein, nach dem Entfernen sofort draußen)

### Sprint C8 – Rücksendung, Teilerstattung, Gutschrift ☑ (Len, 26.10.: „1–3 umsetzen“; gebaut 23.12.)

- ☑ Rücksendung je Position und Menge erfassen (Grund: Widerruf, Defekt, falscher Artikel, Sonstiges; Notiz), je Position „Zurück ins Lager“ (Lagerbuchung „Rücksendung“) oder nicht verkaufbar; mehrere Rücksendungen je Bestellung bis alles zurück ist (`order_returns`, `order_return_items`, Migration 0105)
- ☑ Erstattung je Rücksendung: Positionen anteilig nach Rabatt (die letzte bekommt den Rest), Versandkosten wahlweise; Mollie, PayPal und Stripe über die Refund-API mit Idempotenz-Schlüssel, Vorkasse/bezahlte Rechnung als Hinweis „selbst überweisen“, unbezahlter Kauf auf Rechnung mindert die offene Rechnung (`orders.credited`, offene Posten und Mahnwesen rechnen mit dem Rest). Freier Betrag – später
- ☑ Gutschrift (Rechnungskorrektur) als eigene Belegart in `invoices` mit Nummernfolge GS-00001 (Test: TEST-GS-…), unveränderlich, Bezug auf die Rechnung; PDF/A-3 mit XRechnung/ZUGFeRD (TypeCode 381, BT-25/26; KoSIT und veraPDF geprüft), Mail „Erstattung zu Bestellung …“ mit Anhang, DATEV-Export im Haben
- ☑ Storno nach Versand = Rücksendung aller Positionen; der Widerruf-Hinweis in der Bestellung verweist auf „Rücksendungen“ (Übernahme der Widerrufsangaben in die Rücksendung – später)
- ☑ Rechte: Rücksendung erfassen `orders:ship`, erstatten `orders:cancel` (Inhaber, Verwaltung). REST-API und Webhook `order.refunded` – später
- ☑ Tests: Regeln, DB (Bestand, Beträge, Rechte, RLS, Gutschrift-Nummern), DATEV, Gutschrift-PDF, Browsertest `e2e/ruecksendung.spec.ts`
  **Done:** Bestellung mit 2 Positionen versendet, 1 Position zurück → Bestand +1, Mollie erstattet den Teilbetrag, Gutschrift-PDF beim Kunden. ☑ im Browsertest mit Vorkasse (Bestand +1, Hinweis zum Überweisen, Gutschrift-PDF und Mail); die Teilerstattung über Mollie, PayPal und Stripe ist nicht automatisch getestet, Abnahme mit Mollie-Testkonto offen (Len)

### Sprint C9 – SEO und Tempo der Shops (Len, 26.10.)

- ☑ Sitemap, robots.txt und alle Seiten der Subdomain auf die Hauptdomain umleiten (Rest aus D1; Webhooks bleiben auf jeder Adresse)
- ☑ Lighthouse-Hebel aus C1: Bilder mit Prioritäten (LCP-Bild mit Preload und `fetchpriority`, erste Kacheln ohne Lazy-Load), weniger Client-JavaScript (`cx` statt tailwind-merge). Shop-Seiten zwischenspeichern entfällt: Der Server antwortet in 50 ms, gebremst hat nur das JavaScript (ENTSCHEIDUNGEN.md, Punkt 29)
- ☑ Strukturierte Daten (Product, Offer, BreadcrumbList, Organization, WebSite), Canonical auf allen Listen- und Detailseiten, hreflang vorbereitet (`de-DE`, `x-default`)
  **Done:** Lighthouse Mobile ≥ 95, LCP < 2 s auf der Demo; Rich-Results-Test ohne Fehler. ☐ lokal mit echter Drosselung: Start 98 / LCP 2,0 s (mit Bannerbild), Produkt 99 / 0,7 s; live und Rich-Results-Test nach dem Ausrollen

### Sprint C10 – Mollie Connect ☑ (Len, 28.10.)

- ☑ „Mit Mollie verbinden“ unter Einstellungen → Zahlung (OAuth, state-Cookie gegen CSRF, nur `payments:write` in derselben Firma), Profil, Name und Freischaltung von Mollie abgefragt; Schlüssel bleibt als Weg für Entwickler
- ☑ Tokens verschlüsselt, Zugriffs-Token automatisch erneuert (Admin und Storefront über `mollieAccess`); Zahlungen mit `profileId` und `testmode`, Abfrage und Erstattung im richtigen Modus
- ☑ Shop: Testzahlungen sofort, echte erst nach Freischaltung durch Mollie (`mollieUsable`, auch in „Shop eröffnen“); Trennen widerruft das Token
- ☑ Keine Gebühr an Zahlungen (ENTSCHEIDUNGEN.md, Punkt 44)
  **Done:** ☑ lokal gegen einen strengen Mollie-Nachbau: verbinden → Testbestellung im Demo-Shop mit Mollie bezahlt → Storno mit Erstattung im Testmodus → trennen mit Widerruf (17/17); gefälschte Rücksprünge abgewiesen. ☐ (Len) mit dem echten Mollie-Konto verbinden.

### Sprint C11 – Kundenkonto im Shop ☑ (Len, 23.12.: „mit Passwort“, 30 Tage angemeldet)

- ☑ „Mein Konto“ (`/konto`, Symbol in der Kopfzeile): Anmelden mit E-Mail und Passwort; Link per Mail zum Anlegen, bei vergessenem Passwort oder statt Passwort. Der Link aus der Mail wird erst mit einem Knopf eingelöst (Mail-Scanner verbrauchen ihn nicht)
- ☑ Passwort 10–128 Zeichen, Argon2id wie im Admin (`passwords.ts`), am Kunden (`customers.password_hash`, Migration 0106); nach dem ersten Link zwingend festlegen. Ändern nur mit dem alten Passwort, außer bis 30 Minuten nach einem Link; danach enden alle anderen Sitzungen
- ☑ Sitzung wie im Abo-Portal (S4), jetzt 30 Tage für beide; Art der Anmeldung (`link`/`password`) an der Sitzung. Bremse: 10 Fehlversuche je Adresse und 30 je IP in 15 Minuten; unbekannte Adresse und falsches Passwort sind gleich schnell und gleich formuliert
- ☑ Im Konto: alle Bestellungen der Adresse in diesem Shop, auch frühere Gastbestellungen (Status, Betrag, Link zur Bestellseite mit Rechnung, Gutschrift, Sendung, Widerruf), Link zu den Abos, Name/Telefon/Rechnungs- und Lieferadresse, Passwort ändern, Abmelden, Konto schließen (Passwort weg, überall abgemeldet; Bestellungen bleiben wegen der Aufbewahrung)
- ☑ Kasse: „Schon ein Konto? Anmelden“, angemeldet sind E-Mail, Telefon und Adressen vorausgefüllt (das Lieferland bleibt das des Korbs). Admin: Abzeichen „Kundenkonto seit …“; der Hash verlässt die Datenbankschicht nie (Liste, Detail, REST-API, Export)
- ☑ Tests: DB (Ablauf Link → Passwort → Anmeldung, 30 Tage, Ändern, Vergessen, Schließen, fremde Adresse und anderer Shop), Browsertest `e2e/kundenkonto.spec.ts`
- Später: ~~B2B-Preise~~ (Sprint C12), ~~Merkliste, „Erneut bestellen“~~ (Sprint C13)
  **Done:** Gastbestellung, dann Konto per Link angelegt und Passwort gesetzt → Bestellung steht im Konto, Adresse gespeichert, mit Passwort angemeldet, Kasse vorausgefüllt. ☑ im Browsertest

### Sprint C12 – B2B-Preise ☑ (Len, 23.12.: Gruppen mit Rabatt und festen Preisen, netto)

- ☑ Kundengruppen (`customer_groups`, Migration 0107, RLS) unter Kunden → Gruppen: Name, Rabatt 0–90 % auf alle Einmalkäufe, „Preise netto zeigen (zzgl. MwSt.)“; feste Preise je Variante per Artikelnummer (`customer_group_prices`), bei Nettogruppen netto eingegeben und brutto gespeichert
- ☑ Am Kunden „B2B-Preise“: Gruppe wählen (`customers.customer_group_id`, Fremdschlüssel nur innerhalb der Firma). Gruppe löschen → Kunden zahlen wieder normale Preise, Bestellungen bleiben
- ☑ Preise gelten nur angemeldet (Kundenkonto C11) und nur, wenn die Adresse in der Kasse die angemeldete ist; Preis = kleinster aus Listenpreis, Mitgliederpreis (S8) und Gruppenpreis – nie teurer als der Listenpreis. Abos behalten ihre eigenen Preise
- ☑ Shop: Kacheln, Produktseite („Dein Preis für „…““, Listenpreis durchgestrichen), Warenkorb und Kasse zeigen bei Nettogruppen netto mit „zzgl. MwSt.“, Warenwert netto und MwSt.; Gesamtbetrag, Rechnung und DATEV weiter brutto je Steuersatz. Kleinunternehmer (§ 19) zeigen nie netto
- ☑ Tests: Regeln (`group-price-rules.test.ts`), DB (Rabatt, fester Preis, nur angemeldet, nie über Liste, Spannen netto, Löschen, fremde Firma), Browsertest `e2e/b2b-preise.spec.ts`
- Später: ~~Staffelpreise~~ (Sprint C14), ~~Gruppenpreise in der REST-API, Preisliste per Import~~ (Sprint C17), ~~Zuordnung der Kunden zu Gruppen per Datei~~ (Sprint C18)
  **Done:** Gruppe „Händler“ mit 10 % und Nettoanzeige angelegt, fester Nettopreis für den Testartikel, Kunde zugeordnet → ohne Anmeldung Listenpreis, angemeldet 10,00 € netto auf der Produktseite, Kasse netto mit Gesamt 11,90 € brutto. ☑ im Browsertest

### Sprint C13 – Merkliste und „Erneut bestellen“ ☑ (Len, 25.12.: für alle, mit Konto geräteübergreifend; im Admin die Anzahl je Artikel)

- ☑ Merkliste (`wishlists`, `wishlist_items`, Migration 0116, RLS): Herz auf Kacheln und Produktseite, Herz mit Anzahl in der Kopfzeile, Seite `/merkliste` (nicht in Suchmaschinen). Gäste: Listen-ID im httpOnly-Cookie (`wws_merk_…`, 180 Tage, technisch notwendig); angemeldet: Liste am Kunden, auf jedem Gerät. Beim Anmelden wandern die Gast-Artikel ins Konto (ohne Dubletten). Höchstens 200 Artikel; inaktive Artikel lassen sich nicht merken und fallen aus der Anzeige
- ☑ Aufräumen: Gast-Listen ohne Änderung seit 180 Tagen löscht der Worker (`delete_stale_wishlists`, SECURITY DEFINER wie `delete_stale_carts`); „Konto schließen“ löscht die Liste des Kontos
- ☑ „Erneut bestellen“ im Konto (je Bestellung) und auf der Bestellseite: legt die Positionen zu heutigen Preisen (auch Gruppen- und Mitgliederpreise) in den Korb und öffnet ihn; nennt, was ausverkauft, nicht mehr erhältlich, nur für Mitglieder oder nur im Abo ist, und wo weniger Stück auf Lager sind. Abo-Positionen und Geschenke bleiben draußen
- ☑ Admin: Spalte „Gemerkt“ in der Artikelliste, Sortierung „Am häufigsten gemerkt“, Hinweis am Artikel – nur Anzahlen, keine Namen. REST-API und Claude geben die Zahl nicht heraus
- ☑ Tests: DB (`wishlist.db.test.ts`: Gast, Konto, Übernahme, Höchstzahl, Mandantentrennung, Aufräumen, Konto schließen, erneut bestellen mit Preisänderung, Bestand und Sortiment, fremder Shop), Browsertest `e2e/merkliste.spec.ts`
- Später: ~~Mail „Wieder da“~~ (Sprint C15, am ausverkauften Artikel), Merkliste teilen
  **Done:** Als Gast zwei Artikel gemerkt, angemeldet → beide in der Merkliste des Kontos, Herz zeigt 2; frühere Bestellung „Erneut bestellen“ → Warenkorb öffnet sich mit den Artikeln; im Admin steht „Gemerkt 1“. ☑ im Browsertest

### Sprint C14 – Staffelpreise ☑ (Len, 26.12.: Prozent je Artikel, alle Varianten zusammen, für alle und je Gruppe, bester Preis gewinnt)

- ☑ Stufen je Artikel (`product_price_tiers`, Migration 0117, RLS): „ab n Stück x %“ auf den Listenpreis (2–9999 Stück, 1–90 %, höchstens 10 Stufen je Artikel und Gruppe), für alle Kunden (auch Gäste) oder für eine Kundengruppe (C12). Hat die Gruppe eigene Stufen, gelten für sie nur diese. Gruppe löschen löscht ihre Stufen
- ☑ Menge = alle Varianten des Artikels im Korb zusammen, nur Einmalkäufe; Abos behalten ihre Preise. Es gilt der niedrigste Preis aus Liste, Mitgliederrabatt (S8), Gruppe (C12) und Staffel – nichts addiert sich; Rabattcodes kommen wie bisher danach
- ☑ Shop: Tabelle „Staffelpreise“ auf der Produktseite (Stückpreis je Stufe, bei Nettogruppen netto), im Warenkorb „Staffelpreis: x % günstiger“ und „Noch n Stück, dann x % günstiger“ (nur wenn die Stufe den Preis wirklich senkt), in der Kasse der Hinweis an der Position. Bestellung, Rechnung und „Erneut bestellen“ rechnen über den Warenkorb mit
- ☑ Admin: Abschnitt „Staffelpreise“ auf der Artikelseite (Gilt für, ab Stück, Rabatt, Beispielpreis, Entfernen), Recht `products:write`; Hinweis auf der Gruppenseite; Hilfe
- ☑ Tests: Regeln (`group-price-rules.test.ts`), DB (`price-tiers.db.test.ts`: Varianten zusammen, Gast, Bestellung, Gruppe ersetzt „alle“, bester Preis mit festem Gruppenpreis, Grenzen, Mandantentrennung), Browsertest `e2e/staffelpreise.spec.ts`
- ~~Später: feste Staffelpreise in Euro je Variante, Staffeln in REST-API und Import, Hinweis „Staffelpreise“ auf den Kacheln~~ (Sprint C16)
  **Done:** Am Testartikel „ab 3 Stück 10 %“ angelegt → Produktseite zeigt 9,00 € je Stück, Warenkorb mit 1 Stück „Noch 2 Stück …“, mit 3 Stück „Staffelpreis: 10 % günstiger“ und 27,00 €, Kasse ebenso. ☑ im Browsertest

### Sprint C15 – Mail „Wieder da“ ☑ (Len, 01.01.: „ja mach 1. und 3.“)

- ☑ Formular an jeder ausverkauften Variante (`restock_alerts`, Migration 0152, RLS), auch für Gäste; nicht bei Abo-Boxen und Artikeln ohne Versand, Mitglieder-Artikel nur für Mitglieder. Double-Opt-in: Link per Mail (7 Tage), bestätigt wird per Knopf auf `/wieder-da/<Link>`, dort auch austragen. Antwort verrät nicht, ob eine Adresse schon wartet; höchstens 5 Bestätigungsmails je Adresse und Tag
- ☑ Worker sieht jede Minute nach, wo wieder Ware da ist – unabhängig davon, wie sie gebucht wurde (Wareneingang, Einkauf, Import, Storno, Sets aus ihren Inhalten) – und verschickt genau eine Mail über den SMTP von wawisys. Ist die Ware vor dem Versand wieder weg, wartet der Eintrag weiter. Inaktive Artikel: keine Mail
- ☑ Datensparsam: nach der Mail ist die Adresse gelöscht, sonst nach 12 Monaten; „Konto schließen“ und „Kunde löschen“ löschen mit
- ☑ Admin: Schalter unter Einstellungen → Lager (von Haus aus aus, mit Baustein für die Datenschutzerklärung), Anzahl der Wartenden in Artikelliste, am Artikel je Variante und im Bestellvorschlag – keine Adressen
- ☑ Tests: DB (`restock.db.test.ts`), Browsertest `e2e/wieder-da.spec.ts`
  **Done:** Ausverkaufte Größe im Demo-Shop, Adresse eingetragen, per Mail-Link bestätigt → Artikel zeigt „1“ Wartenden; Wareneingang gebucht → Mail „Wieder da“, Link öffnet die Größe, kaufbar. ☑ im Browsertest

### Sprint C16 – Feste Staffelpreise, Import und API ☑ (Len, 01.01.: „ja mach 1. und 3.“)

- ☑ Fester Preis je Variante (`variant_price_tiers`, Migration 0153, RLS) neben den Prozentstufen aus C14, für alle Kunden oder eine Gruppe; bei Nettogruppen netto eingegeben, brutto gespeichert. Muss beim Speichern unter dem normalen Preis liegen; wird der später gesenkt, sagt die Artikelseite, dass die Stufe nicht mehr wirkt. Menge weiter über alle Varianten, der niedrigste Preis gewinnt. Hat eine Gruppe eigene Stufen (gleich welcher Art), gelten nur diese
- ☑ Shop: Kachel „Staffelpreise ab n Stück“ (nur wenn eine Stufe den Preis wirklich senkt), Produktseite, Warenkorb und Kasse zeigen feste Stufen in Euro
- ☑ Import: Spalte „Staffelpreise“ („10: 8,50; 50: 7,90“ je Variante, „10: 5 %“ für den Artikel); gefüllt ersetzt die Stufen für alle Kunden, leer = unverändert, „keine“ entfernt. REST-API und Claude: `tiers` am Artikel (Prozent) und an der Variante (Cent brutto), `[]` entfernt. Gruppenstufen bleiben bei beiden unberührt und stehen nicht in der API
- ☑ Tests: Regeln, DB (`price-tiers.db.test.ts`), Import (`build.test.ts`, `import.db.test.ts`), API-Schema, Browsertest `e2e/staffelpreise.spec.ts`
- ~~Später: Staffeln für Gruppen in Import und API~~ (Sprint C17)
  **Done:** Testartikel mit „ab 3 Stück 10 %“ und „ab 5 Stück 7,50 €“ → Kachel „Staffelpreise ab 3 Stück“, Produktseite zeigt beide Stufen, Warenkorb mit 3 Stück „Noch 2 Stück, dann 7,50 € je Stück“. ☑ im Browsertest

### Sprint C17 – Kundengruppen in Import und Schnittstelle ☑ (Len, 01.01.: „danach weiter mit dem nächsten Sprint“)

- ☑ Preisliste je Gruppe (Kunden → Gruppen): „Preisliste herunterladen“ (CSV mit allen Varianten, normalem Preis, Gruppenpreis und Staffel, bei Nettogruppen netto) und „Preisliste importieren“ (CSV/Excel bis 2 MB, höchstens 5.000 ausgefüllte Zeilen, Spalten zuordnen, Probelauf ohne Speichern). Leer = unverändert, „keiner“/„keine“ entfernt; fehlerhafte Zeilen werden genannt und ausgelassen
- ☑ Staffeln der Gruppe: fester Preis je Variante, Prozente für den ganzen Artikel; widersprechen sich die Varianten, ist die Zeile ein Fehler. Gefüllte Zellen ersetzen die Staffel der Gruppe, Stufen für alle Kunden und andere Gruppen bleiben
- ☑ Nettogruppen: Betrag netto, gespeichert brutto; ein unveränderter Nettobetrag behält den gespeicherten Cent. Preise, die nicht unter dem normalen liegen, werden gespeichert und als wirkungslos genannt
- ☑ REST-API (`customers:read`/`customers:write`, immer brutto in Cent): `/customer-groups`, `/customer-groups/{id}`, `/customer-groups/{id}/prices` (PATCH bis 1.000 Artikelnummern, ganz oder gar nicht), Feld `group_id` am Kunden; OpenAPI ergänzt. Keine Migration
- ☑ Tests: Regeln, Dateileser (`group-prices.test.ts`), DB (`group-price-list.db.test.ts`), API-Schema, Browsertest `e2e/gruppen-preisliste.spec.ts`
- ~~Später: Gruppen in der Claude-Anbindung~~ (Sprint C18)
  **Done:** Vorlage der Gruppe geladen, 10,00 € netto und zwei Stufen hochgeladen → Gruppe zeigt den Preis, der erneute Download enthält dieselben Werte; per API 1.190 Cent brutto gelesen, geändert und ein Kunde zugeordnet. ☑ im Browsertest

### Sprint C18 – Kunden den Gruppen zuordnen, Gruppen in Claude ☑ (Len, 01.01.: „Dann mach weiter“)

- ☑ Kunden → Gruppen → „Zuordnung importieren“: CSV/Excel bis 2 MB, höchstens 10.000 ausgefüllte Zeilen, Kundennummer oder E-Mail und Name der Gruppe, Spalten zuordnen, Probelauf ohne Speichern. Leer = unverändert, „keine“ nimmt heraus; stehen Nummer und E-Mail da, müssen sie zusammenpassen. Legt weder Kunden noch Gruppen an
- ☑ Kundenexport mit Spalte „Kundengruppe“ (am Ende) als Vorlage; weiter nur mit dem Recht „Kunden exportieren“
- ☑ Claude: `wawisys_list_customer_groups`, `wawisys_save_customer_group`, `wawisys_set_group_prices`, `wawisys_assign_customer_group` (`customers:read`/`customers:write`, Beträge brutto in Cent, ganz oder gar nicht). Kein Werkzeug gibt Kundendaten heraus; Löschen nur im Admin
- ☑ Gemeinsames Formular für beide Importe (`table-import-form.tsx`, `table-upload.ts`). Keine Migration
- ☑ Tests: Dateileser (`group-assignments.test.ts`), DB (`group-assignment.db.test.ts`), Werkzeuge (`group-tools.test.ts`), Browsertest `e2e/gruppen-zuordnung.spec.ts` (Datei und Claude-Anbindung)
  **Done:** Datei mit einem Kunden und einer unbekannten Nummer hochgeladen → Kunde in der Gruppe, Export nennt sie; über `/mcp` Preis gesetzt, gelesen und der Kunde wieder herausgenommen. ☑ im Browsertest

## Phase D – Eigene Domain

### Sprint D1 – Domain-Verbindung

- ☑ Domain eintragen (Mehr → Domains), DNS-Anleitung: A-Record, TXT für mittwald, TXT `_wawisys-verify` (ENTSCHEIDUNGEN.md, Punkt 22)
- ☑ Job prüft alle 5 Minuten DNS + TXT, 72 Stunden lang, „Jetzt prüfen“ startet neu
- ☑ Nach Treffer Ingress über die mittwald-API anlegen, Inhaberschaft prüfen lassen → Let's-Encrypt-Zertifikat
- ☑ Status ausstehend → verifiziert → SSL aktiv → live; dauerhafte Weiterleitung (308) von der Subdomain und allen weiteren Domains zur Hauptadresse; zur Hauptdomain kommt www automatisch dazu
- ☑ Rechte und Grenzen der mittwald-API geklärt: fremde Domains brauchen den mittwald-TXT, kein dokumentiertes Limit, 429 bei zu vielen Aufrufen
- ☑ Sitemap und robots.txt auf der Subdomain ebenfalls auf die Hauptadresse umleiten (Sprint C9)
  **Done:** `shop.testfirma.de` zeigt den Shop mit gültigem Zertifikat. ☐ lokal simuliert (Auslieferung, Weiterleitung, Webhook ohne Weiterleitung); echter Test mit einer externen Domain von Len steht aus

## Phase E – Wechsel und Claude

### Sprint E1 – Import-Gerüst + erster Importer

- ☑ Ablauf Verbinden → Einstellungen (Steuersätze) → Probelauf → Import → erneuter Abgleich → Umzug mit 301-Liste alter URLs (Mehr → Umzug von Shopify)
- ☑ Erster Importer: Shopify (Len, 25.10.; ENTSCHEIDUNGEN.md, Punkt 23) – Artikel, Varianten, Bilder, Bestand, Kategorien, Kunden
- ☐ Bestellhistorie übernehmen (bleibt vorerst in Shopify)
- ☐ Offizielle wawisys-App für Shopify („Mit Shopify verbinden“, OAuth) – braucht ein Partnerkonto
  **Done:** Ein echter Testshop vollständig übernommen. ☐ gegen einen Shopify-Nachbau vollständig durchgespielt (12 Artikel, Drosselung, fehlende/doppelte SKUs, Netto/Brutto, Kunden, 19 Weiterleitungen, zweiter Lauf ohne Dubletten); echter Shop mit Zugang von Len steht aus

### Sprint E2 – Weitere Importer

- ☑ WooCommerce (ENTSCHEIDUNGEN.md, Punkt 24) – gegen einen Nachbau getestet: 107 Artikel über 2 Seiten, variabler Artikel mit Variantenbild, Steuerklassen, nicht geführter Bestand, gruppierter Artikel übersprungen, 116 Weiterleitungen, zweiter Lauf ohne Dubletten
- ☑ Gemeinsamer Umzugs-Ablauf mit Adapter je Quelle (Mehr → Umzug)
- ☑ Shopware 6 (ENTSCHEIDUNGEN.md, Punkt 25) – gegen einen Nachbau getestet: 30 Artikel über 2 Seiten, Varianten erben Preis/Steuer, Steuer je Artikel, tiefste Kategorie, Variantenbild, 69 Weiterleitungen (SEO-Adressen, /detail), zweiter Lauf ohne Dubletten
- ☑ weclapp (ENTSCHEIDUNGEN.md, Punkt 28) – gegen einen Nachbau getestet: 120 Artikel über 2 Seiten, Variantenartikel mit Merkmal, Netto-/Bruttokanal, Steuerart → Satz, Lagerbestand summiert, Bilder nur mit Token, Dienstleistung übersprungen
- ☑ plentyONE (Punkt 28) – gegen einen Nachbau getestet: 61 Artikel, Varianten aus Attributen, Preis der Hauptvariation geerbt, Bestand über 2 Lager, Set übersprungen, 252 Weiterleitungen alter plentyShop-Adressen, Warten am Abruflimit
- ☑ Billbee (Punkt 28, auf Lens Wunsch ergänzt) – gegen einen Nachbau getestet: 300 Artikel über 2 Seiten, Drosselung 2 je Sekunde, Bundle übersprungen, Kunden mit Adressen; braucht den Entwicklerschlüssel von Billbee (Len beantragt)
  **Done:** Je ein Testshop pro Quelle übernommen. ☐ echte Systeme stehen aus: ein WooCommerce-Shop, je ein Zugang zu plentyONE, weclapp und Billbee

### Sprint E3 – Claude-MCP

- ☑ Remote-MCP unter `app.wawisys.com/mcp` (statt eigener Domain), OAuth über Better Auth mit Zustimmung und Firmenwahl; Zugang auch per API-Schlüssel (ENTSCHEIDUNGEN.md, Punkt 26)
- ☑ Acht Werkzeuge aus dem Konzept, schreibende markiert, Rechte je Werkzeug, kein Storno
  **Done:** In claude.ai verbinden, „Welche Artikel laufen diese Woche leer?“ beantworten lassen. ☐ lokal den ganzen Ablauf wie claude.ai durchgespielt (Registrierung, Anmeldung, Zustimmung, Token, alle Werkzeuge, Trennen → 401); Verbindung aus claude.ai mit Lens Konto steht aus

## Phase F – App-Marktplatz (Konzept: [APP-MARKTPLATZ.md](APP-MARKTPLATZ.md), Len 26.10.)

Nach dem Modell von Shopify: Partnerkonto, eigene und öffentliche Apps, OAuth mit Scopes,
Admin-Erweiterungen, Shop-Blöcke, Prüfung, Abrechnung über wawisys. Design für den Marktplatz
lässt Len erstellen.

### Sprint F1 – Partner und eigene Apps

Erster Teil gebaut am 26.10. nach Lens Vorlage (`docs/design/marktplatz.html`, Prompt 2):
Katalog, Oberfläche und Installation der eigenen Apps (ENTSCHEIDUNGEN.md, Punkt 31).

- ☑ Katalog als Code in `packages/apps` mit Zod-Schema: 6 Importer und Claude (installierbar), Mollie (eingebaut), Stripe, PayPal, Sendcloud, DHL, DATEV, E-Rechnung, Rabattcodes, Section-Editor, Marktplätze („Bald“). Rechte nur aus `PERMISSIONS`
- ☑ Öffentlich `wawisys.com/apps` und `/apps/[slug]` (statisch), im Backend `/apps` unter Mehr → Apps mit installierten Apps; gemeinsame Bausteine in `packages/ui` und `packages/apps`
- ☑ Suche (Taste „/“), Kategorie-Chips mit Anzahl, Filter (Spalte am Desktop, Bottom-Sheet am Handy), „Empfohlen“ nur ohne Filter, leerer Zustand, Entwickler-Box
- ☑ Installieren als Bottom-Sheet bzw. Dialog mit Rechten; neue Berechtigung `apps:write` (Inhaber, Verwaltung); nie mehr Rechte als die eigene Rolle; Entfernen sofort; Verlauf unveränderlich (`app_installations`, RLS)
- ☑ Importer und Claude gelten als installiert, sobald eine Umzugsquelle bzw. Claude-Verbindung besteht; „Bald“-Apps: „Benachrichtigen“ speichert einen Eintrag (`app_waitlist`)

Zweiter Teil gebaut am 01.01.2027 (Len: eigene Apps vor dem Marktplatz, Anlegen in der Verwaltung ab
Tarif Shop, keine Registrierungsgebühr). Anleitung: [EIGENE-APPS.md](EIGENE-APPS.md).

- ☑ Apps → „Eigene Apps“: App anlegen mit Client-ID und Geheimnis (nur als Hash gespeichert), Rechten, Webhook-Adresse und Ereignissen; neues Geheimnis, Installationslink, verbundene Firmen, Löschen
- ☑ Installationslink `/app-verbinden`: Rechte, Entwickler, Ziel und „nicht geprüft“, Zustimmung durch Inhaber oder Verwaltung (nie mehr Rechte als die eigene Rolle), Code (5 Minuten, einmal, auf Wunsch PKCE), Tausch unter `POST /api/apps/token`. Zugang `wwa_…` für die REST-API je Firma; Entfernen, Löschen der App und eine Sperre beenden ihn sofort
- ☑ Je App die eigene Firma und höchstens eine fremde; geänderte Rechte gelten erst nach neuer Zustimmung
- ☑ Webhooks je App mit eigenem Geheimnis, Pflichtmeldungen `customer.redact` und `app.uninstalled`. Kundendaten nur mit Webhook-Adresse und Datenschutzerklärung. Migration 0154
- ☑ Tests: Regeln, DB (`custom-apps.db.test.ts`), Browsertest `e2e/eigene-apps.spec.ts`
- ☐ Später: Partnerportal `partner.wawisys.com` mit Testfirmen, Recht „Bestellungen ändern“ für Apps, Datenauskunft als Meldung
  **Done:** Eine Agentur verbindet ihre Integration als eigene App ohne API-Schlüssel. ☑ im Browsertest

### Sprint F2 – Admin-Erweiterungen

- ☑ **App-Seite**: Der Entwickler trägt „Seite in der Verwaltung“ ein (https, nicht auf der Domain der Verwaltung), die Firma sieht die Domain bei der Zustimmung. `/apps/seite/[id]` zeigt sie im abgeschotteten iFrame mit Hinweis, von wem sie kommt. Öffnen darf, wer alle Rechte der App selbst hat
- ☑ **Ausweis** statt Cookies: JWT (HS256, 60 Sekunden) mit Firma, Verbindung und Kennung der Person, ohne Namen und E-Mail. Signiert mit `session_secret`, das die App beim Verbinden einmal bekommt (verschlüsselt gespeichert)
- ☑ **Brücke** `public/app-bridge.js`: Ausweis, Fachbereich öffnen (nie Einstellungen), Hinweis, Rückfrage, Höhe. Nur Nachrichten aus dem eigenen Rahmen und von der hinterlegten Domain zählen
- ☑ **Menüpunkt „Apps“** links, sobald eine verbundene App eine Seite hat; auf dem Handy unter Einstellungen → Apps
- ☑ Migration 0156 (`page_url`, `session_secret_encrypted`, `custom_app_pages()`), Tests, Browsertest `e2e/app-seite.spec.ts`, Hilfe, Anleitung, Blog „App in der Warenwirtschaft“
  **Done:** App-Seite erscheint mobil und am Desktop im Admin. ☑ im Browsertest

### Sprint F3 – Shop-Blöcke

Gebaut am 02.01.2027. Daten statt HTML, Begründung in [APP-MARKTPLATZ.md](APP-MARKTPLATZ.md).

- ☑ **Shop-Block**: Der Entwickler trägt eine Adresse ein, die Titel, Text, Tabelle und auf Wunsch eine interaktive Seite als JSON liefert. Der Shop zeigt alles im eigenen Design, HTML der App erscheint als Text
- ☑ **Plätze** auf der Artikelseite: vor oder nach der Beschreibung. Die Firma wählt unter „Apps“, sieht Stand und letzten Fehler und lädt neu
- ☑ **Tempo**: Der Shop liest nur den gespeicherten Stand und merkt Fehlendes vor. Der Worker holt es nebenher (4 zugleich, 4 Sekunden Frist, je App höchstens 20 auf einmal), mit Ausweis und ohne Daten über Besucher
- ☑ **Interaktive Seite** erst nach Klick, im iFrame ohne Zugriff auf den Shop, mit Hinweis auf Anbieter und Datenschutz; die CSP öffnet nur `frame-src` für sichtbare Blöcke
- ☑ Migration 0157 (`app_blocks`, `custom_app_shop_blocks()`, `app_blocks_due()`), Tests, Browsertest `e2e/app-block.spec.ts`, Hilfe, Anleitung, Blog „Größentabelle im Online-Shop“
- ☐ Später: Plätze im Warenkorb und in der Fußzeile, Lighthouse-Vergleich auf einer Live-Seite
  **Done:** Eine App zeigt einen Block auf der Produktseite (z. B. Größenberater). ☑ im Browsertest.
  (Bewertungen sind seit Phase R eingebaut.)

### Sprint F4 – Marktplatz `apps.wawisys.com`

- ☐ Listing (Kategorien, Suche, Screenshots, Preise, Rechte, Datenschutz), Prüfprozess, Bewertungen, Siegel „Gebaut für wawisys“, Sitemap; Design von Len
  **Done:** Erste geprüfte App ist öffentlich installierbar.

### Sprint F5 – Abrechnung und Auszahlung

- ☐ Billing-API (Abo, einmalig, nutzungsbasiert), Zustimmung im Admin, Einzug, Gutschrift, Auszahlung
- ☐ ⚠ Abgabe (Vorschlag 0 % bis 250.000 €, danach 15 %), Steuer-Rolle, P2B/DSA (Len, Steuerberater)
  **Done:** Erste bezahlte App, erste Auszahlung.

## Phase M – Marketing-Seite `wawisys.com` (Len, 26.10.)

Design und Auftrag von Len: [docs/design/](design/) (`startseite.html`, `PROMPT-CLAUDE-CODE.md`, Prompt 1).

- ☑ Eigene App `apps/web` (Next.js, statisch gerendert, keine Datenbank, kein Login), Image `wawisys-web`, Dienst `web` im Stack, `/health`; `www` → 308 auf `wawisys.com`
- ☑ Sektionen nach der Vorlage, je eine Komponente unter `apps/web/src/components/landing/`; Mockups aus HTML/CSS (aria-hidden), Animationen nur per CSS und bei reduzierter Bewegung aus; Tabs nach WAI-ARIA mit Pfeiltasten; Sticky-CTA auf dem Handy erst nach dem Hero
- ☑ Nur belegte Aussagen: Zahlung über Mollie und Vorkasse (Stripe/PayPal „folgen“), Weiterleitungen wie im Importer (`/products/… → /produkt/…`), Export nur für Kunden
- ☑ Preise (Len, 26.10.): drei Tarife mit Umschalter Monatlich | Jährlich, CTAs „Jetzt starten“ mit `?plan=…&billing=…`, FAQ zu Preis, Tarifwechsel und Start-Grenze, Angebote in den strukturierten Daten; App-Katalog „Preis folgt“ statt `[PREIS]`
- ☐ ⚠ Tarife im Produkt: Registrierung wertet `plan`/`billing` noch nicht aus, keine Abrechnung, keine Grenzen (20 Bestellungen, 50 Artikel, Nutzerzahl), kein wawisys-Hinweis im Start-Shop → Phase T (Abrechnung über PayPal)
- ☑ SEO: Meta, Open-Graph-Bild (`next/og`), Canonical, `robots.txt`, `sitemap.xml`, Schema.org Organization, SoftwareApplication und FAQPage; indexierbar
- ☑ Impressum und Datenschutz für eine Seite ohne Cookies und Tracking; Zugriffsprotokolle bei mittwald 60 Tage, IP gekürzt (Auskunft an Len, 26.10.)
- ☑ Kein Tracking, kein Cookie-Banner (Auftrag 26.10.). Matomo mit Einwilligung zurückgestellt – kommt nur, wenn Len es wieder will; dann Banner (TDDDG § 25) und Datenschutz nachziehen und die Aussage „kein Tracking“ auf der Seite ändern
- ☑ Domains `wawisys.com` und `www.wawisys.com` im mStudio auf den web-Container gelegt (Len, 26.10.)
  **Done:** `wawisys.com` live, Lighthouse mobil ≥ 95 in allen vier Kategorien, kein horizontales Scrollen bei 360 px, Search Console ohne Fehler. ☐ lokal: Lighthouse mobil 95/100/100/100, 360 und 390 px ohne Überlauf; live und Search Console nach der Domain-Umstellung

## Phase T – Tarife und Abrechnung über PayPal (Len, 26.10.)

Die Website nennt seit `8c249b4` drei Tarife (ENTSCHEIDUNGEN.md, Punkt 32); das Produkt kennt sie
noch nicht. Abgerechnet wird ausschließlich über PayPal (Len, 26.10.; Punkt 33). Händler zahlen
wawisys – das ist getrennt von der Zahlung ihrer Kunden über Mollie.

### Sprint T1 – Abo über PayPal

Vorlage: Die PayPal-Abo-Anbindung aus wanalyse (Branch `claude/sharp-allen-htz5js`, zurückgestellt):
`server/paypal.ts` (Abo anlegen, abfragen, kündigen, Webhook-Signatur), `server/abo.ts`,
Rückkehr- und Webhook-Route, `scripts/paypal-einrichten.ts` (Produkt und Plan), mit Tests –
übertragen statt neu schreiben. Zugang: eigene REST-App „wawisys“ im PayPal-Geschäftskonto von
Len (eigene Client-ID, eigener Webhook auf `app.wawisys.com`), nicht die Zugangsdaten anderer
Projekte.

- ☑ Tarife an einer Stelle (`packages/db/src/plans.ts`) für Website, Admin und PayPal; Abos in `subscriptions` (RLS), Demo und nordfaden als `internal` (Migration 0037/0038)
- ☑ Zwei PayPal-Pläne (monatlich, jährlich) mit 19 % USt obendrauf, Betrag je Abschluss aus `plans.ts` (ENTSCHEIDUNGEN.md, Punkt 34); `pnpm --filter @wawisys/admin paypal:einrichten` legt Produkt, Pläne und Webhook an – in der Sandbox angelegt
- ☑ Registrierung übernimmt `?plan=…&billing=…`, nach der Bestätigung direkt zu Mehr → Tarif mit Vorauswahl
- ☑ Mehr → Tarif (nur Inhaber, neue Berechtigung `billing:write`): Tarif wählen, „Mit PayPal abonnieren“, Stand, nächste Zahlung, Kündigen, „In PayPal verwalten“; ein neues Abo erst, wenn kein anderes mehr gilt
- ☑ Rückkehr (`/api/paypal/rueckkehr`) und Webhook (`/api/paypal/webhook`, Signatur bei PayPal geprüft) gleichen nur ab – den Stand liefert immer PayPal; der Webhook findet die Firma über `subscription_tenant()`
- ☑ Live eingerichtet (27.10.): neue REST-App, Pläne monatlich/jährlich und Webhook mit 10 Ereignissen, IDs in `deploy/.env`, Admin ausgerollt
- ☐ ⚠ Datenschutz und AGB von wawisys: PayPal als Zahlungsdienst für die Tarife (Len)
  **Done:** In der PayPal-Sandbox Shop jährlich abonnieren → Firma steht auf „Shop, jährlich, aktiv“; Kündigen → aktiv bis Laufzeitende, danach beendet. ☐ lokal gegen die Sandbox: Abschluss führt zur PayPal-Bestätigung, Rückkehr gleicht ab („wartet“), fremde Abo-ID wird abgewiesen; die Bestätigung mit einem Sandbox-Käuferkonto steht aus (Len)

### Sprint T2 – Grenzen und Tarifwechsel ☑ (27.10.)

- ☑ Grenzen an einer Stelle (`PLAN_LIMITS` in `packages/db/src/plans.ts`; ein Test prüft, dass die Website dieselben Zahlen verspricht): Start 20 Bestellungen/Monat, 50 Artikel, 1 Nutzer; Shop 2 Nutzer; Team 5 Nutzer. Ohne Abo gelten die Grenzen von Start
- ☑ Bestellungen über der Grenze laufen weiter (FAQ-Zusage): Hinweis im Dashboard und per Mail (einmal im Monat), Upgrade vorgeschlagen – nie eine Bestellung abgelehnt; Testbestellungen zählen nicht
- ☑ Artikel und Nutzer: Anlegen bzw. Einladen über der Grenze wird mit Hinweis abgelehnt (in der Datenbank-Schicht: Admin, REST-API, Claude, CSV- und Shop-Import)
- ☑ Freischaltungen je Tarif: REST-API, API-Schlüssel, Webhooks und Claude ab Shop (403 `plan_required`, Webhooks ruhen); Rollen ergeben sich aus der Nutzerzahl
- ☑ Upgrade sofort, der Rest des alten Abos wird bei PayPal anteilig erstattet (Len, 27.10.); Downgrade zum Ende des Zeitraums (`start_time`), nur wenn die neuen Grenzen eingehalten sind; Wechsel wird genau einmal ausgeführt, Ausfälle holt der stündliche Lauf nach
- ☑ Zahlung fehlgeschlagen: Hinweise an den Inhaber (Tag 1, 14, 25), nach 30 Tagen Shop schließen – Daten bleiben; ebenso nach Rückbuchung und zum Ende eines gekündigten Abos (ENTSCHEIDUNGEN.md, Punkt 42)
- ☑ Start-Shop zeigt in der Fußzeile „Shop mit wawisys“ (Link auf wawisys.com); ab Tarif Shop ausgeblendet; Demo und nordfaden („intern“) ohne Hinweis
  **Done:** ☑ Tests: 51. Artikel abgelehnt, Shop hebt die Grenze sofort auf; Einladung über der Grenze abgelehnt; Wechsel einmalig. ☑ lokal gegen einen PayPal-Nachbau: Start jährlich → Upgrade auf Team mit Erstattung → Downgrade auf Shop zum Laufzeitende. ☐ (Len) erster echter Wechsel bei PayPal Live.

### Sprint T3 – Rechnungen an Händler ☑ (25.12., Len: „ja, nur Deutschland erstmal“)

- ☑ Rechnung der Studio Luy UG je Zahlung bei PayPal: Nummern `WS-<Jahr>-<lfd. Nr.>` über alle Firmen, lückenlos (`next_billing_invoice_number`, Migration 0113, RLS), Leistungszeitraum statt Lieferdatum, 19 % USt, Aussteller aus `@wawisys/legal` mit Register und Geschäftsführer; PDF/A-3 mit ZUGFeRD EN 16931 (KoSIT: Schema und Schematron in Ordnung), Mail mit PDF an den Inhaber. Zahlungen holen Webhook, Rückkehr und der stündliche Lauf bei PayPal; doppelt entsteht nichts. Unveränderbar: die App darf nur den Versandvermerk setzen
- ☑ Gutschrift (Rechnungskorrektur) über den Rest beim Upgrade und bei voller Erstattung oder Rückbuchung bei PayPal; nie mehr als die Rechnung
- ☑ Rechnungen unter Einstellungen → Abo-Tarif zum Öffnen als PDF
- ☑ Weg A (Len, 25.12.): Tarife vorerst nur für Firmen mit Sitz in Deutschland und mit Anschrift im Firmenprofil; Kleinunternehmer als Empfänger bekommen die Rechnung wie alle mit 19 %
- ☐ ⚠ Später: EU-Händler mit USt-ID (Reverse Charge, VIES-Prüfung, PayPal-Abo ohne Steuer) und Firmen außerhalb der EU – erst nach Rücksprache mit dem Steuerberater (Len)
- ☐ ⚠ Teilerstattungen, die jemand von Hand in PayPal auslöst, erkennt der Abgleich nicht (PayPal nennt den Betrag dort nicht) – Gutschrift dann von Hand
  **Done:** ☑ DB-Tests (Nummern, einmal je Zahlung, Gutschrift gedeckelt, RLS, unveränderbar, nur Deutschland), Browsertest (Liste, PDF, Mail mit Anhang). ☐ (Len) erste echte PayPal-Zahlung → Rechnung kommt an.

**Entschieden vor T1 (Len, 26.10.):**

- PayPal zieht den Bruttopreis ein (netto + 19 % USt), die Website bleibt bei „zzgl. 19 % USt.“: Start 2,26 € bzw. 11,90 €, Shop 15,35 € bzw. 119,00 €, Team 35,58 € bzw. 297,50 € (monatlich bzw. jährlich, kaufmännisch gerundet). Die Pläne rechnen das aus `pricing.ts`, nicht von Hand.
- Demo und nordfaden bleiben kostenlos (Tarif „intern“, ohne Grenzen, ohne Abo).
- Der Start-Shop zeigt einen Hinweis auf wawisys (Fußzeile, „Shop mit wawisys“, verlinkt auf wawisys.com); ab Shop nicht → Sprint T2.
- Fehlgeschlagene Zahlung: 30 Tage Frist mit Hinweisen an den Inhaber, danach Shop schließen; Daten bleiben.
- PayPal-Zugang: REST-App „wawisys“ (Merchant), Live in `deploy/.env`, Sandbox in `.env.local` – beide geprüft.

## Phase G – Shop gestalten mit Claude (Len, 27.10.)

Händler verbinden Claude über den Connector (E3) und lassen ihr Shop-Design gestalten. Claude
arbeitet nur im **Entwurf** auf dem Standard-Template; veröffentlicht wird nach eigener Prüfung
im Admin – bewusst ohne MCP-Werkzeug dafür (ENTSCHEIDUNGEN.md, Punkt 37). Kein eigenes CSS oder
HTML: Gestaltet wird aus einer geprüften Auswahl, damit Updates des Templates, Barrierefreiheit,
Ladezeit und die Sicherheitsgrenze zum Admin (gleiche Site `*.wawisys.com`) halten.

Entschieden (Len, 27.10.): erweiterter Spielraum (Layout-Varianten, Abschnitte, mehr Schriften,
Ecken und Abstände), Bilder nur aus vorhandenen wählen, neues Recht `shop:design`, ein Entwurf
plus die letzten 10 veröffentlichten Versionen.

### Sprint G1 – Entwurf, Versionen und erweitertes Design-Modell

- ☑ Design-Modell v2 in `packages/db/src/theme.ts` (abwärtskompatibel zu `resolveTheme`): Startseiten-Layout (3 Varianten), Produktseiten-Layout (2), Abschnitte der Startseite mit Reihenfolge und Ein/Aus (Banner, Vorteile, Kategorien, Neuheiten, Textblock), 6 Schriftpaare, Ecken (eckig/weich/rund), Abstände (kompakt/normal/luftig)
- ☑ Kontrastprüfung auf dem Server (WCAG AA: Text ≥ 4,5:1, Knöpfe ≥ 3:1) – zu schwache Farben werden mit Begründung abgelehnt, nicht still verändert
- ☑ Entwurf neben dem Live-Design (`shops.theme_draft`), Versionen in `theme_versions` (RLS, die letzten 10 je Shop, wer und wann)
- ☑ Neues Recht `shop:design` (Inhaber, Verwaltung): Entwurf bearbeiten, Vorschau, Verwerfen. Veröffentlichen und „Zurück zu Version X“ mit `shop:design` im Admin
- ☑ Einstellungen → Shop gestalten arbeitet auf dem Entwurf: Speichern = Entwurf, „Vorschau öffnen“, „Veröffentlichen“, „Verwerfen“, Vergleich Live/Entwurf, Versionsliste
- ☑ Vorschau: geheimer Link (Zufallstoken, gehasht, 24 h gültig) zeigt den echten Shop mit dem Entwurf, `noindex`, nicht gecacht, Leiste „Vorschau – nicht veröffentlicht“
  **Done:** ☑ lokal im Produktions-Build (19 Prüfpunkte, 390 px): Im Admin Farbe und Layout ändern → Live-Shop unverändert, Vorschau-Link zeigt den Entwurf; Veröffentlichen → live; „Zurück zu Version 1“ stellt das alte Design wieder her; Rolle Versand sieht die Seite nicht (Recht `shop:design`, `server-actions.test.ts`). Layouts, Abschnitte, Ecken und Abstände speichert G1 schon, der Shop zeigt sie ab G2.

### Sprint G2 – Layout-Varianten im Shop

- ☑ Startseite: 3 Layouts („Bühne“ mit großem Banner, „Raster“ kompakt und dicht, „Ruhig“ textbetont mit Bild in einer Karte), Abschnitte in der gewählten Reihenfolge; das Layout bestimmt das Aussehen, die Abschnittsliste Reihenfolge und Sichtbarkeit
- ☑ Produktseite: 2 Layouts (Bild neben Text, Galerie oben – am Rechner zwei Bilder nebeneinander, erst ab zwei Bildern)
- ☑ Ecken und Abstände als Design-Tokens (`--radius-card/-control/-button`, `--shop-gap`) aus dem Theme; Knöpfe mit `rounded-button`
- ☑ Neue Schriftpaare per `next/font`, selbst ausgeliefert, nur die genutzten werden geladen
- ☑ Jede Variante: 360 und 1280 px ohne Überlauf, ohne Fehler (25 Prüfpunkte); Lighthouse mobil mit echter Drosselung 98–100, Barrierefreiheit 100, CLS ≈ 0. Simulation lokal 94–95 (bekannter localhost-Effekt, siehe C9) – live nachmessen
  **Done:** ☑ lokal: Alle Kombinationen rendern im Demo-Shop sauber; Lighthouse je Layout ≥ 95.

### Sprint G3 – Claude gestaltet über MCP

- ☑ Werkzeuge (Namen wie die übrigen auf Englisch): `wawisys_design_read` (Live, Entwurf mit Unterschieden, alle Möglichkeiten mit Beschreibung), `wawisys_design_draft` (Teiländerung, gleiches Schema wie das Admin-Formular, Kontrastprobleme mit Begründung), `wawisys_design_images` (Bannerbilder aus Live/Entwurf/Versionen und das erste Bild jedes aktiven Artikels), `wawisys_design_preview` (Vorschau-Link, 24 h) – alle mit `shop:design`; auch als Scope für API-Schlüssel
- ☑ Artikelbilder werden fürs Banner kopiert: Wird der Artikel gelöscht, bleibt das Banner heil
- ☑ Kein Werkzeug zum Veröffentlichen; jede Antwort verweist auf Einstellungen → Shop gestalten (Test prüft das)
- ☑ Gestaltungsleitfaden als MCP-Ressource `wawisys://design/leitfaden` (Ablauf, Farben, Branchen, Texte, nichts erfinden)
- ☑ Limit: 30 Entwurfsänderungen je Firma und Stunde; „per Claude“ am Entwurf und in der Version (`theme_draft_by_claude`, `theme_versions.by_claude`)
- ☑ Lokal per MCP durchgespielt: herbstlicher Entwurf mit Artikelbild → Vorschau zeigt ihn, live unverändert; zu helle Farbe, unbekanntes Layout und fremdes Bild abgelehnt; Sperre nach 30 Änderungen; im Admin „per Claude“, veröffentlicht, Version „Entwurf per Claude“
  **Done:** ☐ (Abnahme Len) In claude.ai „Gestalte meinen Shop herbstlich und ruhiger“ → Entwurf mit Vorschau-Link, Live-Shop unverändert; der Inhaber veröffentlicht im Admin.

### Sprint G4 – Theme v3: mehr Design-Tokens ☑ (Len, 27.10.; [DESIGN-IMPORT.md](DESIGN-IMPORT.md))

- ☑ Modell v3 in `packages/db/src/theme.ts`, abwärtskompatibel: Farben (Text, Hintergrund, Akzent, Rahmen, gedämpft, Kopf- und Fußzeile), Schriften getrennt aus erweiterter Auswahl, Größenstufe, Strichstärke, Laufweite, Großbuchstaben; Knöpfe (gefüllt/Kontur/Text, Schatten, Großbuchstaben), Karten (Rahmen, Schatten), Bildformat der Kacheln, Kopfzeile (Logo links/mittig, transparent über dem Banner), Banner (Höhe, Abdunklung, Ausrichtung), Abstände stufenlos in Grenzen
- ☑ Kontrastprüfung für alle Farbpaare (Text/Hintergrund, Knopf, Kopf- und Fußzeile, Banner-Text auf Bild mit Abdunklung)
- ☑ Storefront liest nur noch CSS-Variablen; Lighthouse ≥ 95 und kein Überlauf bei 360/1280 px
- ☑ Eigene Schrift: WOFF2-Upload (Größe begrenzt, geprüft), Lizenzbestätigung, ausgeliefert vom eigenen Server
- ☑ Admin „Shop gestalten“: neue Bereiche, nur in Shop und Team; Start sieht die heutigen Felder und einen Hinweis; nach Downgrade gelten die Grundeinstellungen, die erweiterten Werte bleiben gespeichert
- ☑ Claude-Werkzeuge `wawisys_design_read`/`_draft` kennen die neuen Tokens
  **Done:** ☑ lokal im Produktions-Build: Demo-Shop mit eigener Schrift, Kontur-Knöpfen, mittigem Logo (Menü darunter), dunkler Kopf- und Fußzeile, quadratischen Kacheln – Lighthouse mobil 99, Barrierefreiheit 100, kein Überlauf bei 360/1280 px; Admin: zu helle Textfarbe abgelehnt, Teiländerung behält den Rest, Start sieht nur den Hinweis (9/9). Ursprünglich: Ein Shop im Tarif Shop mit eigener Schrift, Kontur-Knöpfen, mittigem Logo und dunkler Kopfzeile – Lighthouse ≥ 95, Kontrastprüfung lehnt zu helle Textfarbe ab; derselbe Shop auf Start zeigt die Grundeinstellungen.

### Sprint G5 – Entwurf aus Figma oder Claude übernehmen ☑ (27.10.)

- ☑ MCP-Werkzeug `wawisys_design_import`: Design-Tokens (W3C, z. B. Figma-Variablen über den Figma-Connector), eigene Zuordnung (`theme`, z. B. aus einem Claude-Artifact) und Notizen; zu schwache Farben werden behutsam lesbar gemacht statt abgelehnt (`ensureReadable`); nur Tarif Shop und Team, gleiches Limit wie `_draft`
- ☑ Übernahme-Bericht (übernommen / angepasst / nicht möglich) am Eintrag im Verlauf des Entwurfs, im Admin aufklappbar
- ☑ Zuordnung über die Namen der Tokens (primary/background/surface/text/muted/border/header/footer, fontFamily heading/body, radius, shadow); aus Paletten die mittlere Stufe; fehlende Schriften → ähnliche mit Hinweis auf WOFF2-Upload
- ☑ Leitfaden `wawisys://design/leitfaden`: Ablauf aus Figma, aus Claude-Entwürfen und Screenshots
- ☑ Admin: Token-Datei (JSON, höchstens 512 KB) hochladen → Entwurf mit Bericht
  **Done:** ☑ lokal über die echte MCP-Schnittstelle: Figma-artiger Export → Entwurf mit Bericht (Hauptfarbe und Nebentext lesbar gemacht, Avenir Next → Inter mit Hinweis, Claudes Notiz unter „nicht möglich“), im Admin sichtbar; Upload einer Token-Datei (7/7). ☐ (Len) echte Figma-Datei in claude.ai mit Figma- und wawisys-Connector.

### Sprint G6 – Zusatz-CSS ☑ (27.10.)

- ☑ 18 stabile Ankerpunkte `data-wws="…"` (`CSS_ANCHORS` in `packages/db/src/theme-css.ts`), ein Test in der Storefront prüft, dass jeder vorkommt und keiner in Kasse, Zahlung, Bestellung, Widerruf, Preisen, Warenkorb oder Rechtstexten sitzt
- ☑ Zusatz-CSS im Entwurf (höchstens 20 KB), eigener Parser ohne neue Bibliothek: nur Selektoren auf Ankerpunkte (mit :hover, :focus-visible, :nth-child …, Kombinatoren > und Leerzeichen), Erlaubnisliste der Eigenschaften (Farben, Rahmen, Schatten, Schrift, Abstände), @media nur mit min-/max-width; kein display/position/opacity/transform/content/url()/@import/!important, keine negativen Abstände, Schrift 12–120 px; Ausgabe kanonisch neu geschrieben und beim Ausliefern noch einmal geprüft, auf `.shop` begrenzt
- ☑ Warenkorb, Kasse, Zahlung, Bestellstatus und Widerruf laden nie Zusatz-CSS
- ☑ Claude darf Zusatz-CSS in den Entwurf schreiben (Ankerpunkte in `wawisys_design_read`, Leitfaden), nicht veröffentlichen; nur Tarif Shop und Team
  **Done:** ☑ lokal: Claude schreibt über MCP Kopfzeile gelb, Rahmen um Produktbilder, Laufweite im Banner-Titel → Vorschau zeigt es; „display: none“ und Selektor „footer“ mit Begründung abgelehnt; Kasse (auch mit Vorschau) und Live-Shop ohne Zusatz-CSS (8/8).

## Phase K – Cookie-Consent ausbauen (Len, 31.10.)

Lens Sprintplan „Cookie-Consent 1:1 nach Studio Luy“ gegen den Bestand abgeglichen: Kern, Banner
(Nachbau „Luy Consent“), Präferenz-Center, Consent Mode v2, Protokoll und Versionen gibt es seit
der App „Cookie-Banner“ (ENTSCHEIDUNGEN 40). Gebaut werden nur die Lücken (ENTSCHEIDUNGEN 67).
Vor U3.

### Sprint K1 – Dienste-Registry und CSP je Shop

- ☑ Feste Dienste mit Kennung statt Code: Google (GA4/Ads), Meta, Matomo (Cloud und selbst betrieben), TikTok, Pinterest – je Lade-Code, Hosts, Cookies, Angaben für die Datenschutzerklärung (31.10.)
- ☑ Aktive Dienste stehen automatisch im Präferenz-Center ihrer Kategorie; Widerruf löscht ihre Cookies (31.10.)
- ☑ CSP je Shop im Proxy: fremde Hosts nur für eingetragene Dienste (und den OpenAI-Pixel der App „ChatGPT Ads“), 1 Minute zwischengespeichert (31.10.)
  **Done:** Shop ohne Dienste ohne fremde Hosts; mit Matomo und TikTok genau diese; Tags blockiert bis zur Einwilligung.

### Sprint K2 – Admin vervollständigen

- ☑ Banner nur, wenn ein Dienst eingetragen ist (auch Google „advanced“) oder der OpenAI-Pixel läuft; Hinweis im Admin (31.10.)
- ☑ Live-Vorschau Handy/Desktop, Banner/Einstellungen – iframe auf /vorschau/cookie-banner mit den ungespeicherten Einstellungen (31.10.)
- ☑ Baustein „Cookies und Dienste in diesem Shop“ für die Datenschutzerklärung (je Dienst Anbieter, Zweck, Cookies, Dauer, Drittland, Datenschutzhinweise), mit einem Klick übernommen – ersetzt einen früheren Abschnitt (31.10.)

### Sprint K3 – E-Commerce-Events

- ☑ view_item (Produktseite), add_to_cart, begin_checkout (Kasse), purchase (Bestellseite, nur am Bestelltag, ohne Test/Abo-Folge) über eine Warteschlange an Google, Meta, Matomo (Warenkorb, Kauf), TikTok, Pinterest (ohne Kassenbeginn) – nur mit Einwilligung, nur Artikelnummer, Name, Preis, Menge, Summe und Bestellnummer (31.10.)
- ☑ Kauf je Browser nur einmal; gemerkt wird das erst nach dem Senden mit Einwilligung (31.10.)
- ☑ Google-Ads-Conversion mit eigenem Label (send_to AW-…/…) beim Kauf: Warenwert, Währung, Bestellnummer, nur mit Einwilligung in die Kategorie mit ad_storage; die AW-ID lädt mit (Len, 29.12.: „Wert, Währung, Bestellnr.“); der OpenAI-Pixel misst Käufe weiter selbst (App „ChatGPT Ads“)

### Sprint K4 – Parität, QA, wawisys.com/app

- ☑ docs/consent: SPEC.md, PARITY.md, GAPS.md, README.md gegen studioluy.de mit Screenshots mobil/desktop – Maße und Farben identisch, Schrift gewollt die des Shops (31.10.)
- ☑ Playwright + axe (Entwicklungsabhängigkeiten, Storefront `pnpm e2e`): ohne Einwilligung keine Tracking-Anfragen, nach Auswahl genau die gewählten, Warenkorb an Matomo, Widerruf löscht Cookies, ESC, axe ohne schwere Befunde – mobil und Desktop (31.10.)
- ☑ Banner 9,6 KB JS + 3,1 KB CSS gzip (< 15 KB) (31.10.)
- ☐ Lighthouse ≥ 95 mit Banner – kein Lighthouse im Projekt; mit der C9-Prüfung per PageSpeed (Len)
- ☑ app.wawisys.com: Tracking nur auf Login und Registrieren, Conversion „signup_completed“ nach der Registrierung, nie im eingeloggten Admin; aus ohne Kennungen beim Bauen (31.10.)

### Sprint K5 – Google Tag Manager und Bestätigungs-Tags ☑ (Len, 29./30.12.: „nur noch die ID hinterlegen, das Script bauen wir ein“)

- ☑ Google Tag Manager als fester Dienst: nur die Container-ID (GTM-…) im Cookie-Banner, Kategorie wählbar (Standard Werbe-Cookies), lädt erst nach Einwilligung; steht im Präferenz-Center und im Baustein für die Datenschutzerklärung
- ☑ E-Commerce-Ereignisse (K3) zusätzlich im GA4-Format im dataLayer (vorher `ecommerce: null`), nur mit Einwilligung in die Kategorie des Containers
- ☑ CSP: Google-Hosts für den Container; Tags im Container zu anderen Anbietern blockiert der Shop – diese als eigene Dienste eintragen
- ☑ Bestätigungs-Tags im SEO-Bereich (Migration 0142: `shops.site_verification`): Google Search Console, Meta (Facebook), Bing, Pinterest – Code oder ganzer Meta-Tag (der Code wird herausgelöst, falscher Tag abgewiesen), auf jeder Seite, auch vor dem Livegang
- ☑ Tests: Dienste und dataLayer, Regeln, DB, Browsertests `e2e/seo.spec.ts` (Admin) und `e2e/consent.spec.ts` (Shop)
  **Done:** Container-ID eintragen, mit „Alle zulassen“ lädt gtm.js; Search-Console-Code eintragen und die Domain bei Google bestätigen. ☐ Bestätigung bei Google nach dem Ausrollen (Len)

Zwei-Klick-Einbettungen (YouTube, Vimeo, Maps) kommen mit U3 (Inhaltsseiten).

## Phase U – Frontend-Umzug: Design und Inhalte (Len, 31.10.)

Idee von Len: Beim Umzug fragen, ob das bisherige Design übernommen oder die wawisys-Vorlage
genutzt wird; zum Übernehmen eine URL zum Auslesen von HTML und CSS, alternativ ein Export aus dem
alten System. Dazu ziehen CMS-Inhalte mit. Übernommen werden Theme-Einstellungen, kein fremdes
HTML/CSS (ENTSCHEIDUNGEN 37, 47, 64). Reihenfolge: U vor S9.

### Sprint U1 – Abfrage im Umzug, Design von einer URL

- ☑ Umzug → Schritt „Design“: bisheriges Design übernehmen oder mit der wawisys-Vorlage starten (31.10.)
- ☑ Website auslesen (Startseite, Stylesheets inkl. nachgeladener und @import, Farbschemata, CSS-Variablen): Farben, Schriften, Ecken, Knopfstil, Großbuchstaben, Logo mittig, Logo, Menü – über safeFetch mit Grenzen, ohne JavaScript (31.10.)
- ☑ Ergebnis als Entwurf mit Bericht über dieselbe Zuordnung wie Figma-Tokens; Logo nur, wenn die Firma noch keins hat; nur Tarif Shop und Team; Bestätigung „Website gehört mir“ (31.10.)
- ☑ Claude-MCP `wawisys_design_from_url` (31.10.)
  **Done:** ein WooCommerce-Shop (Flatsome) und die Shopify-Dawn-Demo ergeben stimmige Entwürfe.

### Sprint U2 – Design-Export importieren

- ☑ Upload „Theme-Export“ mit Erkennung: Shopify-Theme-ZIP (`config/settings_data.json`: Farbschemata, ältere Themes, Schriften, Ecken), WordPress `theme.json` (Palette, Styles, Verweise), W3C-Tokens – Logo steckt nicht im Export, Hinweis im Bericht (31.10.)
- ☑ Shopware 6: Theme-Konfiguration des Verkaufskanals über die bestehende Verbindung (braucht Leserecht für Themes) (31.10.)
- ☑ Schriften: nächstliegende aus der Auswahl (Serifen erkannt), Hinweis auf eigenen WOFF2-Upload (31.10.)
- ☐ Später: Webfont automatisch vom alten Server mitnehmen (nur mit Lizenzbestätigung); WordPress-Customizer-Export (klassische Themes)
  **Done:** Dawn-ZIP und ein WordPress-Block-Theme ergeben denselben Entwurf wie das Auslesen der Website. (Geprüft mit dem echten Dawn-`settings_data.json` und Twenty Twenty-Four/-Five.)

### Sprint U3 – Inhaltsseiten und CMS-Umzug

- ☑ U3a: Inhaltsseiten (/seite/…, seit 12.12. direkt hinter der Domain) und Blog (/blog, /blog/…) im Shop – eigenes Textformat ohne HTML (Überschriften, Absätze, fett, Links, Listen, Bilder aus dem eigenen Speicher, @youtube/@vimeo/@maps), Link in Kopf- oder Fußzeile, „Blog“ in der Fußzeile, Sitemap, BlogPosting-Daten; Admin „Seiten und Blog“ mit Bild-Upload, Entwurf/Veröffentlicht (31.10.)
- ☑ Zwei-Klick-Einbettungen YouTube (nocookie), Vimeo (dnt), Google Maps – laden erst nach Klick; CSP frame-src nur für diese Hosts (31.10.)
- ☑ U3b: Umzug Seiten und Blog – WordPress/WooCommerce über die öffentliche REST-API, Shopify, Shopware und jedes CMS über die Sitemap (Hauptinhalt herausgelöst, Inhalts-Sitemaps); HTML → Textformat (Shortcodes fallen weg, iframes → Zwei-Klick), Bilder in den eigenen Speicher, Weiterleitungen, Systemseiten (Warenkorb, Kasse, Konto) übersprungen; Probelauf und Abgleich; alles als Entwurf (31.10.)
- ☑ Erkannte Rechtsseiten nur als Entwurf mit Hinweis (Rechtstexte bleiben unter Einstellungen → Rechtstexte), ohne Weiterleitung (31.10.)
  **Done:** ein WooCommerce-Testshop zieht mit Blog und Seiten um, alte Adressen leiten weiter. (Lokal: 14 Seiten, 34 Beiträge, 5 Rechtsseiten erkannt, 25 Bilder, 42 Weiterleitungen; zweiter Lauf gleicht ab.)

### Sprint U4 – Umzugs-Assistent

- ☑ Ein Ablauf unter Umzug → „Umzugs-Assistent“: System wählen → verbinden → Probelauf → Design (bisheriges übernehmen oder Vorlage) → Import (Artikel, dazu Seiten und Blog oder überspringen) → Vorschau (Shop, Design-Entwurf, Seiten, alte Adressen testen; bestätigen) → Abgleich am Umzugstag (Artikel und Inhalte in einem Klick) → Domain und Eröffnung; Fortschritt aus der Datenbank, Entscheidungen in `migration_plans` (Migration 0075, RLS); Einstieg mit Stand auf der Umzugsseite (31.10.)
- ☑ Gescheiterte Läufe (0 gelesen) zählen nicht und stehen mit Fehler im Schritt (31.10.)
- ☑ Claude-MCP: `wawisys_import` status mit Stand des Assistenten und Seiten/Blog, content_dryrun/content_import (31.10.)
  **Done:** ☑ lokal im Browser (Desktop und 390 px, ohne Überlauf, ohne Konsolenfehler): Shopify gewählt, falscher Zugang mit deutscher Meldung, Design der Dawn-Demo als Entwurf übernommen, Import, Vorschau bestätigt, Abgleich legt zwei Läufe an, gescheiterter Abgleich bleibt offen, mit Domain und geöffnetem Shop „Umzug geschafft“. Verbindung und Läufe dabei in der Entwicklungs-DB gesetzt (kein echter Shopify-Shop); der echte Umzug eines neuen Händlers von Shopify bleibt die Abnahme (Len).

## Phase N – Content, Menü und Hilfe in der Navigation (Len, 31.10.)

Lens Wunsch: drei Bereiche in der linken Navigation über „Einstellungen“ – Content (Seiten anlegen,
Beitrag erstellen), Menü (eigener Editor) und Hilfe (Gliederung aller Funktionen von Wawi, Shop,
Apps und Anbindungen). „Seiten und Blog“ wandert aus den Einstellungen hierher. Vor S9.

### Sprint N1 – Navigation und Content

- ☑ Seitenleiste: Dashboard, Artikel, Bestellungen, Abos, Kunden, **Content, Menü, Hilfe**, Einstellungen; Content und Menü mit Recht `shop:design`, Hilfe für alle. Auf dem Handy (fünf Plätze unten) stehen die drei oben unter „Einstellungen“ (31.10.)
- ☑ Content: Abschnitte Seiten und Beiträge mit „Seite anlegen“ bzw. „Beitrag erstellen“; „Seiten und Blog“ aus den Einstellungen entfernt (31.10.)

### Sprint N2 – Menü-Editor

- ☑ Kopf- und Fußzeile frei zusammenstellen: Kategorie, Seite, Beitrag, Blog, Alle Artikel, eigener Link (https, mailto, eigener Pfad); eigene Beschriftung; Reihenfolge und Einrücken per Knopf (Handy und Tastatur); Kopfzeile mit einer Ebene Untermenü (12 Einträge, je 8 darunter), Fußzeile 20 (31.10.)
- ☑ `shop_menus` (Migration 0076, RLS); ohne gespeichertes Menü gilt das Standardmenü wie bisher; „Standardmenü wiederherstellen“; Einträge ohne sichtbares Ziel fallen im Shop weg, ihr Untermenü rückt hoch; Hinweis „nicht sichtbar“ im Editor (31.10.)
- ☑ Shop: Untermenü auf dem Desktop beim Zeigen oder Fokus, auf dem Handy als Chips; externe Links in neuem Tab. Rechtstexte stehen weiter fest in der Fußzeile. „Link im Shop“ fällt aus dem Content-Formular (31.10.)

### Sprint N3 – Hilfe

- ☑ /hilfe: Erste Schritte, Warenwirtschaft, Shop, Apps (aus dem App-Katalog, „Demnächst“ markiert), Anbindungen – jeder Eintrag mit kurzer Erklärung und Link an die Stelle im Admin; Suche ohne Umlaut-Unterschiede; Test prüft, dass jede Adresse eine Seite hat (31.10.)
  **Done:** ☑ lokal im Browser (Desktop und 390 px, ohne Überlauf, ohne Konsolenfehler): Navigation in Lens Reihenfolge, Seite und Beitrag angelegt, Kopfzeile mit eigenem Link oben und Seite im Untermenü von „Alle Artikel“, Fußzeile mit Beitrag; falsche Link-Adresse mit deutscher Meldung abgelehnt; Shop zeigt beides, Untermenü führt zur Seite; Hilfe-Suche „domain“ findet Domains und Umzugs-Assistent.

### Sprint N4 – Nachbesserung nach Lens Abnahme (01.11.)

- ☑ Rechtsseiten unter Content → Seiten mit Status („Online“, „Text fehlt“), Link zu Rechtstexte (01.11.)
- ☑ Fußzeile 1 als Menü mit den Rechtsseiten als Pflichteinträgen; Fußzeile 2 mit „Vertrag widerrufen“, „Verträge hier kündigen“ (Pflicht) und „Mein Abo“; Migration 0077 (01.11.)
- ☑ Keine runden Knöpfe mehr im Fuß: alles schlichte Links (rechtliche Prüfung in LEGAL_TODO) (01.11.)
- ☑ Hilfe erklärt je Thema „So geht's“ (Schritte mit den Bezeichnungen im Admin) und „Gut zu wissen“, aufklappbar, durchsuchbar (01.11.)

## Phase S – Abos für Händler (Nachbau Seal Subscriptions, Len, 27.10.)

Konzept, Feature-Scan und Recht: [ABOS.md](ABOS.md). Alle Funktionen in jedem Tarif kostenlos,
ohne Grenze bei der Zahl der Abos. Achtung Begriffe: `subscriptions` ist der Tarif des Händlers
(Phase T); Kundenabos heißen `subscription_contracts`. S1–S5 ergeben ein vollständiges Abo,
S6–S9 bauen es aus. Entschieden (Len, 27.10.): fest eingebaut und unter Einstellungen → Abos
einschaltbar, in jedem Tarif ohne Grenze, Abbuchungen nur über Mollie (ENTSCHEIDUNGEN.md, Punkt 45).

### Sprint S1 – Abo-Pläne und Datenmodell ☑ (27.10.)

- ☑ Schema mit RLS (Migrationen 0046/0047, `rls.db.test.ts` prüft alle Tabellen): `subscription_settings` (eine Zeile je Firma, ohne Zeile aus), `selling_plans` (Name, Intervall Tag/Woche/Monat/Jahr × Anzahl, Rabatt %/Betrag/Festpreis als JSON, Rabattstaffel `[{from, discount}]`, Mindestlaufzeit und Ende in Lieferungen, Einrichtungsgebühr, Mindestbestellwert, Versand normal/nur erste Lieferung/gratis, aktiv), `selling_plan_assignments` (genau ein Artikel, eine Variante oder eine Kategorie, Fremdschlüssel mit `tenant_id`), `products.subscription_only`
- ☑ `subscription_contracts` (Nummer je Firma, Kunde, Status aktiv/pausiert/gekündigt/beendet/fehlgeschlagen, Bedingungen als Momentaufnahme `terms`, nächster Termin, Adressen, Zahlungsmodus Abbuchung/Rechnung, Mollie-Kunde und -Mandat, Lieferzähler, Kündigung), `subscription_lines` (Variante, Menge, Preisbasis; `null` = aktueller Artikelpreis), `subscription_cycles` (Primärschlüssel Vertrag + Nummer – nie doppelt buchen, Bestellung, Versuche), `subscription_events` (Verlauf mit Händler/Kunde/System). Wird ein Plan gelöscht, behalten Abos ihre Bedingungen (`ON DELETE SET NULL (selling_plan_id)`)
- ☑ Reine Regeln mit Unit-Tests (`packages/db/src/subscription-rules.ts`, Export `@wawisys/db/subscriptions`): nächster Termin in Berliner Ortszeit mit Ankertag (31.01. → 28./29.02. → 31.03.), gleiche Uhrzeit über die Zeitumstellung; Preis je Lieferung mit Staffel (Rabatt kaufmännisch gerundet, nie unter 0); Prüfung der Pläne mit deutschen Meldungen, Mindestlaufzeit ≤ 24 Monate (§ 309 Nr. 9 BGB); Kündigung wirkt frühestens zum Ende der Mindestlaufzeit
- ☑ Admin: Einstellungen → Abos (einschalten, Rechnungsmodus, erlaubte Kundenaktionen; Hinweis, wenn Mollie fehlt), Abo-Pläne anlegen/bearbeiten/löschen mit bis zu 3 Staffeln, Artikel und Kategorien zuordnen, „nur im Abo“ je Artikel. Neue Rechte `subscriptions:write` (Inhaber, Verwaltung) und `subscriptions:read` (zusätzlich Versand und Kundenservice)
- ☑ Versand: „Versand im Abo €“ je Versandzone (`shipping_zones.subscription_price`), sichtbar, sobald Abos eingeschaltet sind
- ☑ Einzelne Varianten zuordnen: im Plan-Formular „Nur bestimmte Varianten“ je Artikel mit mehreren Varianten; neben dem ganzen Artikel fallen sie weg (Len, 29.12.: „Aufklappbar je Artikel“)
  **Done:** ☑ lokal (390 px, ohne Überlauf, ohne Konsolenfehler): Abos einschalten, Plan „Alle 4 Wochen, 10 %, ab 4. Lieferung 15 %“ anlegen (Mindestlaufzeit 30 Lieferungen abgelehnt, Eingaben bleiben stehen), Espresso zuordnen, Abo-Versand je Zone; Tenant B sieht nichts und kann A-Artikel nicht zuordnen (`subscriptions.db.test.ts`); Regeltests decken 31.01. + 1 Monat, Schaltjahr und Zeitumstellung ab.

### Sprint S2 – Shop-Widget und Abschluss im Checkout ☑ (29.10.)

- ☑ Produktseite: Auswahl „Einmalkauf / Im Abo – spare 10 %“, Intervall als Chips, Preis der ersten Lieferung mit durchgestrichenem Grundpreis, Bedingungen mit Staffel (PAngV) aus `subscriptionFacts`, „Nur im Abo“ (Einmalkauf ausgeblendet); nur Design-Tokens, Touch-Ziele ≥ 44 px, eine Komponente für beide Produktseiten-Layouts (G2). Ohne Vorauswahl: Einmalkauf ist voreingestellt
- ☑ „Jetzt abonnieren“ legt in den Korb und geht direkt zur Kasse
- ☑ Warenkorb: Abo-Positionen gekennzeichnet, Intervall dort änderbar; Abo und Einmalkauf gemischt
  - ☑ Schritt 1 (29.10., Migration 0055): `cart_items` mit eigener ID und `selling_plan_id` (eindeutig je Korb, Variante, Plan – `NULLS NOT DISTINCT`), Preis der ersten Lieferung mit Abo-Rabatt, Prüfung „Plan gilt für die Variante“, „nur im Abo“, Mindestbestellwert je Plan; `setCartPlan` wechselt das Intervall und legt Mengen zusammen. `cartTotals`: Einrichtungsgebühr je Plan einmal, Abo-Versand der Zone bzw. gratis nur ohne Einmalkauf im Korb. `order_items.selling_plan_id` + `subscription_terms` (Momentaufnahme, Plan löschen → SET NULL), Gebühr als eigene Position; `restoreCart` legt Abo-Positionen ins selbe Abo zurück. Warenkorb, Kasse und Bestelldetail im Admin zeigen „Im Abo: alle 4 Wochen“. Tests: `subscription-cart.db.test.ts` (9), `shipping-rules.test.ts`
  - ☑ Schritt 2: Intervall im Warenkorb als Auswahl (`plansForVariant`, `setPlanAction`); Mengenknöpfe im Korb auf 44 px. „Nur im Abo“ greift nur, solange es einen Plan für die Variante gibt
- ☑ Checkout: je Plan „Dein Abo …“ (Lieferung, Preis je Lieferung mit Staffel, Gebühr, Versand, Laufzeit, Kündigung) über „Zahlungspflichtig abonnieren“ (§ 312j BGB); mit Abo nur Mollie (Mandat) und Vorkasse nur im Rechnungsmodus
- ☑ Mollie: Kunde anlegen (`createMollieCustomer`, mit Connect `testmode`), erste Zahlung `sequenceType: "first"`; `applyPaymentStatus` legt mit „bezahlt“ die Verträge an (`createContractsForOrder`: je Plan ein Vertrag, Positionen mit Grundpreis, Zyklus 1 bezahlt, nächster Termin, Mandat, Verlauf „created“) – idempotent; Abbruch legt keinen Vertrag an, Storno der ersten Bestellung beendet ihn. Vorkasse im Rechnungsmodus: Vertrag mit `markOrderPaid`, Mail „Dein Abo läuft“
- ☑ Bestätigungsmail mit Abo-Nummer, Bedingungen und Kündigungsweg, dazu AGB und Widerruf wie bisher (dauerhafter Datenträger). Der Link zum Kundenportal folgt mit S4
- ☑ Kündigungsbutton „Verträge hier kündigen“ im Fuß, solange Abos an sind oder eins läuft (`needsCancelButton`); `/kuendigen` ohne Login (Name, Abo-Nummer, E-Mail, ordentlich/außerordentlich mit Grund, nächstmöglich oder Datum) → „Jetzt kündigen“ → Eingangsbestätigung mit Uhrzeit auf der Seite und per Mail, Hinweis an den Händler. Passt die Kündigung zu einem Abo und ist ordentlich zum nächstmöglichen Termin, wirkt sie sofort (Mindestlaufzeit beachtet); sonst prüft der Händler. Tabelle `subscription_cancellations` mit RLS (Migration 0056)
  **Done:** ☑ lokal im Demo-Shop gegen den Mollie-Nachbau (390 px, ohne Überlauf, ohne Konsolenfehler): Kleid im Abo „alle 4 Wochen“ → Kasse nur mit Mollie → Kunde + erste Zahlung `first` → Bestellung bezahlt, Vertrag 1 aktiv mit Mandat, nächster Termin 26.11.; Abbruch → kein Vertrag, Korb wieder da; Intervall im Korb gewechselt; Kündigung über den Fuß → sofort gekündigt; Mails in Mailpit geprüft. Lighthouse Produktseite mit und ohne Widget gleich (lokal 94). Tests: `subscription-contracts.db.test.ts` (12), `subscription-rules.test.ts` (`subscriptionFacts`). Offen: echte Testbestellung mit Lens Mollie-Konto (nach „Erneut mit Mollie verbinden“)

### Sprint S3 – Verlängerungen, Abbuchung und fehlgeschlagene Zahlungen

- ☑ Planer-Job (stündlich, `jobs`): fällige Zyklen anlegen; je Zyklus Bestellung über die vorhandene Bestell-Logik (Nummer, Lagerbuchung, Rechnung, Mails, `order.created`), `orders.subscription_contract_id`
- ☑ Preis zur Verlängerung: fester Grundpreis vom Abschluss (Punkt 46, kein stiller Preis-Sync), Staffel und Treuerabatt, Versandkosten neu berechnet
- ☑ Abbuchung `sequenceType: "recurring"` mit Mandat; Status per Webhook; Idempotenz-Schlüssel je Zyklus – nie doppelt abbuchen (DB-Test mit parallelen Workern)
- ☑ Fehlschlag: Wiederholungen einstellbar (Standard 3 Versuche nach 1, 3 und 7 Tagen), Mails an Kunden mit Link „Zahlungsart aktualisieren“, Hinweis an den Händler; danach Vertrag pausiert oder gekündigt (Einstellung)
- ☑ Rechnungsmodus: Bestellung mit Zahlungslink bzw. Vorkasse je Verlängerung, Erinnerung zu einem festen Tag
- ☑ Erinnerung vor der Verlängerung (Standard 3 Tage, zugleich SEPA-Vorabankündigung mit Betrag und Datum); Hinweis vor Ende einer Probezeit
- ☑ Lagerkontrolle: fehlt Bestand, Lieferung überspringen oder warten (Einstellung), Kunde und Händler informieren
  **Done:** Uhr im Test vorstellen → 3 Verlängerungen mit Bestellung, Rechnung und Lagerbuchung; abgelehnte Karte → 3 Versuche, Mails, danach pausiert; zwei Worker gleichzeitig → genau eine Abbuchung.

### Sprint S4 – Kundenportal ohne Passwort

- ☑ Storefront `/abo`: E-Mail eingeben → Magic Link (Token gehasht, 30 Min. gültig, Sperre gegen Durchprobieren), Sitzung als Cookie; auch für Gastkunden; Link auch in jeder Abo-Mail
- ☑ Übersicht aller Abos des Kunden bei diesem Händler, Verlauf der Lieferungen, Rechnungen
- ☑ Aktionen (je nach Händler-Einstellung; Grenzen für Pause und Verschieben einstellbar): pausieren bis Datum, nächste Lieferung überspringen, Termin verschieben, Intervall ändern (Preis neu berechnen), Menge, Variante oder Produkt tauschen (Tauschrabatt), Einmal-Artikel zur nächsten Lieferung, Lieferadresse, Zahlungsart aktualisieren (neue erste Zahlung über 0,01 €, sofort erstattet, für das neue Mandat)
- ☑ Kündigen nach § 312k BGB: Formular ohne Login, Bestätigung auf der Seite und per Mail sind seit S2 fertig (`/kuendigen`); im Portal „Abo kündigen“ für eingeloggte Kunden (S4), im Admin (S5) die Liste der Kündigungen zum Prüfen
- ☑ Alles mobil, Touch-Ziele ≥ 44 px, Bottom-Sheet für Aktionen; jede Änderung als `subscription_events` mit „durch Kunde“
  **Done:** Am Handy per Magic Link einloggen, überspringen, Intervall ändern, kündigen; Händler sieht alles im Verlauf; fremder Token → 404.

### Sprint S5 – Abos im Admin

- ☑ Menüpunkt Abos (Handy: Reiter unter Bestellungen): Liste mit Suche (Kunde, Artikel, Nummer), Filter Status/Plan/nächster Termin, mobil Karten, Desktop Tabelle
- ☑ Detail: Positionen, Termine, Zahlungen, Verlauf; bearbeiten (Positionen, Preis mit Vorankündigung, Termin, Adresse, Intervall), pausieren, kündigen, Verlängerung jetzt auslösen, erste Mail erneut senden; Kündigungen aus dem Kündigungsbutton übernehmen oder ablehnen
- ☑ Abo manuell anlegen (Kunde, Artikel, Plan) – Zahlung per Rechnungsmodus oder Link „Zahlungsart hinterlegen“ an den Kunden
- ☑ Zahlungskalender (Monat/Woche): kommende, übersprungene, fehlgeschlagene Zahlungen, Summe je Tag
- ☑ Bestandsprognose: benötigte Menge je Variante für 7/30 Tage gegen den Bestand, „Bestellungen von morgen“
- ☑ Massenaktionen mit Vorschau und Hintergrund-Job: pausieren, Termin verschieben, Intervall, Preis-Sync (Rabatt über den Plan); CSV-Export (Schutz vor CSV-Injection wie bei Kunden)
- ☑ Bestellungen: Kennzeichen „Abo“ und Filter; Dashboard-Kachel aktive Abos, Abo-Umsatz 30 Tage
  **Done:** 50 Demo-Abos per Seed (`scripts/demo-abos.mjs`); Kalender zeigt die nächsten Abbuchungen, Massenaktion verschiebt 10 Abos um eine Woche, Prognose stimmt mit den Zyklen überein.

### Sprint S6 – Kündigungsablauf und Kundenbindung

- ☑ Kündigungsgründe (Liste je Händler, Freitext) und optionale Angebote – Rabatt für n Lieferungen, pausieren statt kündigen, überspringen – als überspringbarer Schritt; der § 312k-Weg bleibt immer direkt erreichbar
- ☑ Mindestlaufzeit (vorher vereinbart, im Checkout genannt) statt „Kündigung erst nach n Lieferungen“ (seit S1/S2)
- ☑ Treuerabatt ab der n-ten Lieferung (Staffel, seit S1), höherer Rabatt ab mehreren Abo-Artikeln
- ☑ Gratis-Geschenk bei der ersten oder der n-ten Lieferung (0-€-Position mit Lagerbuchung)
- ☐ Rabattcodes für Abos: nur erste Lieferung oder dauerhaft (setzt Sprint P2 voraus – verschoben dorthin, Len 30.10.)
  **Done:** Kündigung mit Grund „zu viel Kaffee“ → Angebot „alle 8 Wochen“ angenommen; Geschenk liegt in Lieferung 3; Kündigungsbutton funktioniert weiterhin ohne Umweg.

### Sprint S7 – Abo-Boxen, Prepaid, feste Termine, Probezeit

- ☑ Kuratierte Box: Artikel „Box“ mit Monatsinhalt je Zyklus (Händler plant die Inhalte voraus, Lager je Inhalt) (30.10.)
- ☑ Box selbst zusammenstellen: Auswahl aus einer Kategorie, N Artikel, fester Boxpreis; Kunde ändert die Auswahl im Portal, bis die nächste Lieferung bestellt ist (30.10.)
- ☑ Prepaid: n Lieferungen vorab bezahlt, Lieferungen ohne Abbuchung, danach enden oder je Lieferung weiter; neuer Block nur aktiv im Kundenportal (§ 309 Nr. 9 BGB); Rechnung über den Gesamtbetrag, Lieferscheine je Lieferung (30.10.)
- ☑ Feste Termine (z. B. jeden 1. und 15.) mit Stichtag; Abschluss nach dem Stichtag beginnt mit dem übernächsten Termin; erste Zahlung sofort in der Kasse, Lieferung zum ersten Termin (Len, 30.10.)
- ☑ Probezeit (gratis oder vergünstigt, x Tage) mit Hinweis vor dem Wechsel ☑; Geschenk-Abo ☑ (Lieferadresse ≠ Käufer, feste Zahl Lieferungen, Geschenkmail) (30.10.)
  **Done:** Box „3 Sorten nach Wahl“ im Demo-Shop; 6-Monats-Prepaid erzeugt 6 Lieferungen und eine Zahlung; Magazin-Abo bucht immer am 1.

### Sprint S8 – Mitgliedschaften und digitale Abos

- ☑ Mitgliedschafts-Plan (ohne Versand): Status steuert Vorteile; Kundenmerkmal „aktives Abo/Mitglied“ (für Filter, Export, Webhooks) – Artikel-Lieferart „Ohne Versand“, Zugang bis Ende der bezahlten Zeit (ENTSCHEIDUNGEN 61)
- ☑ Shopweiter Mitgliederrabatt im Warenkorb nach Magic-Link-Anmeldung (nur Einzelkäufe, ENTSCHEIDUNGEN 62)
- ☑ Artikel oder Kategorien „nur für Mitglieder“ (im Shop gesperrt, nicht in Sitemap) (31.10.)
- ☑ Digitale Abos: Download-Links je Zyklus (signiert, ablaufend) aus `packages/media` – Ausgaben je bezahlter Lieferung, Zustimmung § 356 Abs. 5 BGB in der Kasse (ENTSCHEIDUNGEN 63, 31.10.)
  **Done:** Mitglied sieht und kauft den Mitgliederartikel mit 15 %, Nicht-Mitglied nicht; nach Kündigung erlischt der Zugang zum Laufzeitende.

### Sprint S9 – Auswertung, Mails, Schnittstellen, Umzug

- ☑ Schritt 1 – Kennzahlen unter Abos → „Auswertung“: laufende Abos, MRR, Umsatzprognose 30/90 Tage, neue Abos und Abgänge je Monat, Abwanderung (Abgänge unter den am Monatsersten laufenden), Bindung nach Startmonat (1/2/3/6/12 Monate), Kündigungsgründe der letzten 12 Monate; Berliner Kalendermonate, Regeln in `subscription-metrics.ts` mit Tests (01.11.)
- Reihenfolge der übrigen Schritte (Len, 01.11.): 2 Mailvorlagen, 3 Schnittstellen (REST, Webhooks, MCP, Quick-Checkout-Links), 4 Umzug von Abos per CSV
- ☑ Schritt 2 – Abo-Mails unter Einstellungen → Abos → „Abo-Mails“: 13 Mails an Kunden; je Mail Betreff, Überschrift, Text am Anfang und am Ende mit Platzhaltern ({kunde}, {shop}, {abo}, {abo_nummer}, {lieferung}, {datum}, {betrag}, {bestellnummer}); Beträge, Termine, Positionen, SEPA-Vorabankündigung, Kündigungshinweis und Links bleiben fest; Vorschau aus dem neuesten Abo bzw. der neuesten Abo-Bestellung, Testmail an die eigene Adresse; `mail_templates` (Migration 0078, RLS). Eingangsbestätigung und Entscheidung einer Kündigung bleiben unverändert (01.11.)
- ☑ Schritt 3 – Direktlink zur Kasse: `/kaufen?sku=…&abo=<Plan>&menge=…` legt den Artikel (auch im Abo) in den Korb und öffnet die Kasse; zweiter Aufruf legt nichts doppelt an; ausverkauft oder Plan passt nicht → Produktseite. Erzeugen auf der Artikelseite („Direktlink zur Kasse“) (01.11.)
- ☑ Schritt 3 – REST-API `/api/v1/subscriptions` (Liste mit Status/Kunde, lesen, `POST …/{pause|resume|skip|cancel}`) mit Scopes `subscriptions:read`/`:write`, im Namen der Person hinter dem Schlüssel; Webhooks `subscription.created`, `.updated`, `.paused`, `.cancelled`, `.payment_failed` aus jedem Verlaufseintrag (`recordSubscriptionEvent`); OpenAPI ergänzt (01.11.)
- ☑ Schritt 3 – Claude-MCP: `wawisys_list_subscriptions`, `wawisys_subscription_report` (lesend), `wawisys_update_subscription` (pausieren, fortsetzen, überspringen, kündigen – nur nach Abstimmung mit der Person) (01.11.)
- ☑ Nebenbei behoben: „Pausieren bis“ mit einem Datum vor der nächsten Lieferung zog die Lieferung (und Abbuchung) vor – jetzt abgelehnt mit Hinweis auf „Termin verschieben“ (01.11.)
- ☑ Schritt 4 – Import aus Seal/Recharge/Appstle/Stripe per CSV unter Abos → „Abos umziehen“ (eigene Seite statt E1-Importer, Entscheidung 79): Verträge, Termine, Positionen, Preise; Spalten-Zuordnung mit Vorschlägen, Probelauf, kein doppelter Import (`import_ref`, Migration 0079); Mollie-Mandate werden übernommen, sonst Rechnung und Mail „Abo umgezogen“ mit Link „Zahlungsart hinterlegen“ (01.11.)
  **Done:** Dashboard zeigt MRR und Abwanderung für die 50 Seed-Abos; Webhook bei Kündigung kommt signiert an; CSV mit 100 Seal-Abos importiert, Kunden bekommen den Hinterlegen-Link.

## Phase R – Bewertungen (Nachbau Judge.me, Len, 01.11.)

Konzept, Feature-Scan und Recht: [BEWERTUNGEN.md](BEWERTUNGEN.md). Alles kostenlos und eingebaut,
vom Server gerendert (kein fremdes Skript im Shop), nur Fotos, ohne KI, Mail-Anfragen nur mit
Einwilligung (Len, 01.11.). Vor jedem Sprint Plan zeigen.

### Sprint R1 – Produktbewertungen: Datenmodell, Anzeige, Formular ☑ (01.11., ENTSCHEIDUNGEN.md Punkt 82)

- ☑ Tabellen `reviews`, `review_media`, `review_votes`, `review_settings` mit RLS; Durchschnitt und Verteilung je Artikel
- ☑ Produktseite: Sterne mit Anzahl unter dem Titel (Sprung zum Bereich), Bewertungsbereich mit Durchschnitt, Verteilung (Klick filtert), Sortierung, Karten (gekürzter Name, „Verifizierter Kauf“, Datum, Variante, Text mit „Mehr“, Fotos), Foto-Galerie, „Hilfreich?“; Filter über URL-Parameter, ohne JavaScript lesbar
- ☑ Sterne auf den Artikelkacheln (Kategorie, Suche, Startseite)
- ☑ Formular (Bottom-Sheet am Handy): Sterne, Titel, Text, Name, E-Mail, bis 5 Fotos (im Browser verkleinert), Zustimmung zu den Nutzungsbedingungen; E-Mail bestätigen per Link und Knopf; verifiziert, wenn die Adresse den Artikel gekauft hat; Spam-Schutz (Drossel, Fangfeld, Schimpfwort- und Linkfilter)
- ☑ Veröffentlichen: sofort oder erst nach Prüfung – gleich für alle Sterne (UWG); Hinweis „So prüfen wir Bewertungen“ (§ 5b Abs. 3 UWG) aus den Einstellungen; Admin „Bewertungen“ mit Einstellungen, Liste, Freigeben und Verbergen mit Grund
- ☑ JSON-LD `AggregateRating` und die obersten `Review` im Produkt; Design-Tokens, Touch-Ziele ≥ 44 px
  **Done:** Im Demo-Shop eine Bewertung mit Foto abgeben, bestätigen, sie erscheint mit „Verifizierter Kauf“; Rich-Results-Test zeigt Sterne; Lighthouse der Produktseite unverändert. ☑ lokal (Browser, Produktions-Build, DB-Tests); ☐ live: Rich-Results-Test und Lighthouse (Len)

### Sprint R2 – Bewertungsanfragen per Mail ☑ (01.11., ENTSCHEIDUNGEN.md Punkt 83)

- ☑ Anfrage x Tage nach Versand (digitale Artikel nach Zahlung), eine Erinnerung, eigene Texte je Mail im Mail-Editor (Bewertungen → Mails)
- ☑ Link ohne Login: alle Artikel der Bestellung auf einer Seite bewerten; schon bewertete Artikel fallen weg; keine Abo-Verlängerungen
- ☑ Nur mit Einwilligung (BGH VI ZR 225/17; Len, 01.11.): Häkchen in der Kasse, nicht vorangekreuzt, gespeichert an der Bestellung; Abmeldelink in jeder Mail, Sperrliste je Adresse
- ☑ Dankeschön-Rabattcode (aus P2) für jede Bewertung bzw. jede mit Foto, sichtbar gekennzeichnet; Beileger-Link öffnet das Formular; Übersicht (gesendet, bewertet, Rücklauf, Abmeldungen). QR-Code zum Herunterladen (SVG, `qrcode`, Punkt 84). Nicht gebaut: Anfragen für frühere Bestellungen (ohne Einwilligung nicht zulässig)
  **Done:** Bestellung versenden → nach der eingestellten Frist Mail in Mailpit → zwei Artikel bewerten ohne Login → beide verifiziert, keine Erinnerung mehr. ☑ lokal (Browser mit verkürzter Frist, DB-Tests)

### Sprint R3 – Verwalten, Antworten, Umzug (Plan freigegeben 01.11.)

Schritt 1 ☑ (01.11., ENTSCHEIDUNGEN.md Punkt 85) · Schritt 2 ☑ (01.11., Punkt 86) · Schritt 3 ☑ (02.11., Punkt 87)

- ☑ Admin „Bewertungen“: Liste mit Filtern (Sterne, Status, verifiziert, Foto, Artikel, Schlagwort, ohne Antwort, Suche), Freigeben, Verbergen mit Grund (Spam = Grund, kein eigener Status), Schlagworte, Massenaktionen; Recht `reviews:write` (Inhaber, Verwaltung, Kundenservice). Filter „gemeldet“ seit Schritt 2
- ☑ Öffentliche Antwort des Händlers, Mail an den Kunden; Hinweis an den Händler bei neuer Bewertung (≤ 3 Sterne sofort, sonst um 18 Uhr gesammelt); Kunde löschen anonymisiert seine Bewertungen
- ☑ „Melden“ im Shop (DSA Art. 16) mit Entscheidung im Admin (Reiter „Gemeldet“, Mail an den Melder)
- ☑ Eigene Fragen im Formular (Auswahl, Skala 0–10, Text; je Kategorie) mit Anzeige an der Karte und Filter
- ☑ CSV-Import (Judge.me-Export, Shopify Product Reviews, WooCommerce; Zuordnung per SKU oder Handle, Quelle bleibt sichtbar, kein doppelter Import, Fotos von den URLs) und Export
  **Done:** Judge.me-Export eines Shops mit 500 Bewertungen samt Fotos übernommen, Antwort auf eine 2-Sterne-Bewertung erscheint im Shop und kommt per Mail an.

### Sprint R4 – Shopbewertungen, Fragen und Antworten, „Alle Bewertungen“ ☑ (25.12., Len: „ja“; Einzelheiten in BEWERTUNGEN.md)

- ☑ Shopbewertung (Service, Versand) auf der Seite zur Bewertungsanfrage, im Reiter „Shop“ der Produktseite und auf der Seite „Bewertungen“; Reiter „Bewertungen · Shop · Fragen“ im Bewertungsbereich
- ☑ Fragen zum Artikel: Kunde fragt (E-Mail bestätigen), Händler antwortet im Admin unter Bewertungen → Kundenfragen, Mail an den Fragenden, Anzeige mit Antwort; Webhooks `question.created`/`question.answered`, Claude-Werkzeuge `wawisys_list_questions` und `wawisys_answer_question`
- ☑ Seite „Alle Bewertungen“ (`/bewertungen`) mit Filter nach Sternen und Artikel, Menü-Art „Alle Bewertungen“; Shopbewertungen ohne Rich Result (Google: self-serving)
  **Done:** Frage stellen → Antwort im Admin → Mail und Anzeige im Shop (e2e); Seite „Alle Bewertungen“ im Menü.

### Sprint R5 – Bausteine, Feeds, Schnittstellen ☑ (24.12., Len: „3 ist gut“; Einzelheiten in BEWERTUNGEN.md)

- ☑ Abschnitt „Bewertungen“ (echte Bewertungen, Karussell oder Raster, mit Durchschnitt aller) im Seiten-Editor und schwebendes Siegel mit Durchschnitt, wählbar unter Shop gestalten → Aufbau
- ☑ Google-Feed für Produktbewertungen (`/google-bewertungen.xml`, Schema 2.5, gegen das XSD geprüft), `review_count`/`star_rating` im ChatGPT-Feed
- ☑ REST-API (`/api/v1/reviews`, Antworten per `POST …/reply`), Webhooks `review.created`/`review.published`, Claude-Werkzeuge `wawisys_list_reviews` und `wawisys_reply_review` (mit Rückfrage); Recht und Scope `reviews:read`
- ☑ App „Bewertungen“ im Katalog als eingebaut (war schon so); F3 hat ein anderes Beispiel
  **Done:** ☐ Feed-URL in Google Merchant Center eingetragen ohne Fehler (Len, braucht ein Merchant-Center-Konto); ☐ Karussell auf der Demo-Startseite (Len, im Seiten-Editor einfügen und veröffentlichen).

Nicht geplant (Len, 01.11.): KI-Funktionen (Zusammenfassung, Antwortvorschläge, Übersetzung), Video-Bewertungen, SMS, Import von Amazon/AliExpress/Etsy, Medaillen und
Netzwerk-Siegel, Instagram-UGC, TikTok-Shop, Fremddienste wie Klaviyo.

## Phase W – Seiten-Baukasten (Section-Editor) (Len, 08.12.; [SEITEN-BAUKASTEN.md](SEITEN-BAUKASTEN.md))

Shops aus frei anordenbaren Abschnitten mit Blöcken, Editor mit Live-Vorschau, Landingpages.
Abschnitte sind geprüfter Code aus einer Registry und stehen allen Händlern zur Verfügung; das
Design kommt als Seitenlayout aus Figma (ENTSCHEIDUNGEN 108). Entwurf, Vorschau, Versionen aus
Phase G gelten weiter. Schätzung gesamt 15–19 Arbeitstage.

### Sprint W1 – Registry, Seitenmodell, Darstellung (2 Tage)

- ☑ Registry `@wawisys/db/sections`: `defineSection`, Feldtypen (text, textarea, richtext, image, product, products, category, link, select, range, toggle, color) mit Prüfung und Standardwerten
- ☑ Seitenmodell `theme.templates.home` (Abschnitte mit Blöcken), Grenzen `TEMPLATE_LIMITS`, `resolveTemplate` wie `resolveTheme` (unbekannt fällt weg, fehlend → Standard)
- ☑ Übergang: ohne `templates.home` wird die Startseite aus den alten Feldern abgeleitet – bestehende Shops unverändert
- ☑ Die 5 Abschnitte (Banner, Vorteile, Kategorien, Neuheiten, Textblock) in der Registry; Storefront rendert über `SectionList` und `RENDERERS`, `data-section` an jedem Abschnitt
- ☑ Tests: Prüfung aller Feldtypen, Vorlagen und Grenzen, Übergang alt → neu (`sections.test.ts`); Registry ↔ Renderer prüft der Typcheck (`RENDERERS` über `SectionType`)
  **Done:** ☑ lokal: Demo-Shop ohne Vorlage unverändert (Banner, Neuheiten); mit gespeicherter Vorlage Textblock oben, Banner zweimal (eines mit eigenem Knopf-Ziel), Neuheiten mit eigener Überschrift.

### Sprint W2 – Editor (3–4 Tage)

- ☑ Seite „Shop gestalten → Seiten gestalten“ (`/einstellungen/shop/seiten`): Baum, Formular aus der Registry, Vorschau im `iframe` mit `postMessage`, Abschnitt in der Vorschau anklicken (markiert ihn im Baum, Baum markiert ihn in der Vorschau)
- ☑ Editor-Modus der Storefront: Vorschau-Token als Parameter `wws_editor` (kein Drittanbieter-Cookie im iframe), nur gültiges Token zeigt den Entwurf, einbetten nur der Admin (`frame-ancestors`, sonst `X-Frame-Options: SAMEORIGIN`), Links und Formulare im Rahmen ohne Wirkung; Öffnen legt bei Bedarf einen Entwurf an
- ☑ Hinzufügen (Auswahl mit Gruppen), Ziehen (Rechner) und Pfeile, Duplizieren, Ausblenden, Löschen; Blöcke ebenso
- ☑ Rückgängig/Wiederholen (Knöpfe und Strg/Cmd+Z, 50 Schritte), automatisches Speichern in den Entwurf mit Konfliktprüfung, Desktop/Handy-Umschalter, Veröffentlichen aus dem Editor
- ☑ Bildfeld: vorhandene Bilder (Designs, Artikel – werden kopiert) oder Upload; gespeichert werden nur Bilder aus dem Theme-Ordner der Firma. Bilder in Vorlagen zählen beim Aufräumen als genutzt (`themeImages`)
- ☑ Alte Felder (Abschnitte, Banner-Texte und -Bild, Vorteile, Textblock) aus „Shop gestalten“ entfernt, dort ein Verweis auf den Editor
- ☑ Bekannt: Hochgeladene, dann wieder entfernte Bilder bleiben im Speicher, bis eine Medienverwaltung aufräumt – erledigt mit der Medienverwaltung (21.12.)
  **Done:** ☐ (Abnahme im Browser) Im Demo-Shop Banner duplizieren, Textblock nach oben ziehen, Vorschau zeigt es sofort; Veröffentlichen → live; Rolle Versand sieht die Seite nicht. Lokal geprüft ohne Browser: Seite rendert, Shop zeigt den Entwurf nur mit gültigem Token, falsches Token und gefälschter Header zeigen live, `X-Frame-Options` nur ohne Editor-Parameter.

### Sprint W3 – Auswahlfelder, Gruppen, Seitentypen, Landingpages (2–3 Tage)

- ☑ Felder Kategorie (Auswahl), Artikel und Artikel-Liste mit Suche (`pickProducts`, sortierbar), Link mit Vorschlägen (Startseite, Kategorien, Seiten, Blog, Artikel per Suche); Bild aus Medien mit Upload seit W2
- ☑ Textblock im Format der Inhaltsseiten (Absätze, Listen, fett, Links; kein HTML), bis 5000 Zeichen
- ☑ Neuer Abschnitt „Artikel-Auswahl“: neueste, aus einer Kategorie oder eigene Auswahl in fester Reihenfolge (`listStorefrontProducts` mit `ids`), Link „Alle ansehen“
- ☑ Landingpages: Vorlage je Inhaltsseite in `theme.templates.pages` (ohne Migration, siehe ENTSCHEIDUNGEN 108), Seitenwahl im Editor, „Landingpage anlegen“ (Inhaltsseite als Entwurf + Banner + Textblock), Textseite umwandeln (Text wird erster Textblock) und zurück; im Editor-Modus auch unveröffentlichte Seiten
- ☑ Kopf- und Fußbereich als Gruppen über Kopf- bzw. Fußzeile auf allen Seiten; Kopf- und Fußzeile selbst bleiben fest (Pflichtlinks, Warenkorb). Orte je Abschnitt (`places`: Seite, Kopf-, Fußbereich), geprüft beim Speichern und Lesen
- ☑ Vorlagen „Produktseiten“ (unter dem Artikel) und „Kategorieseiten“ (unter der Liste), Vorschau mit einem Beispielartikel bzw. der ersten Kategorie
- ☑ Neuer Abschnitt „Laufband“ (stehend oder laufend, steht bei „weniger Bewegung“ still, Schrift passend zum Hintergrund, Anker `laufband`); transparente Kopfzeile aus, sobald der Kopfbereich etwas zeigt
- ☑ Medienverwaltung (21.12.): Shop gestalten → Medien listet die Bilder aus `theme` und `content` mit Verwendung (veröffentlicht, Entwurf, Versionen, Seiten/Beiträge, Newsletter – `mediaUsage`, Suche nach dem Pfad), Filter Alle/Ungenutzt/Verwendet, einzeln oder alle ungenutzten löschen (im Server neu geprüft, Uploads jünger als 24 h bleiben)
  **Done:** ☑ lokal: Landingpage „Adventskalender“ mit Banner und Textblock angelegt – als Entwurf 404, im Editor sichtbar, nach Veröffentlichen von Seite und Design live. ☐ im Menü (Menü-Editor, Phase N) und Abnahme im Browser.

### Sprint W4 – Abschnitte aus einem Shop-Layout (6–8 Tage)

- ☑ Abschnitte nach der ersten Liste (SEITEN-BAUKASTEN.md): Banner mit Badge,
  Logo-Leiste, Aktionsbanner, Akkordeon/FAQ, Schritte, Boxen-Kacheln, Artikel-Auswahl als Slider,
  Produkt-Showcase, Bild mit Text, Wort-Wechsler, Kundenstimmen – je Registry, Renderer, Anker in
  `CSS_ANCHORS`, Tests (09.12.)
- ☑ Newsletter (11.12., [NEWSLETTER.md](NEWSLETTER.md); Len: Abonnenten in wawisys selbst): Anmeldung mit Double-Opt-in, Bestätigen und Abmelden per Knopf, Nachweis (Text, Zeitpunkte, IP), unbestätigte nach 30 Tagen gelöscht; Kunden → Newsletter mit Liste, Export und Baustein für die Datenschutzerklärung; Abschnitt `newsletter`. Schritt 2 (11.12.): Newsletter schreiben, Testmail, an alle Angemeldeten senden (Empfänger beim Start festgehalten, Worker in Portionen mit Drosselung `NEWSLETTER_PER_MINUTE` für alle Firmen, optional eigener SMTP `NEWSLETTER_SMTP_*`), Stoppen, Auswertung ohne Zählpixel; `List-Unsubscribe` mit One-Click (RFC 8058); Recht `newsletter:send`
- ☑ Seiten direkt hinter der Domain (12.12., Len): Inhaltsseiten und Landingpages unter `/<slug>` statt `/seite/<slug>` (`contentPath`), damit Adressen aus einem Umzug gleich bleiben; `/seite/…` leitet dauerhaft weiter; Namen, die der Shop selbst braucht (`RESERVED_ROOT_PATHS`, Test gegen die Routen), bleiben unter `/seite/`; Seitenadressen bis 80 statt 40 Zeichen, der Abgleich ersetzt früher gekürzte Adressen
- ☑ Sammel-Aktionen (12.12., Len: Shops mit hunderten Seiten und tausenden Artikeln): Content – ausgewählte Seiten und Beiträge veröffentlichen oder zurück in den Entwurf, „Alle Entwürfe“, Rechtsseiten aus dem Umzug übersprungen (`setContentStatus`); Artikel – ausgewählte oder alle Treffer des aktuellen Filters aktivieren/deaktivieren (`setProductsActive`); Leiste `BulkBar` mit Rückfrage
- ☑ PayPal und Stripe als Zahlarten (12.12., Len: Händler ohne Mollie): eigene Zugangsdaten des Händlers unter Einstellungen → Zahlung (PayPal: REST-App, Sandbox/Live; Stripe: Secret Key), Testzugang im Entwurf, Live-Zugang im geöffneten Shop, zählt in „Shop eröffnen“. Kasse leitet zu PayPal bzw. Stripe Checkout, Rückkehr fragt den Status selbst ab (PayPal zieht dabei ein), Abbruch stellt den Korb wieder her. Worker gleicht offene Zahlungen alle 5 Min. ab (Migration 0097), Storno erstattet automatisch. Ohne SDK, ohne Webhooks; nicht für Abos (Mandat nur über Mollie)
- ☐ Figma-Seitenlayout zerlegen, Optik der Abschnitte anpassen, fehlende Tokens über den G5-Import
- ☑ 360/1280 px ohne Überlauf im Browser geprüft (11.12.): alle 16 Abschnitte mit langen Wörtern und vollen Blöcken; behoben: Wort-Wechsler trennt lange Wörter, „Alle ansehen“ bricht um und hat 44 px, waagerecht scrollende Listen ohne Links (Vorteile, Kundenstimmen) per Tastatur erreichbar; axe ohne Fund in den Abschnitten
- ☐ Startseite des Vorbild-Shops im Editor nachgebaut
  **Done:** Startseite des Vorbild-Shops im Editor gebaut, Lighthouse mobil ≥ 95, Barrierefreiheit 100; derselbe Abschnitt in einem anderen Shop mit dessen Farben.

### Sprint W5 – Claude, Doku, Weitergabe (1–2 Tage)

- ☑ `wawisys_design_read` kennt Registry, Seiten und Kategorien; neues Werkzeug
  `wawisys_page_draft` (Vorlagen und neue Landingpages im Entwurf); Leitfaden ergänzt;
  `wawisys_design_draft` sagt, wenn alte Startseiten-Felder nicht mehr wirken (09.12.)
- ☑ Hilfe im Admin („Seiten gestalten“), Anleitung „Neuen Abschnitt bauen“ in SEITEN-BAUKASTEN.md
- ☐ Pull Request an `wawisys/wawisys` (Text liegt bereit, braucht Zugriff aufs Repo)
  **Done:** Claude baut über MCP eine Landingpage im Entwurf, der Inhaber veröffentlicht im Admin.
  Lokal geprüft am 09.12. (Landingpage mit Banner, Boxen, FAQ über den MCP-Endpunkt; im Editor
  sichtbar, live erst nach Veröffentlichen).

### Sprint W6 – Nur lieferbare Artikel ☑ (Len, 30.12.: „Schalter ‚nur lieferbare‘“, Anlass: Markenseiten von Roboteile zeigten nur ausverkaufte Teile)

- ☑ „Artikel-Auswahl“: Schalter „Nur lieferbare Artikel“ (Standard aus, alte Abschnitte bleiben gleich). Neueste und Kategorie fragen nur Artikel mit Bestand ab und füllen auf; eigene Auswahl lässt Ausverkaufte weg und behält die Reihenfolge
- ☑ Tests: Abschnitt (Standard, alte Daten), Browsertest `e2e/nur-lieferbare.spec.ts`
  **Done:** Auf einer Markenseite von Roboteile einschalten, veröffentlichen – keine „ausverkauft“-Kacheln mehr (Len)

### Sprint W7 – Artikelliste mit Filtern ☑ (Len, 30.12.: „es sollen alle artikel bei den markenseiten erscheinen … modell und bauteile bitte als Filter darstellen über den produkten“)

- ☑ Neuer Abschnitt „Artikelliste mit Filtern“ (`product-list`): alle Artikel mit einer Option (z. B. Marke = Bosch) oder aus einer Kategorie, darüber Filter nach Gerätemodell und Kategorie mit Anzahl, Sortieren und Blättern
- ☑ Modelle kommen aus „Passt zu Modellen“; mit Marke nur Einträge, die damit beginnen – Typnummern bleiben draußen.
- ☑ Filter sind zwei Auswahlfelder über den Artikeln; die Auswahl steht in der Adresse (`?modell=…&teil=…`)
- ☑ Tests: Bezeichnungen und Anzahl, Datenbank, Browsertest `e2e/artikelliste.spec.ts`
  **Done:** Markenseite öffnen, Modell und Bauteil wählen – nur passende Artikel bleiben (Len)

### Sprint W8 – Medienbibliothek ☑ (Len, 30.12.: „Volle Bibliothek“ – eigener Menüpunkt, Hochladen, Alt-Text, Suche, Artikelbilder)

- ☑ Eigener Menüpunkt „Medien“ (`/medien`, auf dem Handy unter „Einstellungen“); die alte Adresse unter „Shop gestalten“ leitet weiter
- ☑ Hochladen per Ziehen oder Auswahl, mehrere auf einmal (je Bild bis 3 MB); Name und Maße in `media_assets` (Migration 0144, RLS)
- ☑ Alt-Text je Bild – für Medien in `media_assets`, für Artikelbilder in `product_images`; der Shop gibt ihn an Banner, Aktionsbanner und „Bild mit Text“ aus
- ☑ Suche (Name, Alt-Text, Artikel), Filter nach Art und Verwendung, Artikelbilder mit Link zum Artikel
- ☑ Hochgeladene Bilder im Shop-Editor wählbar und für Claude (`wawisys_design_images`, Kennung `medien-…`)
- ☑ Tests: `media.db.test.ts` (Bibliothek, RLS), `media-library.test.ts`, Browsertest `e2e/medien.spec.ts`
  **Done:** Headerbilder für Roboteile unter „Medien“ hochladen, Alt-Text eintragen, im Editor bzw. per Claude als Banner setzen (Len)

### Sprint W9 – Kontaktformular ☑ (Len, 31.12.: „Landingpage Showroom und Kontaktformular für Anfragen“, Anlass: Showroom für humanoide Roboter bei Roboteile)

- ☑ Neuer Abschnitt „Kontaktformular“ (`contact-form`): Name, E-Mail, optionale Themenauswahl, Nachricht; Mail an die Adresse im Firmenprofil, „Antworten“ geht an den Kunden
- ☑ Kein eigener Datensatz und keine Migration: Die Angaben stehen nur im Mail-Job und werden nach dem Versand entfernt
- ☑ Schutz: verstecktes Feld, höchstens 10 Anfragen je IP und 5 je Adresse und Stunde, keine Mail an den Absender
- ☑ Tests: `sections.test.ts`, `contact.db.test.ts`
  **Done:** Testanfrage über eine Showroom-Seite von Roboteile kommt im Postfach an (Len)

## Phase P – Funktionen nach dem Wechsel (Phase 2 aus dem Konzept)

### Sprint P1 – Versandetiketten ☑ (Len, 26.10.; Plan freigegeben 03.11.)

Schritt 1 ☑ (03.11., ENTSCHEIDUNGEN.md Punkt 90): Sendcloud verbinden, Absender, Etikettformat, Gewichte, Versandart je Zone · Schritt 2 ☑ (03.11., Punkt 91): Etikett aus der Bestellung · Schritt 3 ☑ (03.11., Punkt 92): Sammeletiketten, Zustellstatus

- ☑ Sendcloud zuerst (ein Konto für DHL, DPD, Hermes, GLS, UPS; Zugang je Händler), DHL direkt später
- ☑ Etikett aus der Bestellung erzeugen (Gewicht, Paketart), PDF drucken, Sendungsnummer und Versanddienst übernehmen, Versandmail wie bisher
  **Done:** Bestellung → Etikett-PDF → versendet mit Sendungsnummer in einem Ablauf.

### Sprint P1b – DHL direkt (Len, 03.11.; Plan freigegeben 04.11.)

Schritt 1 ☑ (04.11., ENTSCHEIDUNGEN.md Punkt 93): Zugang, Abrechnungsnummern, Absender, Testmodus, Versandart je Zone · Schritt 2 ☑ (04.11., Punkt 94): Etiketten (Bestellung, Sammeletiketten, Storno) · Schritt 3 ☑ (04.11., Punkt 96): Zustellstatus über die DHL-Sendungsverfolgung
**Done:** Mit Lens Geschäftskundenkonto ein echtes DHL-Paket-Etikett aus einer Bestellung.

### Sprint B – Betreiber-Bereich (Len, 04.11.; Plan freigegeben 04.11.)

☑ B1 Übersicht (Kennzahlen, Firmen mit Inhaber-Kontakt, Personen, Protokoll) · ☑ B2 Firma/Person
sperren und entsperren (Shop 503, Admin-Hinweis, Schlüssel/Claude/Abo-Planer ruhen, Mail an den
Inhaber) · ☑ B3 löschen nach den Aufbewahrungsregeln (04.11., ENTSCHEIDUNGEN.md Punkt 97)
**Done:** Len sperrt und entsperrt unter app.wawisys.com/betrieb eine Testfirma.
☑ B4 Firma als „intern“ führen (kostenlos, ohne Abo und Grenzen) und zurück, mit Grund im
Protokoll; nicht bei laufendem Abo (Len, 12.12., für xxl-adventskalender; Migration 0096)

### Sprint P2 – Rabattcodes (Len, 26.10.; Plan freigegeben 01.11.)

Schritt 1 (01.11., ENTSCHEIDUNGEN.md Punkt 80): ein Code je Bestellung, zusätzlich zu anderen Rabatten.

- ☑ Codes mit Prozent/Betrag/Gratisversand, Mindestbestellwert, Zeitraum, Nutzungen gesamt/je Kunde, nur erste Bestellung; Kunden → Rabattcodes, Recht `discounts:write`
- ☑ Eingabe im Warenkorb und in der Kasse, Link `?rabatt=CODE`; Rabatt in Bestellung, Mail, Statusseite, Rechnung (Steuer je Satz anteilig) und Storno richtig verrechnet; Grenzen halten auch bei gleichzeitigen Bestellungen
- ☑ Schritt 2 (01.11., ENTSCHEIDUNGEN.md Punkt 81): Prozent-Codes für Abo-Folgelieferungen (n Lieferungen oder jede), Code und Rabatt im Webhook `order.created` und in `wawisys_list_orders`, Rabattsumme im Umsatzbericht (REST-API für Bestellungen gibt es noch nicht)
  **Done:** Code „WILLKOMMEN10“ im Demo-Shop, Rechnung zeigt den Rabatt korrekt. ☑ lokal (Browser und DB-Tests)

### Danach

DATEV-Export und E-Rechnung → Phase H. Marktplätze. (Section-Editor → Phase W.)

## Phase H – Buchhaltung: E-Rechnung und DATEV (Len, 21.12.)

Abgleich mit weclapp/plentyONE (Protokoll 21.12.): Der MVP steht, für die Buchhaltung fehlen
E-Rechnung und DATEV-Export. Die E-Rechnung wird im B2B schrittweise Pflicht (Empfang seit 2025,
Versand ab 2027/2028), den DATEV-Export fragt jeder Steuerberater zuerst. Grundlage sind die
eingefrorenen Rechnungsdaten (`InvoiceData`, schon nach EN 16931 aufgebaut) – PDF, XML und
Buchungen zeigen dieselben Beträge.

### Sprint H1 – E-Rechnung (ZUGFeRD und XRechnung)

- ☑ XML nach EN 16931 im Format CII aus `InvoiceData`: Verkäufer, Käufer, Lieferadresse,
  Positionen netto, Versand als Zuschlag und Rabattcode als Abschlag je Steuersatz,
  Steueraufschlüsselung genau wie auf der PDF (BR-CO-17 erlaubt ±1 € je Satz; Rundungsrest in
  der größten Position), bezahlt/offen, Zahlungsart (Überweisung mit IBAN, Online-Zahlung),
  Kleinunternehmer als Steuerkategorie E mit Hinweis auf § 19 UStG
- ☑ ZUGFeRD 2.3 / Factur-X, Profil EN 16931: neue Rechnungen als PDF/A-3 mit eingebetteter
  `factur-x.xml` (eingebettete Schrift, sRGB-Ausgabeprofil, XMP-Metadaten). Gespeicherte PDFs
  bleiben, wie sie verschickt wurden
- ☑ XRechnung 3.0 (CII) als eigene XML-Datei zum Herunterladen in der Bestellung, auch für ältere
  Rechnungen; Hinweis, wenn im Firmenprofil Telefon oder E-Mail fehlen (Pflicht in XRechnung)
- ☑ Prüfung mit dem offiziellen KoSIT-Validator (XRechnung 3.0) und Mustang (ZUGFeRD, PDF/A)
  lokal im Container; Unit-Tests für Beträge, Steuerkategorien und Sonderfälle. KoSIT 1.6.3 mit
  Konfiguration 2026-08-31: sechs Beispiele (mehrere Sätze mit Rabatt und Versand, Vorkasse,
  Kleinunternehmer; je XRechnung und EN 16931) gültig ohne Warnung (21.12.). Statt Mustang
  veraPDF 1.31 (Referenz für PDF/A): Rechnungs-PDF konform zu PDF/A-3b, 146 Regeln, 0 Fehler
  **Done:** Rechnung einer Testbestellung mit Rabatt, Versand und zwei Steuersätzen besteht
  KoSIT und Mustang; die PDF sieht aus wie bisher.

### Sprint H2 – DATEV-Export

- ☑ Einstellungen → Buchhaltung (Recht `settings:write`): Berater- und Mandantennummer,
  Kontenrahmen SKR03/SKR04, Sachkontenlänge, Beginn des Wirtschaftsjahres, Debitor
  (Sammeldebitor oder Kundennummer ab 10001), Erlöskonten je Steuersatz mit Vorschlag
  (SKR03 8400/8300, Kleinunternehmer 8195; SKR04 4400/4300/4185) – eigene Tabelle mit RLS
- ☑ Export „DATEV-Buchungsstapel“ (EXTF, Version 700, Kategorie 21) für einen Zeitraum: je
  Rechnung und Steuersatz eine Buchung Debitor an Erlöskonto, Belegfeld 1 = Rechnungsnummer,
  Belegdatum, Buchungstext; Windows-1252, Recht `reports:read`
- ☑ Dazu alle Rechnungs-PDFs des Zeitraums als ZIP für den Steuerberater
- ☑ Unit-Tests für Kopfzeile, Spalten, Beträge, Zeichensatz; DB-Test für RLS der Einstellungen
  **Done:** Export eines Monats mit Rechnungen zu 19 % und 7 % lässt sich in DATEV
  Rechnungswesen (bzw. beim Steuerberater) ohne Fehler einlesen.
  Stand 21.12.: umgesetzt unter Einstellungen → „Buchhaltung (DATEV)“, mit E2E-Abnahme
  (`e2e/buchhaltung.spec.ts`). Offen ist nur der Import in DATEV selbst (Steuerberater). Erstattungen
  und Stornos stehen nicht im Stapel; der Steuerberater bucht sie über die Zahlungen.

## Phase I – Archiv aus weclapp und plentyONE (Len, 21.12.)

Wer umzieht, braucht seine alten Aufträge und Rechnungen weiter: für Rückfragen und Reklamationen,
die Kundenhistorie und die Aufbewahrung (Rechnungen 8 Jahre, § 147 AO). Das Archiv ist nur zum
Lesen und getrennt vom laufenden Geschäft: Es zählt nicht in Umsatz, Bestand, Rechnungsnummern
und DATEV-Export, die alten Rechnungen sind im alten System schon gebucht.

### Sprint I1 – Archiv in wawisys (unabhängig von der Quelle)

- ☑ Tabelle für archivierte Belege mit RLS: Auftrag, Rechnung, Gutschrift; Quelle und
  Fremd-ID (erneuter Import aktualisiert statt doppelt), Nummer, Datum, Status, Käufer und
  Adressen, Positionen, Beträge brutto/netto/Steuer je Satz, Original-PDF im Speicher
- ☑ Zuordnung zu den beim Umzug übernommenen Kunden (Fremd-ID, sonst E-Mail)
- ☑ Bestellungen → Reiter „Archiv“: Suche nach Nummer, Name, E-Mail; Detail mit Positionen und
  Original-PDF; in der Kundenansicht „Frühere Bestellungen“ (`orders:read`)
- ☑ Firma löschen: Hinweis, dass das Archiv mitgelöscht wird (Aufbewahrung liegt beim Händler)
- ☑ Tests: RLS, Wiederholung ohne Dubletten, Zuordnung, Suche

### Sprint I2 – weclapp

- ☑ Aufträge (`salesOrder`) und Rechnungen/Gutschriften (`salesInvoice`) mit PDF über die
  REST-API v2, Zeitraum wählbar; im Umzug als eigener Schritt „Aufträge und Rechnungen als
  Archiv“ (Hintergrund-Job mit Fortschritt, Bericht)
- ☐ **Beim ersten echten Umzug abgleichen:** Felder, Statuswerte und PDF-Endpunkt sind in der
  öffentlichen Doku nicht lesbar (die Referenz wird erst im Browser erzeugt) – gebaut nach bestem
  Wissen, getestet gegen einen Nachbau (Unit-Tests, `e2e/archiv.spec.ts`)

### Sprint I3 – plentyONE

- ☑ Aufträge (`/rest/orders` mit Positionen, Adressen, Beträgen), Rechnungen und Gutschriften
  als Dokumente mit PDF; sonst wie I2
- ☐ **Beim ersten echten Umzug abgleichen:** wie I2, die REST-Referenz ist ebenfalls nicht
  abrufbar (Auftrags- und Dokumenttypen, Adressrollen, Download-Endpunkt)

## Phase J – Sets und Stücklisten (Len, 21.12.)

Ein Set (Verkaufsstückliste) ist ein Artikel mit eigenem Preis, aber ohne eigenen Bestand: Es ist
so oft lieferbar, wie alle Inhalte reichen, und verkauft werden die Inhalte. Technisch wie die
Abo-Box mit festem Inhalt (packBox/bookBox), aber einzeln kaufbar.

### Sprint J1 – Sets

- ☑ Tabelle `set_components` (Inhalt je Set-Variante mit Menge) mit RLS, `products.is_set`
- ☑ Bestand aus den Inhalten in Shop, Warenkorb, Kasse, Feed, REST-API und Claude; Verkauf,
  Storno und Abo-Lieferungen buchen die Inhalte; keine Buchung auf das Set selbst
- ☑ Regeln: Set ohne Varianten (seit J3 mit), mit Versand, keine Box; keine Sets oder Boxen im Set; ein Inhalt
  lässt sich nicht löschen, solange ein Set ihn enthält; Sets nicht in Lagerliste und Warnliste
- ☑ Artikel → „Set (Stückliste)“: Schalter und Inhalt; Bestandskarte zeigt Inhalt und lieferbare
  Menge; „Set“ in der Artikelliste; im Shop „Im Set enthalten“
- ☑ Tests: DB (Bestand, Kauf/Storno, Regeln, Umzug per SKU), Browsertest `e2e/sets.spec.ts`

### Sprint J2 – Sets beim Umzug

- ☑ Billbee (Typ Stückliste mit `BillOfMaterial`), plentyONE (Bundle-Variation mit
  `variationBundles`; Bundle-Bestandteile sind normale Ware), weclapp (`SALES_BILL_OF_MATERIAL`)
  werden Sets; Inhalt am Ende des Imports über die Quell-IDs zugeordnet, Bericht nennt Sets
- ☐ **Beim ersten echten Umzug abgleichen:** Feldnamen der weclapp-Stückliste
  (`salesBillOfMaterialItems`, sonst `billOfMaterialItems`) und plentyONE `variationBundles`
  sind nicht gegen die echte API geprüft

### Sprint J3 – Sets mit Varianten ☑ (Len, 27.12.: „Eigene Liste je Variante“, „Nicht bestellbar, Hinweis“)

- ☑ Ein Set darf Optionen haben; jede Set-Variante hat ihren eigenen Inhalt (`set_components`
  hing schon an der Set-Variante, keine Migration). `saveSet` nimmt den Inhalt je Variante, eine
  Liste nur bei einem Artikel ohne Varianten (Umzug per SKU unverändert)
- ☑ Umstellen zum Set: eigener Bestand jeder Variante muss 0 sein; neue Varianten eines Sets
  starten leer
- ☑ Admin: Inhaltsliste je Variante mit „Inhalt von … übernehmen“, Bestandskarte je Variante mit
  lieferbarer Menge und Hinweis „XL: noch kein Inhalt“; Variante ohne Inhalt nicht bestellbar
- ☑ Shop: „Im Set enthalten“ zeigt den Inhalt der gewählten Variante
- ☑ Tests: DB (Inhalt je Variante, Bestand, Kauf, Regeln), Browsertest `e2e/sets.spec.ts`

### Sprint J4 – Fertigung (vorproduzierte Sets) ☑ (Len, 28.12.: „Schalter am Set“, „Nur Fertigbestand“, „Charge, MHD vorbefüllt“, „Ja, Zerlegen“)

- ☑ `products.assembled` (nie zugleich `is_set`): Der Set-Inhalt ist das Rezept, der Artikel hat
  eigenen Bestand und wird wie normale Ware verkauft (Shop, Kasse, Feed, Lagerliste, Warnliste).
  Am Artikel unter „Set (Stückliste)“ „Aus den Inhalten“ oder „Vorproduziert (eigener Bestand)“;
  zurück zum Set nur mit Bestand 0
- ☑ Tabelle `productions` (Migration 0134, RLS, nur anhängen), Journal-Grund `production`,
  `stock_movements.production_id`
- ☑ Fertigen im Lagerjournal: Rezept mit verkäuflichem Bestand je Lager, „reicht für …“; bucht
  die Inhalte nach MHD ab (nur verkäufliche Chargen) und die Fertigware ein – alles oder nichts.
  Bei Chargenpflicht Charge (Vorschlag F + Datum) und MHD (vorbefüllt mit dem frühesten der
  Inhalte, Hinweis bei späterem MHD)
- ☑ Zerlegen je Fertigung (höchstens der Rest): Fertigware aus ihrer Charge ab, Inhalte in die
  Chargen zurück, aus denen sie kamen
- ☑ Einkauf: Vorproduziertes nicht im Bestellvorschlag und ohne Lieferant; Verbrauch der Inhalte
  in der Fertigung zählt als Bedarf (abzüglich Zerlegtem). EK und Lagerwert aus den Inhalten
- ☑ Shop zeigt „Im Set enthalten“; MHD-Angebote gehen (eigene Chargen)
- ☑ Tests: DB `production.db.test.ts`, Browsertest `e2e/fertigung.spec.ts`; Blog
  „Sets vorproduzieren“

### Später

- ~~Fertigung (Stückliste mit eigenem Bestand): Inhalte zu fertigen Sets zusammenbauen und
  einbuchen~~ – Sprint J4
- ~~Sets mit Varianten (z. B. Set in Größe S/M/L)~~ – Sprint J3

## Phase K – Einkauf (21.12.)

Ware beim Lieferanten nachbestellen und den Wareneingang gegen die Bestellung buchen. Bestellt
wird seit K2 direkt aus wawisys (Mail mit PDF, Antworten an die Firma) oder weiter aus dem
eigenen Postfach (mailto mit fertigem Text).

### Sprint K1 – Lieferanten, Bestellvorschlag, Bestellung, Wareneingang

- ☑ Tabellen `suppliers`, `supplier_items` (Artikelnummer und EK netto je Lieferant, Mindestmenge,
  ein Hauptlieferant je Variante), `purchase_orders` (EK-1001 …, Entwurf → bestellt → teilweise
  geliefert → erledigt bzw. storniert), `purchase_order_lines`, alle mit RLS;
  `variants.target_stock` („Auffüllen bis“)
- ☑ Bestellvorschlag: am oder unter dem Mindestbestand, Menge bis zum Zielbestand (sonst doppelter
  Mindestbestand) abzüglich schon bestellter Ware, mindestens die Mindestmenge; je
  Hauptlieferant ein Entwurf mit einem Klick; Sets und nicht versendete Artikel nie
- ☑ Bestellung: Positionen mit Artikelnummer und EK als Schnappschuss, im Entwurf änderbar;
  „Per E-Mail bestellen“, erwartetes Datum aus der Lieferzeit; stornieren bzw. Rest abschreiben
- ☑ Wareneingang je Position (Teil- und Überlieferung) bucht „Wareneingang EK-…“ ins gewählte Lager
- ☑ Rechte `purchasing:read` (Lager, Buchhaltung) und `purchasing:write` (Inhaber, Verwaltung);
  Wareneingang mit „Bestand buchen“. Menü „Einkauf“, auf dem Handy Reiter unter Artikel;
  Lagerseite des Artikels mit Karte „Einkauf“
- ☑ Tests: DB (Vorschlagsmenge, Ablauf bis Wareneingang, Regeln, RLS), Browsertest
  `e2e/einkauf.spec.ts`

### Sprint K2 – Einkauf ausbauen ☑ (25.12., Len: „ja“)

- ☑ Bestellung als PDF (`/einkauf/[id]/pdf`): Lieferant mit Anschrift (neue Felder, freiwillig),
  Kundennummer, Liefertermin, Lieferanschrift (Ziel-Lager, sonst Firma), Artikelnummer dort und
  eigene, Menge, EK und Summe netto – Preise je Bestellung abschaltbar (`show_prices`)
- ☑ „An Lieferanten senden“: Mail mit PDF von der wawisys-Adresse im Namen der Firma, Antwort an
  und Kopie an die Firmenadresse; Entwurf wird damit bestellt, `sent_at`/`sent_to` festgehalten,
  erneut senden geht; „Aus eigenem Postfach bestellen“ bleibt
- ☑ EK je Bestellposition (`order_items.unit_cost`, Trigger `order_items_cost`, Migration 0114):
  Hauptlieferant, sonst letzter Wareneingang, sonst günstigster Lieferant; Sets und Abo-Boxen als
  Summe der Inhalte; alte Positionen einmalig mit dem EK vom Tag der Migration (`cost_estimated`)
- ☑ Bestellungen → Auswertung (Rechte `reports:read` und `purchasing:read`): Umsatz netto,
  Wareneinsatz, Rohertrag, Marge für 7/30/90 Tage oder frei, Vergleich zum Zeitraum davor, Artikel
  nach Rohertrag, Liste „Verkauft ohne Einkaufspreis“; Rücksendungen und Rabatte abgezogen;
  Dashboard-Kachel „Rohertrag 30 Tage“; `wawisys_sales_report` nennt den Rohertrag
- ☑ Statt Wareneingangsbuchungen im DATEV-Export (Len, 25.12.: doppelt gebucht, die Rechnung des
  Lieferanten fehlt): Einkauf → Lagerwert zum Stichtag aus dem Lagerjournal × EK netto, als CSV und
  PDF, verlinkt unter Einstellungen → Buchhaltung
- ☑ Tests: Regeln, DB (`margin.db.test.ts`: EK-Quellen, Set, Box, RLS, Rücksendung, Testbestellung,
  Stichtag, Senden), PDF/CSV, Browsertest `e2e/einkauf.spec.ts` (PDF, Versand mit Anhang in
  Mailpit, Lagerwert, Auswertung)

### Sprint K3 – Bestellvorschlag aus Abverkauf und Abo ☑ (Len, 26.12.: Reichweite einstellbar, Standard 4 Wochen; 90 Tage; alle mit Verkauf oder Abo; größerer Wert gewinnt)

- ☑ Bedarf je Variante: Abverkauf der letzten 90 Tage (Lagerjournal „Verkauf“ minus „Storno“, ohne Abo-Positionen – die kommen aus der Prognose; neue Artikel ab der ersten Buchung, mindestens 14 Tage) plus vorausgerechnete Abo-Lieferungen (`subscriptionNeeds`, wie die Bestandsprognose). Inhalte von Sets und Abo-Boxen zählen als Abverkauf, Sets und Boxen selbst nie
- ☑ Vorschlag, sobald Bestand + Bestelltes ≤ Mindestbestand + Bedarf bis zum Eintreffen (Lieferzeit des Hauptlieferanten, ohne Angabe 0); Menge bis Mindestbestand + Bedarf über Lieferzeit + Reichweite, mindestens „Auffüllen bis“, mindestens die Mindestmenge. Ohne Bedarf gilt die Regel aus K1 (`reorder-rules.ts`)
- ☑ Reichweite 2/4/8/12 Wochen je Firma (`purchase_settings`, Migration 0118, RLS), oben im Bestellvorschlag; Recht `purchasing:write`
- ☑ Jede Zeile nennt Verkauft in n Tagen, pro Woche, Abos, Lieferzeit und Bedarf; Hilfe, Beitrag zu Einkauf aktualisiert
- ☑ Tests: Regeln (`reorder-rules.test.ts`), DB (`reorder.db.test.ts`: Abverkauf ohne Abo-Verkauf, Abo-Lieferungen in Lieferzeit und Reichweite, Einstellung je Firma, Bestelltes abgezogen), K1-Tests unverändert grün, Browsertest `e2e/einkauf.spec.ts` (Reichweite)
- Später: ~~Saison und Trend (z. B. Vorjahr)~~ – Sprint K7, Reichweite je Artikel, Inhalte kuratierter Abo-Boxen aus dem Monatsplan vorausrechnen
  **Done:** Espresso mit 45 Einzelverkäufen in 90 Tagen, einem Abo (2 alle 4 Wochen), 3 auf Lager, Lieferzeit 14 Tage, Reichweite 4 Wochen → Vorschlag 20 (Bedarf 23); mit 8 Wochen 36. ☑ im DB-Test

### Sprint K4 – Lagerwert mit dem EK zum Stichtag ☑ (Len, 26.12.: „EK, der am Stichtag galt“, „Wareneingang, sonst heute“)

- ☑ Preishistorie `supplier_price_history` (Migration 0120, RLS, nur anlegen): ein aufgeschobener Trigger an `supplier_items` hält am Ende der Transaktion EK und Hauptlieferant fest, wenn sie sich geändert haben (auch Löschen); Anfang der Historie = Stand bei der Migration
- ☑ `variant_unit_cost_at(variant, zeitpunkt)`: dieselbe Reihenfolge wie heute (Hauptlieferant, letzter Wareneingang bis dahin, günstigster Lieferant) zum Stand des Zeitpunkts; Sets aus ihren Inhalten. Vor dem Anfang der Historie: letzter Wareneingang davor, sonst frühester bekannter Preis – „geschätzt“
- ☑ Einkauf → Lagerwert bewertet mit dem EK zum Ende des Stichtags (Berliner Zeit); Kachel, Spalte und PDF-Hinweis „geschätzt“, CSV-Spalte „EK geschätzt“
- ☑ Tests: DB (`margin.db.test.ts`: Preis je Stichtag, keine Zwischenstände, Löschen, geschätzt aus Wareneingang und frühestem Preis, unveränderlich, RLS), CSV/PDF
  **Done:** EK 4 € am 01.12., 5 € ab 10.01. → Lagerwert 31.12. mit 4 €, 10.01. mit 5 €; Stichtag vor der Historie mit Wareneingang 3,50 € → 3,50 € „geschätzt“. ☑ im DB-Test

### Sprint K5 – Lieferanten im Artikel-Import ☑ (Len, 26.12.: „Spalten im Artikel-Import“, „automatisch anlegen“, „überschreiben“)

- ☑ Neue Spalten im Artikel-Import: Lieferant, Lieferanten-Art.-Nr., EK netto (bis 4 Nachkommastellen, auf Cent gerundet), Mindestbestellmenge, Hauptlieferant; übliche Spaltennamen werden erkannt
- ☑ Fehlende Lieferanten werden per Name angelegt (ohne Groß/klein), der Probelauf nennt sie, das Ergebnis zählt sie. Vorhandene Einkaufsdaten werden überschrieben, leere Zellen lassen den alten Wert; EK ohne Lieferant ist ein Zeilenfehler. Die Preishistorie (K4) hält die Änderungen fest
- ☑ Rechte: Lieferanten-Spalten nur mit `purchasing:write` (Artikel-Import braucht weiter `products:write`)
- ☑ Tests: Regeln (`build.test.ts`: Spalten, Prüfung, EK-Rundung), DB (`import.db.test.ts`: anlegen, zuordnen, überschreiben, Hauptlieferant wechseln), Browsertest `e2e/artikel-import.spec.ts`
  **Done:** CSV mit Lieferant „Röstwerk“ und EK 4,50 → Probelauf nennt den neuen Lieferanten, nach dem Import steht der Artikel mit 4,50 € beim Lieferanten. ☑ im Browsertest

### Sprint K6 – Lieferanten per Datei ☑ (Len, 26.12.: „Einkauf → Lieferanten“, „gefüllte Zellen überschreiben“, „Zeile auslassen, Rest importieren“)

- ☑ Einkauf → Lieferanten → „Importieren“: CSV/XLSX (bis 2 MB, 5.000 Zeilen) wählen, Spalten zuordnen (deutsche und englische Spaltennamen werden erkannt), Probelauf, übernehmen. Die Datei wird nicht gespeichert, sie kommt bei jedem Schritt mit
- ☑ Felder: Name (Pflicht), Ansprechpartner, E-Mail, Telefon, Kundennummer, Anschrift, Land (Code oder Name), Lieferzeit („14“ oder „14 Tage“), Notizen, Aktiv (ja/nein)
- ☑ Vorhandene per Name (ohne Groß/klein) ergänzen: gefüllte Zellen ersetzen, leere lassen den alten Wert; der Name bleibt in der bisherigen Schreibweise
- ☑ Zeilen mit Fehlern (Mail, Land, Lieferzeit, Länge, doppelter Name in der Datei) werden ausgelassen und mit Zeile und Grund genannt
- ☑ Rechte: `purchasing:write`
- ☑ Tests: Regeln (`suppliers.test.ts`), DB (`import.db.test.ts`: anlegen, ergänzen, RLS), Browsertest `e2e/lieferanten-import.spec.ts`
  **Done:** Datei mit „Mühle“ und einer kaputten Mail → Probelauf nennt „Mühle“ neu und Zeile 3 mit Grund; zweiter Import mit nur „Ort“ ändert den Ort, Mail und Lieferzeit bleiben. ☑ im Browsertest

### Sprint K7 – Saison aus dem Vorjahr im Bestellvorschlag ☑ (Len, 27.12.: „Saisonfaktor“, „mind. 10 Verkäufe im Vorjahr“, „Schalter oben, Standard an“)

- ☑ Saisonfaktor je Variante = Abverkauf vor einem Jahr im kommenden Zeitraum (Lieferzeit + Reichweite) je Tag ÷ Abverkauf vor einem Jahr in den 90 Tagen davor je Tag; der aktuelle Abverkauf wird damit multipliziert (Wachstum zählt mit). Abo-Positionen und Stornos wie in K3
- ☑ Nur mit vollem Vorjahr (erste Lagerbuchung vor mehr als 365 + 90 Tagen) und mindestens 10 Verkäufen im Vergleichszeitraum; begrenzt auf 0,5–3, auf eine Nachkommastelle gerundet (`seasonFactor` in `reorder-rules.ts`)
- ☑ Schalter „Saison aus dem Vorjahr berücksichtigen“ neben der Reichweite, je Firma (`purchase_settings.seasonal`, Migration 0121, Standard an); jede Zeile zeigt „Saison ×1,5“
- ☑ Tests: Regeln (`reorder-rules.test.ts`), DB (`reorder.db.test.ts`: Faktor aus dem Vorjahr, Schalter aus, ohne Vorjahr, zu wenig Verkäufe), Browsertest `e2e/einkauf.spec.ts` (Schalter)
  **Done:** Espresso wie in K3, vor einem Jahr 30 in 90 Tagen und 21 in den 42 Tagen danach → Faktor 1,5, Bedarf 34 statt 23, Vorschlag 31; Schalter aus → wieder 20. ☑ im DB-Test

### Später

- ~~Lieferanten-Import beim Umzug~~ – Sprint K5 (Spalten im Artikel-Import); ~~Stammdaten (Mail, Anschrift) per Datei~~ – Sprint K6
- ~~Bestellvorschlag aus Abverkauf und Abo-Prognose statt nur Mindestbestand~~ – Sprint K3
- ~~Lagerwert mit dem EK zum Stichtag statt dem von heute (braucht eine Preishistorie)~~ – Sprint K4

## Phase L – Lieferschein und Packliste (Len, 22.12.)

Was ins Paket gehört, ohne Preise: je Bestellung ein Lieferschein, für viele Bestellungen eine
Packliste zum Zusammensuchen. Sets und Abo-Boxen stehen mit ihrem Inhalt da (Momentaufnahme aus
der Bestellung), denn der wird gepackt.

### Sprint L1 – Lieferschein und Packliste

- ☑ Lieferschein (PDF, A4) in der Bestellung, sobald bezahlt: Lieferanschrift, Bestellnummer,
  Bestell- und Lieferdatum, Versanddienst und Sendungsnummer, Positionen mit Art.-Nr. und Menge,
  Set- und Box-Inhalt darunter, Teilezahl; bei Geschenken „Ein Geschenk von …“ mit dem Gruß.
  Positionen ohne Versand (Downloads, Einrichtungsgebühr) fehlen
- ☑ „Packen“ (Bestellungen, Recht „Bestellungen versenden“): bezahlte Bestellungen mit Versand,
  älteste zuerst, höchstens 50 angehakt; „Packliste drucken“ summiert alles, was aus dem Lager
  kommt (Sets und Boxen als Inhalt), sortiert nach Art.-Nr., mit Kästchen und den
  Bestellnummern, danach die Bestellungen zum Abhaken; „Lieferscheine drucken“ gibt alle in
  einem PDF
- ☑ Ohne neue Tabelle und ohne Nummernkreis: der Lieferschein trägt die Bestellnummer und wird
  jedes Mal aus der Bestellung erzeugt (kein Beleg, kein PDF/A)
- ☑ Tests: DB (Positionen, Inhalt, Summen, Filter, RLS), PDF (Inhalt, keine Preise, Folgeseiten),
  Browsertest `e2e/packen.spec.ts`

### Sprint L2 – Versand ausbauen ☑ (25.12., Len: „Rechnung mit der letzten Sendung“)

- ☑ Teillieferungen (nur Shop-Bestellungen; eBay und Amazon gehen als Ganzes): in der Bestellung
  „Teilweise versenden“ mit der offenen Menge je Position, Versanddienst und Sendungsnummer
  (vom Etikett vorgeschlagen). Tabellen `shipments` und `shipment_items` (Migration 0115, RLS,
  die App ändert Positionen nicht, nur die Sendungsnummer), `orders.partially_shipped_at`
- ☑ Der Status bleibt „bezahlt“, bis alles raus ist; dann wie bisher „versendet“ mit Rechnung,
  Zahlungsziel bei Kauf auf Rechnung, Bewertungsanfrage, Conversion und `order.shipped`. „Als
  versendet markieren“ nach Teilsendungen schickt den Rest als letzte Sendung
- ☑ Mail je Teilsendung mit Inhalt, Sendungsnummer und dem, was noch folgt; Webhook
  `order.partially_shipped`; die Mail zur letzten Sendung nennt deren Inhalt
- ☑ Kein Storno nach der ersten Teilsendung (Rest versenden, dann Rücksendung)
- ☑ Liste „Teilweise versendet“, Abzeichen, Ablauf mit den Teillieferungen, Abschnitt „Sendungen“
  mit Lieferschein je Sendung und Sendungsnummer nachtragen; die Statusseite im Shop zeigt alle
  Sendungen
- ☑ Lieferschein je Sendung (`?sendung=`) mit „Lieferschein – Teillieferung N“ und „Folgt noch …“;
  Lieferschein und Packliste unter „Packen“ zeigen nach Teilsendungen nur den Rest
- ☑ Einstellungen → Versand: „Lieferschein an die Versandmail hängen“ und „Lieferschein nach dem
  Versenden öffnen“, beide aus
- ☑ Tests: Regeln, DB (`shipments.db.test.ts`), PDF, Browsertest `e2e/teillieferung.spec.ts`

### Sprint L3 – Teilsendungen über Claude und Marktplätze, Etikett je Sendung ☑ (Len, 27.12.: „Alle drei“, „Jede Sendung sofort“, „SKU und Menge“, „Etikett, dann Teilsendung“)

- ☑ Teillieferungen auch für eBay und Amazon: der Abgleich meldet jede Sendung einzeln mit ihren
  Positionen und Mengen (eBay `shipping_fulfillment` je Sendung, Amazon `confirmShipment` mit
  `packageReferenceId` = Sendungsnummer); die letzte Sendung schließt die Meldung der Bestellung.
  Migration 0123: `shipments.channel_reported_at` (App darf nur diese Spalte zusätzlich ändern),
  `order_items.channel_line_id` (Position beim Marktplatz; ältere Bestellungen über die SKU)
- ☑ Amazon ohne Sendungsnummer: Hinweis in der Notiz je Sendung, Bestätigung in Seller Central
- ☑ Claude: `wawisys_update_order` mit `ship_partial` und `items` (SKU und Menge, verteilt auf
  offene Positionen); `wawisys_list_orders` zeigt bei zu versendenden Bestellungen `open_items`
- ☑ Etikett je Sendung: in „Teilweise versenden“ „Etikett für diese Sendung erstellen“ mit
  Versandart und Gewicht aus den Mengen; `shipping_labels.order_shipment_id` hängt das Etikett an
  die Sendung, danach ist ein neues Etikett möglich. Scheitert der Versand nach dem Kauf, bleibt
  das Etikett offen in der Bestellung. Nach Teilsendungen wiegt das Etikett der Bestellung nur
  den Rest
- ☑ Tests: DB (Meldung je Sendung, Zuordnung der Positionen, SKU-Verteilung, Etikett je Sendung),
  Browsertest `e2e/ebay.spec.ts` mit Teillieferung

### Später

- ~~Lagerplätze (Sortierung der Packliste nach Lagerplatz statt Art.-Nr.)~~ – Sprint M1
- ~~Teillieferungen mit eigenem Lieferschein je Sendung~~ – Sprint L2
- ~~Lieferschein beim Versand automatisch mitdrucken bzw. per Mail an den Kunden~~ – Sprint L2
- ~~Teilsendungen über Claude (MCP) und für Marktplätze; Etikett je Teilsendung~~ – Sprint L3

## Phase O – Mahnwesen (Len, 22.12.)

Bisher geht Ware erst nach der Zahlung raus; offen bleiben nur Vorkasse-Bestellungen, die nie
bezahlt werden. Len hat am 22.12. entschieden: erst Zahlungserinnerungen für Vorkasse (O1), danach
Kauf auf Rechnung mit echtem Mahnwesen (O2).

### Sprint O1 – Zahlungserinnerungen bei Vorkasse

- ☑ Einstellung unter Einstellungen → Zahlung („Vorkasse per Überweisung“), Standard aus:
  Erinnerung nach 7 Tagen, letzte nach 14, Storno nach 21 (letzte Erinnerung und Storno
  abschaltbar); Tabelle `payment_reminder_settings` mit RLS, an `orders` Anzahl und Zeitpunkt
- ☑ Stündlich im Worker über `payment_reminder_tenants()` (SECURITY DEFINER, nur Kennungen,
  gesperrte Firmen nicht): Mail mit Betrag, Bankverbindung und Verwendungszweck; die letzte nennt
  den Storno-Tag; danach Storno mit Bestand zurück, Mail an Kunden und Händler. Zwischen zwei
  Stufen mindestens der eingestellte Abstand – auch, wenn erst später eingeschaltet wird
- ☑ Nur offene Vorkasse-Bestellungen ohne Abo-Vertrag; Verlängerungen im Rechnungsmodus haben ihre
  eigene Erinnerung (S3). Ist die Zahlung beim Versand der Mail schon da, geht nichts raus
- ☑ Bestellung: „Zahlungserinnerung senden“ (Recht „Zahlung bestätigen“) – nächste Stufe, danach
  Wiederholung, die den Storno-Termin verschiebt; Stand („2× erinnert, Storno am …“) im Ablauf
- ☑ Tests: Regeln (Stufen, Abstände, Prüfung), DB (Ablauf bis Storno, Filter, von Hand, RLS),
  Browsertest `e2e/mahnung.spec.ts`

### Sprint O2 – Kauf auf Rechnung mit Mahnwesen

- ☑ Zahlart „Kauf auf Rechnung“ (Einstellungen → Zahlung, Standard aus; braucht eine IBAN) nur für
  freigegebene Kunden: Kunde → „Kauf auf Rechnung“ mit Zahlungsziel (leer = Standard 14 Tage) und
  Kreditlimit über alle offenen Rechnungen. Im Shop weist die Anmeldung per Mail-Link (wie im
  Kundenportal) die Adresse nach; erst dann erscheint die Zahlart, die E-Mail ist fest. Keine Abos
- ☑ Versand vor Zahlung: Die Bestellung ist gleich „zu versenden“ (Status paid, `paid_at` leer),
  fällig wird sie Zahlungsziel-Tage nach dem Versand. Rechnung und XRechnung nennen das Datum
  („Zahlbar bis …“, `DueDateDateTime`), die Versandmail ebenso
- ☑ Offene Posten (Bestellungen → „Offene Posten“): Summe, davon überfällig, je Rechnung Mahnstufe;
  Zahlungseingang von Hand mit Datum (auch in der Bestellung). Der Status bleibt „versendet“
- ☑ Mahnstufen (1–3): Zahlungserinnerung gebührenfrei `first_days` nach Fälligkeit, danach je
  Zahlungsfrist die nächste Stufe mit Mahngebühr (bis 40 €, Hinweis zu Verbrauchern). Von Hand
  oder stündlich im Worker über `dunning_tenants()`; jede Mahnung als Zeile in `dunning_notices`,
  daraus das Mahn-PDF (Mail-Anhang, in der Bestellung abrufbar). Mit der letzten Stufe bekommt der
  Händler einen Hinweis; danach nichts mehr automatisch (Mahnbescheid, Inkasso entscheidet er)
- ☑ Mahngebühren sind nicht umsatzsteuerbar: nicht in `total`, nicht in Rechnung und DATEV-Export
- ☑ Tests: Regeln, DB (Freigabe, Limit, Ablauf bis zur Zahlung, von Hand, RLS), Mahn-PDF,
  XRechnung, Browsertest `e2e/kauf-auf-rechnung.spec.ts`
- ~~Später: Teilzahlungen, Verzugszinsen~~ – Sprint O3; ~~Gutschrift bei Rücksendung~~ – Sprint C8

### Sprint O3 – Teilzahlungen und Verzugszinsen ☑ (Len, 27.12.: „Betrag + Datum, mehrere“, „Schalter, Standard aus“, „automatisch nach Anschrift“)

- ☑ Zahlungseingang mit Betrag und Datum, beliebig oft (`invoice_payments`, Migration 0122, RLS, ohne UPDATE); Summe in `orders.paid_amount`. Mehr als am Zahlungstag offen geht nicht; reicht die Summe, ist die Rechnung bezahlt (wie bisher). Gebucht wird zum Ende des Tages (heute: jetzt), damit eine Mahnung vom selben Tag mitzählt. „Zurücknehmen“ löscht eine Fehlbuchung und öffnet die Rechnung wieder
- ☑ Verzugszinsen (Einstellungen → Zahlung, Standard aus, Basiszinssatz selbst eingetragen): ab dem Tag nach der ersten Zahlungserinnerung auf die offene Hauptforderung, Basiszins + 5 Prozentpunkte, + 9 bei Rechnungsanschrift mit Firma (§ 288 BGB). Zahlungen tilgen Gebühren, dann Zinsen, dann die Rechnung (§ 367 BGB). Reine Regel `invoiceBalance` in `dunning-rules.ts`
- ☑ Mahnung: speichert Zahlungen und Zinsen; das PDF führt Verzugszinsen (Satz, Beginn) und „abzüglich Zahlungen“ auf, der Text nennt „noch nicht der ganze Betrag“. Offene Posten und Bestellung zeigen den Rest mit Zinsen bis heute, der Kreditrahmen rechnet mit dem Rest, der Shop nennt den Rest
- ☑ Tests: Regeln (`invoice-balance.test.ts`), DB (`invoicing.db.test.ts`: Teilzahlung, Überzahlung, Zinsen, Mahnung, Rest, Rücknahme, RLS), PDF, Browsertest `e2e/kauf-auf-rechnung.spec.ts` (Teilzahlung)
- Später: Basiszinssatz mit Verlauf (Wechsel zum 1.1./1.7. innerhalb der Laufzeit)
  **Done:** Rechnung, Erinnerung am Tag 7, 10 € am Tag 8, 10 % Zinsen → 73 Tage später nennt die 1. Mahnung Zahlung, Zinsen und Gebühr; Rest gezahlt → erledigt; Rücknahme → wieder offen. ☑ im DB-Test

### Danach (Reihenfolge laut Abgleich vom 21.12.)

1. ~~Sets und Stücklisten~~ – Phase J
2. ~~Einkauf~~ – Phase K
3. ~~Lieferschein/Packliste~~ – Phase L; ~~Mahnwesen~~ – Phase O (O1 Vorkasse, O2 Kauf auf Rechnung); ~~Gutschrift bei Rücksendung~~ – Sprint C8
4. ~~Kundenkonto im Shop~~ – Sprint C11; ~~B2B-Preise~~ – Sprint C12; ~~Merkliste, „Erneut bestellen“~~ – Sprint C13; ~~Staffelpreise~~ – Sprint C14
5. ~~Lagerplätze~~ – Sprint M1; ~~Chargen/MHD~~ – Sprint M2; ~~MHD im Shop, Rückruf~~ – Sprint M3 (Phase M)
6. Marktplätze – Phase N (eBay zuerst, Amazon danach)

## Phase M – Lagerplätze und Chargen/MHD (Len, 24.12.)

Freigegeben am 24.12. („Lagerplätze und Chargen/MHD so bauen“). Marktplätze folgen später
gesondert.

### Sprint M1 – Lagerplätze ☑ (24.12.)

- ☑ Lagerplatz je Variante und Lager (`stock_bins`, Migration 0108, RLS), freier Text bis 40 Zeichen, z. B. „A-03-2“; im Lagerjournal je Lager eintragen (speichert beim Verlassen des Feldes) oder per Import (Spalte „Lagerplatz“, Standard-Lager)
- ☑ Lagerübersicht mit Spalte „Lagerplatz“ (gewähltes Lager, sonst Standard-Lager); die Suche findet auch Lagerplätze
- ☑ Packliste sortiert nach Lagerplatz (Platz aus dem Lager, aus dem verkauft wurde), ohne Platz danach nach Art.-Nr.; eigene Spalte im PDF, nur wenn es Plätze gibt. Wareneingang beim Einkauf sortiert ebenfalls nach Platz und zeigt ihn
- ☑ Tests: DB (Packliste mit Platz), PDF, Import (Spalte, Länge)
  **Done:** Lagerplatz gesetzt → Suche findet ihn, Packliste beginnt mit dem Artikel mit Platz. ☑ im Browsertest und DB-Test

### Sprint M2 – Chargen und MHD ☑ (24.12.)

- ☑ Chargen je Variante und Lager (`stock_batches`, Migration 0109, RLS) mit Nummer und MHD; den Bestand führt der Lager-Trigger aus Buchungen mit `batch_id`. Bestand ohne Charge (Altbestand) bleibt möglich und kann nie aus einer Charge genommen werden (Trigger)
- ☑ „Chargenpflicht“ am Artikel (`products.batch_tracked`): Wareneingang im Lager und beim Einkauf nur mit Charge und MHD (TT.MM.JJJJ, MM/JJJJ = Monatsende). Gleiche Nummer mit anderem MHD wird abgelehnt
- ☑ Abgänge nach MHD (früheste zuerst, ohne MHD danach, zuletzt ohne Charge): Verkauf, Sets, Abo-Lieferungen, Schwund, Umbuchung (Charge wandert mit Nummer und MHD mit); wahlweise aus einer bestimmten Charge. Storno und Rücksendung zurück in dieselbe Charge
- ☑ Ab dem Tag nach dem MHD (Zeit in Deutschland) zählt eine Charge nicht im Shop-Bestand und wird nicht verkauft; stündlicher Lauf `refresh_batch_expiry()` (SECURITY DEFINER), sofort nach einer MHD-Korrektur
- ☑ Admin: Chargen im Lagerjournal mit Ampel, Lager → „MHD“ (abgelaufen oder in 30 Tagen, Ausbuchen als Schwund), Seite je Charge mit MHD-Korrektur und Rückverfolgung (Bestellungen mit Kunde und Menge, abzüglich Storno/Rücksendung). Packliste und Lieferschein nennen Charge und MHD
- ☑ Tests: Regeln, DB (Verteilung nach MHD, Rückverfolgung, Storno, Ablauf, Lauf über Nacht, Schwund, Umbuchung, Rechte, RLS), PDF, Browsertest `e2e/lager-chargen.spec.ts`
- ~~Später: Chargen beim Artikel-Import~~ – Sprint M4 (MHD im Shop und Rückruf-Mail: Sprint M3)
  **Done:** Chargenpflicht an, Charge „alt“ (MHD gestern) und „neu“ eingebucht → Shop verkauft nur „neu“, die Rückverfolgung nennt die Bestellung, „alt“ unter MHD ausgebucht. ☑ im Browsertest

### Sprint M3 – MHD im Shop und Rückruf ☑ (Len, 26.12.: „Datum der nächsten Charge“, „Schalter je Artikel“, „Text vorbefüllt, vorher prüfen“, „Sperren, Marktplatz nur listen“)

- ☑ „MHD im Shop zeigen“ am Artikel (`products.show_best_before`, Standard aus): die Artikelseite zeigt je Variante „Mindestens haltbar bis“ der Charge, die als Nächstes verkauft wird (früheste MHD der zählenden Chargen mit Bestand im Shop-Lager)
- ☑ Charge sperren (`stock_batches.blocked_at`, Migration 0119): zählt nicht im Shop-Bestand und wird nicht verkauft, wie eine abgelaufene; Sperre aufheben möglich
- ☑ Rückruf-Mail an die Käufer (`batch_recalls`, RLS, nur einfügen): Betreff und Text vorbefüllt, vor dem Senden änderbar; jede Adresse einmal (Shop-Bestellungen ohne Testbestellungen), Kopie an die Firma, Antwort geht an die Firmen-Mail. Senden sperrt die Charge und hält Datum, Text und Empfängerzahl fest. eBay/Amazon-Bestellungen werden nur gelistet
- ☑ Rechte: Rückruf nur mit Bestellungen lesen, Kunden schreiben und Lager schreiben (Inhaber, Verwaltung); Sperren mit Lager schreiben
- ☑ Tests: Regeln (Vorlage, Prüfung), DB (Empfänger einmal je Adresse, ohne Test, Marktplatz gelistet, Sperre, MHD im Shop springt weiter, Mails eingereiht, unveränderlich, RLS), Browsertest `e2e/lager-chargen.spec.ts`
  **Done:** MHD im Shop eingeschaltet → Artikel zeigt „Mindestens haltbar bis“ der frischen Charge; Rückruf gesendet → Charge gesperrt, Kopie im Postfach. ☑ im Browsertest

### Sprint M4 – Chargen beim Artikel-Import ☑ (Len, 26.12.: „je Zeile eine Charge“, „Bestand dieser Charge“, „Chargenpflicht automatisch“)

- ☑ Spalten „Charge“ und „MHD“ im Artikel-Import (übliche Namen wie Charge, Los, Lot, MHD, Mindesthaltbarkeit werden erkannt); dieselbe SKU darf je Charge eine Zeile haben, dort zählen nur Charge, MHD und Bestand
- ☑ „Bestand“ einer Zeile mit Charge = Zielwert dieser Charge im Standard-Lager (Korrektur ins Lagerjournal, `setBatchStock`); Chargen, die nicht in der Datei stehen, und Bestand ohne Charge bleiben. Gleiche Nummer mit anderem MHD lehnt den Artikel ab
- ☑ Artikel mit Charge in der Datei bekommen die Chargenpflicht
- ☑ Prüfung: doppelte Charge je SKU, MHD ohne Charge, ungültiges MHD, fehlender Bestand
- ☑ Tests: Regeln (`build.test.ts`), DB (`import.db.test.ts`: Zielwert, zweiter Import, fehlende Chargen bleiben, anderes MHD abgelehnt), Browsertest `e2e/artikel-import.spec.ts`
  **Done:** CSV mit Kaffee in zwei Zeilen (L1 10 Stück, L2 5 Stück) → beide Chargen im Lagerjournal, Chargenpflicht an, Shop-Bestand 15. ☑ im DB- und Browsertest

### Sprint M5 – Grundpreis, Art des Datums, Preisverlauf ☑ (Len, 27.12.: „Am Artikel“, „Inhalt je Variante“; erster Schritt des MHD-Wochenangebots)

- ☑ Inhalt je Variante (`variants.content_amount` in Tausendsteln, `content_unit` g/kg/ml/l/m/m²); Grundpreis je kg/l/m/m² auf Artikelseite, Kachel (günstigste Variante) und im Warenkorb, B2B netto
- ☑ Feld „Inhalt“ im Artikelformular mit Grundpreis beim Tippen; Spalte „Inhalt“ im Artikel-Import; `content` in REST-API und `wawisys_upsert_product`
- ☑ Art des Datums am Artikel (`products.expiry_type`: MHD oder Verbrauchsdatum) im Lagerjournal; Shop „Mindestens haltbar bis“ / „Zu verbrauchen bis“, Packliste „MHD“ / „verbr. bis“
- ☑ Verkauf nach MHD über alle Shop-Lager (vorher erst Standard-Lager, dann MHD im Lager); Verkauf aus einer festen Charge möglich (für das Angebot je Charge)
- ☑ Preisverlauf `price_history` per Trigger bei jeder Preisänderung, App nur lesend; `lowestPrices` für den niedrigsten Preis der letzten 30 Tage
- ☑ `wawisys_adjust_stock`: Wareneingang mit Charge und MHD, Chargenpflicht wie im Admin
- ☑ Tests: Regeln (`catalog-rules.test.ts`, `build.test.ts`), DB (`prices.db.test.ts`, `batches.db.test.ts`: MHD über zwei Lager, feste Charge), Browsertest `e2e/grundpreis.spec.ts`
  **Done:** Butterkekse 2,99 € mit „200 g“ → Shop zeigt „200 g · 14,95 € / 1 kg“ an Artikel, Kachel und Warenkorb. ☑ im Browsertest

### Sprint M6 – Angebot je Charge ☑ (Len, 27.12.: „20 / 30 / 50 nach Tagen“, „Die ganze Charge“, „Hinweis, neu bestätigen“; zweiter Schritt des MHD-Wochenangebots)

- ☑ `batch_offers` (Migration 0126, RLS, App darf nicht löschen): Stufen nach Restlaufzeit (Vorgabe 20 % ab Start, 30 % ab 30, 50 % ab 24 Tagen vor dem MHD), Ende 17 Tage vor dem MHD; Preis auf volle Cent abgerundet (`offer-rules.ts`, `@wawisys/db/offers`)
- ☑ Die ganze Charge ist reserviert: `stock_batches.offer_until`, `counted` auch false im Angebot – normale Verkäufe, Abos, Sets und Marktplätze nehmen sie nicht; stündlicher Abgleich gibt sie nach dem Ende zurück
- ☑ Nur MHD-Ware (kein Verbrauchsdatum), freie Charge mit Bestand im Shop-Lager, höchstens ein laufendes Angebot je Artikel (Charge beim Start gesperrt)
- ☑ Charge → „Angebot für diese Charge“: Stufen und Ende mit Preisvorschau, laufendes Angebot mit Preis heute, „Angebot beenden“, frühere Angebote; Recht „Artikel ändern“
- ☑ Shop: Artikelseite mit „Normale Ware“ und „Angebot −x %“ samt Grund („20 % günstiger, weil das MHD am … abläuft“), Grundpreis zum Angebotspreis, `?angebot=1` wählt vor, JSON-LD mit dem Angebotspreis
- ☑ Warenkorb: eigene Position (`cart_items.batch_offer_id`, `seen_price`), begrenzt auf die Charge, ohne Mitglieder-/Gruppen-/Staffelrabatt obendrauf; neuer Preis → „Neuen Preis übernehmen“, Angebot vorbei → gesperrt bis „Zum normalen Preis nehmen“ oder entfernen
- ☑ Kasse: Angebote bis zum Commit festgehalten (`for share`), Buchung aus genau dieser Charge, Bezeichnung „Angebot, MHD …“, `order_items.batch_offer_id`; Storno zurück in die Charge
- ☑ Tests: `offer-rules.test.ts`, `offers.db.test.ts` (Reservierung, Preis, letzte Stück parallel, Ende während des Kaufs, Storno, 7 und 19 %, RLS), Browsertest `e2e/angebot-charge.spec.ts`
  **Done:** Charge mit MHD in 40 Tagen ins Angebot → Shop zeigt 2,79 € statt 3,49 € mit Grund, Warenkorb übernimmt; nach „Angebot beenden“ ist die Position gesperrt, bis sie zum normalen Preis genommen wird. ☑ im Browsertest

### Sprint M7 – KI Automat: MHD-Wochenangebot ☑ (Len, 27.12.: „Eigener Punkt“, „Angebot geht live“, „Nur mit Läufen im Tarif“)

- ☑ `automations`, `automation_runs`, `automation_log` (Migration 0127, RLS, App löscht nicht; Protokoll nur anlegen) und `automation_tenants()` für den stündlichen Worker
- ☑ Feste Regeln (`automation-rules.ts`): erwarteter Rest aus den Verkäufen der letzten 28 Tage, Rang = Rest × Preis; ohne Bild, unter Mindestmenge, MHD zu nah oder zu weit, verkauft sich ohnehin → nicht gewählt, mit Grund; Rabatt aus den Stufen des Angebots je Charge
- ☑ Zeitplan in Europe/Berlin: Vorbereiten Mittwoch 8 Uhr, live Donnerstag 8 Uhr (einstellbar), höchstens ein Lauf je ISO-Woche; Modi „Nur Vorschau“, „Mit Freigabe“ (Vorgabe), „Vollautomatisch“; Freigabe aus der Vorwoche verfällt
- ☑ KI nur für Texte über das KI-Gateway (`AI_GATEWAY_URL/TOKEN/TASK`), nur mit KI-Läufen im Tarif; Beschreibung als Daten gerahmt, Antwort geprüft (Längen, nur Platzhalter, keine Zahlen, Links, Gesundheitsversprechen), ein Reparaturversuch, sonst Standardtext mit Grund
- ☑ Admin „KI Automat“ (eigener Menüpunkt, Handy unter Einstellungen): Übersicht mit Vorschlag, Freigeben/Ablehnen, „Testlauf jetzt“, „Alles anhalten“ (stoppt Läufe, beendet das laufende Angebot); Protokoll mit Namen; Einstellungen nur für Inhaber (`automations:write`), Freigeben und Anhalten auch für Admins (`automations:approve`)
- ☑ Tests: `automation-rules.test.ts`, `automations.db.test.ts` (Ablauf bis zum Ende, Zeitplan, Anhalten mitten im Lauf, verfallene Freigabe, RLS), `texts.test.ts` (Gateway, Prüfung, Ersatztext), Browsertest `e2e/automat.spec.ts`
- Abweichung: Das Angebot läuft bis zum Ende seiner Stufen, nicht nur eine Woche; Feeds unverändert; ohne Gateway-Token im Deploy gilt der Standardtext
  **Done:** Testlauf → Vorschlag „799,20 € statt 999,00 €“ mit Standardtext → Freigeben → live → „Alles anhalten“ stoppt; Modus ändern steht im Protokoll. ☑ im Browsertest

### Sprint M8 – KI Automat: Angebotsbanner ☑ (Len, 28.12.: „HTML-Banner + Bilder“, „Statt des ersten Banners“, „Nur Automat-Läufe“, „Reiter Banner“)

- ☑ `campaigns` (Migration 0128, RLS, App löscht nicht): eine Kampagne je Lauf, angelegt mit dem Vorschlag; Vorlage als Vorgabe in den Einstellungen des Automaten (`bannerTemplate`)
- ☑ Shop: `OfferBanner` statt des ersten Banner-Abschnitts (ohne Banner-Abschnitt ganz oben), HTML mit dem Preis der Rabattstufe von heute, ganzes Banner verlinkt auf `?angebot=1`; sichtbar nur, solange Lauf live und Angebot aktiv – bei Ende oder Ausverkauf beim nächsten Aufruf weg; ohne `data-wws`-Anker (Preise)
- ☑ Zwei Vorlagen „Foto rechts“ und „Foto als Hintergrund“ (Abdunklung 60 %, weißer Text ≥ 4,5:1), lange Titel brechen um, Fotos werden nie verzerrt
- ☑ Bilder 1920×800, 1080×1350, 1200×628 als WebP und JPG mit next/og und Liberation Sans; neu bei jeder Rabattstufe, neuer Vorlage oder eigenem Bild (`render_key`), stündlich im Worker und sofort nach Änderungen; alte Dateien werden entfernt
- ☑ Admin „KI Automat“ → „Banner“: Stand (live/noch nicht live), Alternativtext, Vorschau der drei Bilder mit JPG-Download, Vorlage und eigenes Bild (nur Inhaber, im Protokoll)
- ☑ Tests: `automation-rules.test.ts` (Texte, Alternativtext, Schlüssel, Kontrast), `automations.db.test.ts` (Banner erst live, Stufe von heute, danach weg, RLS), `banner-image.test.ts` (drei Formate, zwei Vorlagen), Browsertest `e2e/automat.spec.ts`
- Abweichung: Im Shop HTML statt gerendertem WebP (Preis wechselt mit der Stufe); Startseite ohne Cache, darum kein eigenes Leeren nötig; die Bilder sind für Mail (Sprint 5) und Social
  **Done:** Testlauf → Banner-Reiter mit drei Bildern → Freigeben → Startseite zeigt „799,20 €“ mit Grund und Link `?angebot=1` → „Alles anhalten“ → normales Banner. ☑ im Browsertest

### Sprint M9 – KI Automat: Angebotsmail über den eigenen Mailserver ☑ (Len, 28.12.: „eher … über das eigene System mit dem SMTP der eigenen Domain“, „SMTP + SPF + DKIM + DMARC“, „Newsletter auch über den eigenen“, „Mail-Apps als Bald“)

- ☑ `mail_servers` (Migration 0129, RLS): ein SMTP-Zugang je Firma, Passwort versiegelt (secret-box), Prüfergebnis je Punkt, `verified_at` nur mit allen fünf bestanden; jede Änderung an Server, Absender oder Passwort setzt die Prüfung zurück
- ☑ Einstellungen → „E-Mail-Versand“: Zugang, „Prüfen und Testmail an mich“ (Anmeldung, Testmail, SPF, DKIM mit Selektor, DMARC), Löschen. Im Betrieb nur übliche Ports und keine internen Adressen (Verbindung zur geprüften IP, TLS mit Hostname)
- ☑ Newsletter gehen über den geprüften eigenen Server, gedrosselt auf „Mails je Stunde“; ohne eigenen Server wie bisher über den Standard
- ☑ `newsletter_campaigns.automation_campaign_id` (eindeutig) und `stop_reason`: die Angebotsmail ist eine Newsletter-Aussendung je Kampagne. Empfänger: bestätigt, höchstens eine Angebotsmail je Kalenderwoche, 180 Tage gesperrt nach einem Fehler. Inhalt bei jeder Portion aus dem Angebot von heute (Bild 1200×628, Preis, Grundpreis, MHD, Ende, „solange der Vorrat reicht“, Knopf `?angebot=1`)
- ☑ Stopp: Angebot vorbei, „Alles anhalten“ (sofort), Server nicht mehr geprüft, ab 10 Fehlern und mehr als 20 % Fehlerquote, von Hand; Grund im Protokoll und an der Aussendung
- ☑ Außerhalb der Produktion nur an `MAIL_ALLOWLIST`, ohne Liste an niemanden
- ☑ Admin „KI Automat“ → „E-Mail“: Serverstatus, Vorschau, Empfängerzahl, Testmail an mich, Senden (mit Rückfrage), Versandprotokoll mit Zahlen und letzten Fehlern (nur Domain), Stoppen
- ☑ Marktplatz: „Eigener Mailserver“ eingebaut; Brevo, CleverReach, Mailchimp, Klaviyo als „Bald“
- ☑ Tests: `mail-server-rules.test.ts` (Eingaben, interne Adressen, SPF/DKIM/DMARC, Testadressen), `automation-rules.test.ts` (Inhalt der Mail, keine Auszeichnung aus Artikeldaten), `offer-mail.db.test.ts` (Prüfung, Start, Wochenlimit, 180 Tage, Stopp, „Alles anhalten“, RLS), Browsertest `e2e/automat.spec.ts` mit Mailpit
- Abweichung: statt eines Mail-Dienstes mit Domain-API der SMTP der Händler-Domain (Len); Mail-Dienste kommen als Apps. Das Postfach-Limit stellt der Händler als „Mails je Stunde“ ein. Späte Unzustellbar-Meldungen gehen an das Postfach des Händlers und sind in wawisys nicht sichtbar. Gestartet wird die Mail in diesem Sprint von Hand; den automatischen Ablauf bringt Sprint 6
  **Done:** Mailserver eintragen → Prüfen (Anmeldung und Testmail über Mailpit) → „E-Mail“-Reiter mit Vorschau „799,20 €“ → Testmail an mich → an Test-Abonnenten senden → Mail mit Preis, Link `?angebot=1` und Abmeldelink → Versand fertig, im Protokoll. ☑ im Browsertest

### Sprint M10 – KI Automat: Wochenlauf komplett, Livegang ☑ (Len, 28.12.: „Nach einer Woche“, „Automatisch nach Prüfung“, „Echte Seite abrufen“, „Auswertung je Lauf“, „Andere Charge“)

- ☑ Wochenangebot endet am Tag vor dem nächsten Live-Tag um 23:59 (Standard Mittwoch), spätestens am Ende vor dem MHD; die Charge kann nächste Woche wieder kommen (ein Angebot, das vor der neuen Live-Zeit endet, sperrt die Auswahl nicht)
- ☑ Prüfung der Shopseite nach dem Livegang: Artikelseite mit `?angebot=1` (Preis von heute mit Rabatt, MHD-Hinweis, Kaufknopf aktiv – mit und ohne normale Ware) und Startseite (Banner mit Link), abgerufen wie ein Kunde; drei Versuche, dann Angebot und Banner zurück, Lauf fehlgeschlagen, Mail an die Firma
- ☑ Angebotsmail automatisch zur Mail-Zeit (Standard Donnerstag 10 Uhr), nur nach bestandener Prüfung und mit geprüftem Mailserver; abschaltbar. Sonst einmal im Protokoll: Grund
- ☑ Vorschau: Auswahlgrund in Zahlen (Rest, Absatz, Warenwert), Links zu Banner und Mail, Empfängerzahl; „Freigeben“, „Andere Charge“ (nächstbeste, neue Texte und Bilder), „Diese Woche aussetzen“
- ☑ Ergebnis je Lauf (verkauft, Umsatz, Rest, Abmeldungen seit der Mail): live als „Bisher“, am Ende gespeichert und im Protokoll
- ☑ `automation_runs` (Migration 0130): Prüfung (`check_status`, `check_result`, `check_attempts`, `checked_at`), `mail_at`, `mail_status`, `excluded_batch_ids`, `result`; Takt des Automaten alle 5 Minuten statt stündlich
- ☑ Betrieb: [KI-AUTOMAT-BETRIEB.md](KI-AUTOMAT-BETRIEB.md) (Einstellungen, Störungen, Notstopp)
- ☑ Tests: `automat-week.db.test.ts` – drei Wochen mit simulierter Uhr (normal mit Mail und Ergebnis, Ausverkauf am zweiten Tag mit Ausfall von KI und Mailserver, Woche ohne Charge), Prüfung scheitert → zurückgenommen, „Andere Charge“; `automation-rules.test.ts` (Zeitumstellung, Wochenende, Prüfregeln für beide Ansichten); Browsertest `e2e/automat.spec.ts` wendet die Prüfregeln auf die echten Seiten an
- Abweichung: Den Drei-Wochen-Test fährt ein Datenbanktest mit simulierter Uhr, nicht der Browser – der Takt bekommt die Uhr als Parameter, der Browser nicht. Der Zusatz zum Bestellvorschlag (Aktionsverkäufe herausrechnen) bleibt draußen (Len)
  **Done:** Drei-Wochen-Test grün. **Livegang:** zuerst „Nur Vorschau“, dann vier Läufe mit Freigabe, dann vollautomatisch.

### Sprint M11 – KI Automat: Nachbestellung mit MHD ☑ (Len, 28.12.: „Feld, sonst Erfahrung“, „Mindestbestand + Hinweis“, „Keine KI, Rechnung zeigen“)

- ☑ Lieferanten, EK, Lieferzeit, Mindestmenge, Bestellungen mit PDF und Mail nach Freigabe, Wareneingang mit Charge und Teillieferung gab es schon (Phase K) – Sprint 7 des Konzepts ergänzt nur den Vorschlag
- ☑ Verkäufe im MHD-Angebot (aus der Charge des Angebots gebucht) zählen nicht zum Abverkauf; die Zeile nennt sie. Die Charge im Angebot zählt nicht zum Bestand
- ☑ MHD-Obergrenze bei Chargenpflicht: Abverkauf × Haltbarkeit + Abos bis zum MHD, minus Rest beim Eintreffen. Haltbarkeit aus `supplier_items.shelf_life_days` (Migration 0131), sonst Mittel der letzten fünf Chargen (MHD − Eingangstag); ohne beides keine Grenze. Mindestmenge darüber bleibt, markiert
- ☑ Unter 28 Tagen Verkaufsdaten: kein Abverkauf, nur Mindestbestand und Abos, „Wenig Verkaufsdaten“
- ☑ „Rechnung“ je Zeile: Abverkauf, Meldebestand, Verfügbar, Bedarf, MHD-Grenze, Mindestmenge – mit Zahlen; keine KI
- ☑ Tests: `reorder-mhd.db.test.ts` (Beispiel aus dem Konzept: 4 am Tag, 7 Tage, 12 Reserve → Meldebestand 40; Angebotsverkäufe; Haltbarkeit aus Erfahrung und Feld; Mindestmenge über der Grenze; wenig Daten), `reorder-rules.test.ts`, Browsertest `e2e/einkauf.spec.ts` (Feld, Rechnung)
- Abweichung: keine neuen Tabellen `suppliers`/`purchase_orders` (gibt es schon), keine KI-Begründung (Len). Die Haltbarkeit fehlt noch im Lieferanten-Import
  **Done:** Vorschlag nachrechenbar, Wareneingang legt Chargen an (seit K/M2).

### Sprint M12 – KI Automat: Preisvorschläge ☑ (Len, 28.12.: „Nach Reichweite“, „Standard + je Kategorie“, „Auf ,x9“, „Nein, nur neuer Preis“)

- ☑ Regeln `price_rules` (Migration 0132): Standard (ohne Kategorie) und Abweichung je Kategorie – Mindestmarge, Schritt (höchstens 10 %), Mindestabstand, Schwellen für Senken (Reichweite, Tage ohne Verkauf) und Erhöhen (Lieferzeit plus, Mindestverkäufe)
- ☑ Vorschläge (`price-rules.ts`, nicht gespeichert): unter Mindestmarge → erhöhen; knapp und gefragt → erhöhen; Ladenhüter → senken; ,x9, nie unter die Mindestmarge, höchstens 10 %; ohne EK, mit MHD-Angebot, kürzlich geändert (Preisverlauf, erste Zeile zählt nicht) oder unter 28 Tagen Daten kein Vorschlag
- ☑ KI Automat → Preise: Vorschläge mit Rechnung, Marge alt/neu, niedrigstem Preis der letzten 30 Tage bei Senkungen (ohne Verlauf: „nicht als Rabatt bewerben“), einzeln oder gesammelt übernehmen; „Zuletzt übernommen“ mit Rückgängig (30 Tage, solange unverändert); Regeln für Inhaber
- ☑ `price_changes` (Migration 0132): alter/neuer Preis, Rechnung, wer und wann, rückgängig von wem und wann
- ☑ Tests: `price-rules.test.ts`, `price-suggestions.db.test.ts` (senken, erhöhen, ohne EK, Kategorie-Regel, veralteter Vorschlag, Mindestabstand, Rückgängig, Trennung je Firma), Browsertest `e2e/automat-preise.spec.ts`
- Abweichung: kein Streichpreis im Shop (Len) – der 30-Tage-Preis steht nur in der Freigabe. Keine Sammel-Rückgängig-Funktion
  **Done:** Jeder Vorschlag zeigt seine Rechnung, kein Preis fällt unter die Mindestmarge.

### Sprint M13 – KI Automat: Restbestand ☑ (Len, 29./30.12.: „Prozent je Artikel“, „Dauerhafte Preissenkung“, „MHD zuerst“)

- ☑ Artikel → KI Automat: Haken „Restbestand für KI Automat“ und Rabatt in % (Vorschlag 30, 1–90) (Migration 0140: `products.remnant`, `remnant_percent`, `remnant_reduced_at`)
- ☑ Wochenlauf: ohne passende MHD-Charge der Restbestand mit dem höchsten Warenwert (aktiv, mit Bild, Bestand, noch nicht gesenkt) – Lauf mit `kind = remnant` und Variante (Migration 0140), Freigabe je Modus, Texte ohne MHD (KI-Prompt und Standardtext)
- ☑ Livegang: Preis aller Varianten dauerhaft −N % vom niedrigsten Preis der letzten 30 Tage (PAngV § 11), Banner und Mail eine Woche mit „Restposten: N % günstiger als der niedrigste Preis der letzten 30 Tage (…)“; danach endet der Lauf, der Preis bleibt
- ☑ Prüfung der Shopseite: Preis, Prozent, Tiefstpreis-Hinweis; dreimal gescheitert → Senkung zurück (nur unveränderte Varianten)
- ☑ Artikelseite: Hinweis 30 Tage lang, danach „Restposten“; Preisvorschläge lassen Restbestände aus
- ☑ Tests: `remnant-rules.test.ts`, `remnants.db.test.ts`, KI-Texte, Browsertest `e2e/restbestand.spec.ts`
  **Done:** Artikel als Restbestand markieren, Testlauf ohne MHD-Charge, freigeben – Preis sinkt, Banner zeigt den Grund.

### Sprint M14 – Scanner: Wareneingang, Inventur, Packen ☑ (Len, 30.12.: „Handy-Kamera + Handscanner“; Orte „Wareneingang zur Bestellung, Wareneingang ohne Bestellung, Inventur, Packen“)

- ☑ Komponente `Scanner`: Feld für Handscanner (Code + Enter) und Kamera im Browser – natives `BarcodeDetector`, sonst `barcode-detector` (MIT, zxing-wasm) mit WASM vom eigenen Origin (`public/scanner/`, Prüfsummen-Test); EAN, UPC, Code 128/39, ITF, QR; Ton und Vibration; Scans laufen nacheinander
- ☑ Code → Variante (`findVariantsByCode`): SKU ohne Groß/klein, EAN exakt oder ohne führende Nullen; mehrdeutig/Set → Meldung
- ☑ Lager → „Wareneingang scannen“: Liste mit Mengen, Charge/MHD bei Chargenpflicht, ein Buchen als „Wareneingang“
- ☑ Lager → „Inventur“: gezählt gegen Bestand im gewählten Lager, gebucht nur die Differenz als „Korrektur“ (Notiz „Inventur“)
- ☑ Einkauf → Bestellung → „Mit Scanner zählen“: füllt die gelieferten Mengen, meldet Nicht-Bestelltes
- ☑ Bestellung → „Packen mit Scanner“: Fortschritt je Position, falsche Artikel und zu viele Stück rot, „Alles im Paket“; speichert nichts
- ☑ Admin-Header: `Permissions-Policy camera=(self)`, CSP `'wasm-unsafe-eval'`
- ☑ Tests: `stock.db.test.ts` (Code → Variante), `scan-codes.test.ts`, `scanner-wasm.test.ts`, Browsertests `e2e/scanner.spec.ts` und `e2e/einkauf.spec.ts`
  **Done:** Ware per Handscanner einbuchen, Inventur mit Differenz buchen, Lieferung zur Bestellung zählen, Paket gegen die Bestellung prüfen.

### Sprint M15 – KI Automat: Restposten automatisch erkennen, MHD und Restposten je Woche ☑ (Len, 30.12.: „bei KI Automat nicht nur MHD-Artikel, sondern auch Restposten von Produkten, die aus dem Lager müssen“; „Automatisch vorschlagen“, „Beide je Woche“, „Einstellbar, Vorgabe 90 Tage / 6 Monate“)

Ziel: Der Automat findet Ladenhüter selbst und bewirbt jede Woche neben dem MHD-Angebot auch einen Restposten – so lohnt er sich auch für Shops ohne Lebensmittel. Baut auf M13 (Restbestand per Haken) auf.

- ☑ **Erkennen** (`slowMoverReason`, Vitest): Restposten ist, was seit **90 Tagen** nicht verkauft wurde (auch „noch nie verkauft“) **oder** dessen Bestand bei der Abverkaufsrate der letzten 90 Tage länger als **6 Monate** reicht. Abverkauf wie im Bestellvorschlag (`salesByVariant`, ohne Abo-Lieferungen und MHD-Angebote); der Abo-Bedarf der nächsten Monate zählt dazu (`subscriptionNeeds`). Neue Artikel (erste Lagerbuchung jünger als die Tage) zählen nie. Tage (30–365), Monate (1–24), Rabatt (Vorgabe 30 %) und „Ladenhüter selbst finden“ (Standard an) stehen in `automations.config` – ohne neue Spalte
- ☑ **Wer kommt infrage:** wie M13 (aktiv, mit Bild, Bestand, kein Set, keine Abo-Box, nicht nur für Mitglieder, noch nicht gesenkt). Haken „Restbestand für KI Automat“ bleibt und geht vor; neu **„Nie als Restposten“** (`products.remnant_excluded`, Migration 0145). Rabatt: mit Haken der am Artikel, sonst die Vorgabe aus den Einstellungen
- ☑ **Reihenfolge:** Haken zuerst, dann nach gebundenem Warenwert (Bestand × EK netto vom Hauptlieferanten, ohne EK × Preis). `remnantCandidates(tx, at, { auto })` liefert `source` und `reason` („seit 143 Tagen kein Verkauf“, „Bestand reicht 11 Monate“) für Reiter, Lauf-Karte, Protokoll und `decision`
- ☑ **Beide je Woche:** eindeutig je Automat + Woche + `kind` (Migration 0145). `prepareRuns` legt den MHD-Lauf (oder übersprungen) und – mit Kandidat – den Restposten-Lauf an, nie derselbe Artikel. Der Takt legt nur an, solange die Woche noch keinen Lauf hat (kein Nachschieben mitten in der Woche nach dem Update); „Testlauf jetzt“ legt die fehlende Art nach. `prepareRun` gibt weiter den ersten Lauf zurück
- ☑ **Gefundene Ladenhüter:** Die Senkung setzt den Haken (Shop-Hinweis, keine Preisvorschläge); scheitert die Prüfung der Shopseite, gilt der alte Preis wieder und der Haken geht weg
- ☑ **Banner und Mail:** Die Startseite zeigt beide Banner untereinander (`activeCampaigns`; nur das erste mit `h1`). **Eine** Angebotsmail je Woche mit beiden Angeboten (`offerMailBundle`, `weekCompanions`) – in Wochentakt, Vorschau, Testmail, Handversand und Versandjob. Steht die Prüfung des anderen Laufs noch aus, wartet die Mail (höchstens einen Tag nach dessen Livegang)
- ☑ **Admin:** Reiter **„Restposten“** (`/automat/restposten`) mit Reihenfolge, Grund, Bestand, gebundenem Wert, „Nie als Restposten“ und „Wieder zulassen“; Einstellungen → „Restposten“; Haken „Nie als Restposten“ am Artikel; Lauf-Karte zeigt Haken oder Grund; Reiter „Banner“ zeigt beide Kampagnen der Woche
- ☑ **KI-Text:** Mit nur noch einem KI-Lauf im Monat bekommt das MHD-Angebot den KI-Text, der Restposten den Standardtext
- ☑ **Claude/MCP:** neues Lesewerkzeug `wawisys_remnant_candidates` (products:read)
- ☑ **Tests:** `remnant-rules.test.ts` (Erkennung, Grenzen, Abos, Mail-Bündel), `remnants.db.test.ts` (Reihenfolge, Ausschluss, Haken setzen/zurücknehmen, Wochenlauf mit Ladenhüter, beide Läufe), `automat-week.db.test.ts` (zwei Läufe, Mail wartet auf die Prüfung, eine Mail mit beiden), Browsertest `e2e/restbestand.spec.ts` (Reiter, „Nie als Restposten“, Einstellungen)
- ☑ **Hilfe** „Restposten im KI Automat“, **Blogbeitrag** `/blog/ladenhueter-verkaufen`; `restposten-verkaufen` angepasst
  **Done:** Ein Artikel liegt seit 200 Tagen unverkauft im Lager – er steht unter „Restposten“ mit Grund. Der Testlauf schlägt in derselben Woche MHD-Angebot und Restposten vor; live zeigt die Startseite beide Banner, und es geht eine Mail mit beiden.

### Sprint M16 – KI Automat: Termin je Angebot, fertiges Banner, Übersicht ☑ (Len, 31.12.: „für das Starten der Kampagnen auch immer manuell ein Datum vergeben“, „manuell ein Banner hochladen“, „Übersicht der Kampagnen und Artikel, die gerade aktiv sind und die geplant sind“; „Je Kampagne verschieben“, „Fertiges Banner, auch vorab“, „Drei Spalten Jetzt/Geplant/Zuletzt“)

Ziel: Angebote des Automaten lassen sich zeitlich selbst legen und mit einem eigenen Banner bewerben; die Übersicht zeigt auf einen Blick, was läuft und was kommt.

- ☑ **Termin je Lauf** (`rescheduleRun`, `scheduleProblem`, Vitest): „Live ab“ (Datum, volle Stunde) und „Endet am“, solange der Lauf noch nicht live ist; höchstens 6 Wochen im Voraus und 4 Wochen lang, MHD höchstens bis zum letzten Verkaufstag der Charge. Steht in `decision` (`endsOn`, `scheduled`) – ohne neue Spalte. Ein verschobener Lauf verfällt erst nach seinem Ende; MHD-Angebot endet zum eigenen Ende; Mail im Abstand des Wochenplans (`scheduledMailAt`). Der Wochenlauf nimmt Charge und Artikel offener Läufe anderer Wochen nicht noch einmal. Steht im Protokoll
- ☑ **Fertiges Banner** (`campaigns.own_banner`, Migration 0146): Bild hochladen (landet in den Medien) oder aus den Medien wählen, Alternativtext Pflicht, auch vor dem Start. Shop zeigt es so, wie es ist (Überschrift nur für Vorleser); Mail und Social bekommen es unbeschnitten in den drei Formaten (`fitImagePng`). Medien zeigen die Verwendung; „Wieder das erzeugte Banner“ lässt die Datei in den Medien
- ☑ **Übersicht** in drei Spalten „Jetzt live“, „Geplant“, „Zuletzt“ mit Artikelbild, Preis, Termin und bisherigem Ergebnis (`automatOverview`); unter „Geplant“ der nächste Wochenlauf und die nächsten Restposten; Hinweis, wenn etwas auf Freigabe wartet. Jeder Lauf hat eine eigene Seite `/automat/lauf/[id]` mit Vorschlag, Termin, Freigabe, Prüfung und Ergebnis
- ☑ **Banner-Reiter** zeigt alle offenen Kampagnen (auch geplante anderer Wochen), Startseite alle laufenden
- ☑ **Tests:** `automation-rules.test.ts` (Termin, Mail-Zeit, Berliner Stunde), `automat-week.db.test.ts` (verschoben, kein Verfall, keine doppelte Charge, Start und Ende, Übersicht, fertiges Banner, Medien-Verwendung), Browsertest `e2e/automat.spec.ts` (Übersicht, Termin, fertiges Banner im Shop)
- ☑ **Hilfe** „KI Automat: Übersicht, Termin und eigenes Banner“, **Blogbeitrag** `/blog/rabattaktion-planen`
  **Done:** Ein Vorschlag wird auf Freitag 10 Uhr bis Montag gelegt, mit fertigem Banner aus den Medien – er steht unter „Geplant“, geht Freitag live und zeigt im Shop das eigene Banner.

### Sprint M17 – KI Automat: fertiges Banner leichter finden ☑ (Len, 31.12.: „warum kann ich bei KI Automat → Banner keins manuell hochladen, wo mache ich das“; Vorschlag „Karte nach oben, Knopf in der Übersicht“: „Passt“)

- ☑ **Banner-Reiter:** „Fertiges Banner“ steht gleich unter dem Angebot statt unter „Bilder für Mail und Social“; je Angebot ein Sprungziel `#banner-<lauf>`. Ohne Recht zum Einrichten steht dort, wer es darf
- ☑ **Übersicht:** Jede Kachel eines laufenden oder geplanten Angebots hat „Banner hochladen“ (bzw. „Fertiges Banner ändern“), der Lauf „Fertiges Banner hochladen“ – beide springen direkt zum Angebot
- ☑ **Tests:** `e2e/automat.spec.ts` (Link in der Kachel, Sprung zum Angebot), **Hilfe** (wo und warum es fehlen kann), Blog `rabattaktion-planen` ergänzt
  **Done:** In der Übersicht auf „Banner hochladen“ tippen und sofort beim Feld zum Hochladen sein.

### Sprint M18 – KI Automat: Angebot selbst anlegen, Status-Leiste ☑ (Len, 31.12.: Automat aus, Lauf „Keine passende Charge“ – „ich sehe nichts, es ist immer noch etwas unübersichtlich“; gewählt: „Angebot selbst anlegen“, „Status-Leiste mit nächstem Schritt“, „Erst Charge + Restposten“)

- ☑ **Angebot selbst anlegen** (`/automat/neu`, `createManualRun`): MHD-Charge (aus den freien Chargen, nach MHD) mit festem Rabatt ohne Rabattstufen oder Restposten (Artikelsuche, Preis sinkt zum Start dauerhaft vom Tiefstpreis der 30 Tage); Rabatt 5–90 %, Start mit Uhrzeit und Ende wie beim Termin (M16). Gleich freigegeben, Standardtexte, geht auch bei ausgeschaltetem Automaten live; nicht doppelt für eine Charge oder einen Artikel in einem offenen Angebot. Danach Sprung zum Banner-Reiter mit Hinweis „fertiges Banner hochladen“
- ☑ **Datenbank:** `automation_runs.origin` (`auto`/`manual`, Migration 0148); „ein Lauf je Woche und Art“ gilt nur noch für Läufe des Automaten (Teilindex), der Wochenlauf nimmt keine Charge und keinen Artikel aus einem selbst angelegten Angebot
- ☑ **Status-Leiste** oben in der Übersicht: eine Zeile mit dem Zustand (angehalten, wartet auf Freigabe, live, geplant, „Diese Woche kein Angebot – keine passende Charge gefunden“) und genau einem passenden Knopf; „Alles anhalten“ nur, wenn etwas live oder geplant ist; Wochenplan und Testlauf (oder warum keiner geht) klappen unter „So arbeitet der Automat“ ein. Kacheln und Lauf zeigen „selbst angelegt“, „Andere Charge“ gibt es dort nicht
- ☑ **Tests:** `automat-week.db.test.ts` (MHD fest bei ausgeschaltetem Automaten, Fehler, keine Doppelung, Wochenlauf lässt die Charge aus, Livegang; Restposten mit Preis), Browsertest `e2e/automat.spec.ts` (Status-Leiste, Angebot anlegen mit Fehler und Hinweis), **Hilfe**, Blog
  **Done:** Automat aus, keine passende Charge – trotzdem in einer Minute ein eigenes Angebot mit Banner planen.

### Sprint M19 – Befristeter Rabatt für jeden Artikel ☑ (Len, 01.01.: „KI Automat + Knopf am Artikel“, „Nur im eigenen Shop“, „Badge + Enddatum + Tiefstpreis“, „Ein Artikel, alle Varianten“)

- ☑ **Datenbank** (Migration 0150): `product_sales` (Artikel, Prozent, Start, Ende um Mitternacht nach dem letzten Tag, vorzeitiges Ende mit Grund) und `product_sale_prices` (Rabattpreis und Tiefstpreis der 30 Tage je Variante, beim Start festgehalten), RLS; die App darf Rabatte nur beenden, nicht ändern oder löschen. Der normale Preis bleibt stehen – nach dem Ende gilt er ohne Zutun wieder
- ☑ **Tiefstpreis** (`lowestPrices`): befristete Rabatte, die in den 30 Tagen liefen, zählen mit (PAngV § 11) – auch für Restposten und den nächsten Rabatt
- ☑ **KI Automat**: dritte Art `sale` unter „Angebot selbst anlegen“ (Artikelsuche, `?artikel=` wählt vor), Rabatt 5–90 % vom Tiefstpreis, Start mit Uhrzeit, Ende; Livegang legt den Rabatt an, Banner und Angebotsmail mit „Angebot bis …“ und Tiefstpreis, Prüfung der Shopseite (dreimal gescheitert → Rabatt endet), „Rabatt jetzt beenden“ im Lauf, „Alles anhalten“ beendet ihn sofort; Standardtexte und KI-Situation ohne MHD; ein laufender Rabatt ist kein Restposten-Kandidat
- ☑ **Artikel**: Karte „Befristeter Rabatt“ mit laufendem Rabatt oder Knopf „Befristeten Rabatt anlegen“ (Recht „KI Automat einschalten, Modus und Grenzen ändern“, wie „Angebot selbst anlegen“)
- ☑ **Shop**: Artikelseite mit Rabattpreis, durchgestrichenem Tiefstpreis, Badge „−20 %“, „Angebot bis …“ und Pflichttext; Kachel mit Badge und Tiefstpreis; Sortierung, Preisfilter und Gruppenpreise mit dem Rabattpreis; Warenkorb und Kasse nehmen beim Einmalkauf den niedrigsten aus Rabatt, Mitglieder-, Gruppen- und Staffelpreis (kein Addieren), Abos und Angebote je Charge unverändert; JSON-LD mit `priceValidUntil`
- ☑ **Marktplätze** behalten den normalen Preis; **Google Shopping** bekommt `sale_price` mit `sale_price_effective_date` (sonst meldet Google abweichende Preise)
- ☑ **Tests**: `sale-rules.test.ts`, `sales.db.test.ts` (Tiefstpreis, Korb, Kachel, Filter, Feed, Ende um Mitternacht, Rechte und RLS, KI-Automat-Lauf, „Alles anhalten“), Feed-Test, Browsertest `e2e/befristeter-rabatt.spec.ts`, **Hilfe**, Blog „Streichpreis im Online-Shop“
  **Done:** Am Artikel „Befristeten Rabatt anlegen“, 20 % ab jetzt für drei Tage → der Shop zeigt 16,00 € statt 20,00 € mit „−20 %“, Enddatum und Tiefstpreis, der Warenkorb rechnet mit 16,00 €; „Rabatt jetzt beenden“ → wieder 20,00 €. ☑ im Browsertest
- ~~Später: Rabatt auch an Marktplätze übertragen~~ (Sprint N12)

### Sprint M20 – Rabattaktion auf mehrere Artikel ☑ (Len, 01.01.: „Ein Banner für die Aktion“, „Ganze Kategorie, Artikel ankreuzen, Marke“, neue Artikel „Bleiben außen vor“)

- ☑ **Datenbank** (Migration 0151): `sale_promotions` (Name, Adresse, Umfang) und `sale_promotion_products` (feste Artikelliste), RLS, für die App nur anlegen und lesen; `product_sales.promotion_id` und `automation_runs.promotion_id`. Die Aktion bleibt ein Lauf der Art `sale`, jeder Artikel bekommt beim Start seinen eigenen Rabatt
- ☑ **Auswahl** (`queries/promotions.ts`): Kategorie oder Marke (alle aktiven Artikel, höchstens 2.000) oder bis zu 100 angekreuzte Artikel. Nicht dabei mit Grund: nicht aktiv, nur für Mitglieder, nur im Abo, schon im Angebot, ohne Bestand – beim Anlegen und noch einmal beim Start. Ein Artikel steckt nie in zwei offenen Angeboten, auch der Wochenlauf lässt ihn aus
- ☑ **Lauf**: Livegang, „Aktion jetzt beenden“, „Alles anhalten“ und gescheiterte Prüfung gelten für alle Rabatte der Aktion; Ergebnis (verkauft, Umsatz, Rest) über alle Artikel. Ein Artikel steht für Bannerbild und Prüfung; fällt er aus, übernimmt ein anderer
- ☑ **Werbung**: ein Banner und eine Angebotsmail („20 % auf Kekse“, Zahl der Artikel, Tiefstpreis-Hinweis, Ende) mit Link auf die Aktionsseite
- ☑ **Shop**: `/aktion/<name>` mit genau den reduzierten Artikeln, Filter, Sortierung und Blättern; `noindex`, nicht in der Sitemap; nach dem Ende ein Hinweis statt einer Fehlerseite. Eine Inhaltsseite mit der Adresse `/aktion` leitet nach `/seite/aktion` weiter
- ☑ **Verwaltung**: Karte „Rabattaktion auf mehrere Artikel“ unter „Angebot selbst anlegen“, Sammelaktion „Befristeter Rabatt“ in der Artikelliste (Recht `automations:write`)
- ☑ **Tests**: `promotions.db.test.ts`, `sale-rules.test.ts`, Browsertest `e2e/rabattaktion.spec.ts`, **Hilfe**, Blog „Rabatt auf mehrere Artikel“
- ☑ **Nachtrag (Len, 01.01.: besser unter dem Menüpunkt Rabattcodes, umbenannt in „Rabatte“)**: befristete Rabatte (M19) und Rabattaktionen stehen unter „Rabatte“ → Reiter „Rabattaktionen“ (`/kunden/rabattcodes/aktionen`: Liste, Anlegen, eigene Seite mit Termin, Beenden und Banner). Der KI Automat behält MHD-Chargen und Restposten; seine Übersicht zeigt die Aktionen weiter und verlinkt dorthin, „Alles anhalten“ gilt auch für sie
  **Done:** Zwei Artikel ankreuzen, „Befristeter Rabatt“, 20 % → ein Banner auf der Startseite, die Aktionsseite zeigt genau diese zwei zum Rabattpreis; „Aktion jetzt beenden“ → überall wieder der normale Preis.

### Sprint M21 – KI Automat: Nachbestellen ☑ (Len, 01.01.: „je nach selbst festgelegtem Mindestbestand eine E-Mail an den Lieferanten“, Vorlage und feste Menge; je Regel „beides optional auswählbar“, täglich geprüft, eine Vorlage für alle und je Lieferant anpassbar)

- ☑ **Ort**: Reiter KI Automat → „Nachbestellen“ (an/aus, Uhrzeit, Freigaben, Regeln, Vorlage), Regel auch im Lager am Artikel unter „Einkauf“. Die Bestellungen stehen im Einkauf
- ☑ **Datenbank** (Migration 0155): `reorder_rules` (je Variante eine Regel: Lieferant, feste Menge, andere Adresse, Freigabe), `reorder_settings`, Vorlage am Lieferanten, `purchase_orders.origin`, `mail_to`, `send_error`; RLS, `reorder_tenants()` für den Worker
- ☑ **Prüfung** (`runReorder`): einmal am Tag ab der Uhrzeit (Berlin) oder „Jetzt prüfen“; Bestand am oder unter dem Mindestbestand und nichts bestellt → feste Menge. Je Lieferant, Adresse und Freigabe eine Bestellung. Zwei Prüfungen zugleich bestellen einmal; ein Fehler bei einem Lieferanten hält die anderen nicht auf
- ☑ **Versand**: „Erst freigeben“ (Vorgabe) legt einen Entwurf an und schreibt der Firma, „Sofort senden“ schickt Mail und PDF. Scheitert die Mail, bleibt der Entwurf mit Grund stehen. Alles im Protokoll, „Alles anhalten“ gilt auch hier
- ☑ **Vorlage**: Platzhalter (`reorder-mail.ts`), `{{positionen}}` ist Pflicht, Zeilen mit leeren Angaben fallen weg, Vorschau
- ☑ **Rechte**: ein-/ausschalten `automations:write`, Regeln und Vorlagen `purchasing:write`
- ☑ **Tests**: `reorder-mail.test.ts`, `reorder-rules.db.test.ts`, `reorder.test.ts`, Browsertest `e2e/nachbestellen.spec.ts`, Hilfe, Blog „Automatisch nachbestellen“
  **Done:** Bestand 2, Mindestbestand 5 → Bestellung über 20 Stück wartet, nach der Freigabe geht die Mail mit eigener Vorlage und PDF raus, die nächste Prüfung bestellt nichts doppelt. ☑ im Browsertest

## Phase N – Marktplätze (Len, 24.12.; Anleitung [MARKTPLAETZE.md](MARKTPLAETZE.md))

Freigegeben am 24.12. („Ja“ auf den Plan: eBay zuerst als ein Pull Request, Amazon danach).
Entwicklerdoku selbst gelesen (Len: „hol dir die dev help … und bereite alles vor“): eBay aus
den OpenAPI-Beschreibungen (Inventory, Fulfillment, Taxonomy, Account, Notification), Amazon aus
der SP-API-Doku. Len legt nur noch die Entwicklerkonten an.

### Sprint N1 – eBay verbinden ☑ (24.12.)

- ☑ `marketplace_connections` und `marketplace_listings` (Migration 0110, RLS), Kanal an der Bestellung (`orders.channel`, Nummer beim Marktplatz eindeutig je Firma). Erneuerungs-Token verschlüsselt (secret-box), Zugangs-Token nur im Speicher
- ☑ Einstellungen → Marktplätze: „Mit eBay verbinden“ (OAuth mit state-Cookie wie Mollie Connect), danach Geschäftsrichtlinien einschalten und Versandort aus der Firmenadresse anlegen; Richtlinien wählen, Abgleich-Status, „Jetzt abgleichen“, „Trennen“
- ☑ Pflicht-Endpunkt `/api/ebay/konto-loeschung`: Prüfung mit SHA-256 (challengeCode + Prüfwort + Adresse), Meldungen mit Signatur (ECDSA/SHA-1 wie eBays SDK, Schlüssel eine Stunde zwischengespeichert); löscht Verbindung und Mitgliedsnamen über alle Firmen (`marketplace_account_deleted`, SECURITY DEFINER)

### Sprint N2 – Angebote und Bestand ☑ (24.12.)

- ☑ Artikel → „Bei eBay verkaufen“: je Variante Kategorie (Vorschläge von eBay zum Titel oder Nummer), eigener Preis (leer = Shop-Preis), Merkmale („Marke: …“); einstellen, aktualisieren, beenden. Titel, Beschreibung, Bilder (aus dem Shop), EAN, Gewicht aus dem Artikel; Fehler von eBay stehen am Angebot
- ☑ Abgleich alle fünf Minuten im Worker: nur geänderter Bestand/Preis, bis 25 je Aufruf auf Artikel- und Angebotsebene. Bestand = verkaufbarer Bestand wie im Shop

### Sprint N3 – Bestellungen ☑ (24.12.)

- ☑ Bezahlte eBay-Bestellungen (geändert seit dem letzten Lauf, 10 min Überlappung) als Bestellung „bezahlt“ mit Zeichen „eBay“, Steuer je Variante, Bestandsbuchung; doppelt kommt nichts an. Reicht der Bestand nicht, kommt die Bestellung trotzdem mit Hinweis
- ☑ Keine Bestellbestätigung von wawisys (die schickt eBay), Rechnung und Versandmail wie im Shop. Storno bei eBay vor dem Versand → Storno in wawisys mit Bestand zurück; in wawisys selbst lässt sich eine eBay-Bestellung nicht stornieren

### Sprint N4 – Versand ☑ (24.12.)

- ☑ Versendet in wawisys → Versand an eBay mit Sendungsnummer und Versanddienst (DHL, Deutsche Post, DPD, Hermes, GLS, UPS), sonst nur „versendet“; genau einmal
- ☑ Tests: eBay-Formate ohne Netz (Anmeldung, Angebot, Bestand, Bestellung, Versand, Signatur), DB (Verbindung, RLS, Abgleich, Import, Mangel, Storno, Versand, Kontolöschung), Browsertest Einstellungen
  **Done:** Mit eBay-Sandbox-Konto: verbinden, Artikel einstellen, Kauf in der Sandbox → Bestellung in wawisys, Bestand sinkt im Shop, versenden → eBay zeigt die Sendungsnummer. ☐ offen – braucht Lens Schlüsselsatz

### Sprint N5 – Amazon verbinden ☑ (24.12.)

- ☑ Kanal `amazon` in Verbindungen, Angeboten und Bestellungen (Migration 0111). Freigabe über Seller Central Deutschland im Website-Ablauf: Zustimmung → Anmelde-Adresse `/api/amazon/anmelden` (nur zurück zu https-Adressen von Amazon) → Rücksprung `/api/amazon/verbinden` mit state-Cookie; prüft, ob das Konto auf Amazon.de verkauft. Erneuerung einmal im Jahr, Hinweis 30 Tage vorher. App im Entwurf mit `AMAZON_APP_DRAFT`

### Sprint N6 – Amazon-Angebote ☑ (24.12.)

- ☑ Artikel → „Bei Amazon verkaufen“: ASIN je Variante, vorgeschlagen über die EAN (Catalog Items 2022-04-01), eigener Preis; Angebot auf das vorhandene Produkt (`LISTING_OFFER_ONLY`), Amazons Prüfmeldungen am Angebot; löschen. Abgleich alle fünf Minuten: geänderter Bestand und Preis per merge

### Sprint N7 – Amazon-Bestellungen und Versand ☑ (24.12.)

- ☑ Orders 2026-01-01 (die alte Version v0 ist abgekündigt): nur vom Händler versendete, mit Adresse ohne Restricted Data Token; Beträge aus `proceeds` brutto, Steuer getrennt oder enthalten. Kein Kundenkonto für Amazon-Käufer (Amazons Datenschutzregeln). Storno vor dem Versand wird übernommen. Versand mit Sendungsnummer per `confirmShipment` (v0); ohne Nummer Hinweis in der Notiz
- ☑ Tests: Amazon-Formate ohne Netz, DB (Import ohne Kundenkonto, getrennt von eBay), Browsertest `e2e/amazon.spec.ts` gegen einen Nachbau von Seller Central, LWA und SP-API
  **Done:** Mit Lens App im Entwurf und eigenem Seller-Central-Konto: verbinden, Angebot per EAN, Kauf → Bestellung in wawisys, Bestand sinkt, versenden → Amazon zeigt die Sendungsnummer. ☐ offen – braucht Lens App im Solution Provider Portal

### Sprint N8 – OTTO verbinden ☑ (Len, 29.12.: „OTTO-Vorgabe + Abweichung“, „Feld beim Versand“, „Felder aus der Kategorie“, „Ein PR, drei Sprints“)

- ☑ Kanal `otto` in Verbindungen, Angeboten und Bestellungen (Migration 0135). App in OTTO Partner Connect (OTTO Market Apps): Installationslink mit state → Post-Installation-Redirect `/api/otto/anmelden` → Anmeldung bei OTTO (Authorization Code, Scopes `installation partnerId`) → `/api/otto/verbinden` holt die Installations-ID. Kein Erneuerungs-Token: Entwickler-Token (Client Credentials) → Installations-Token für 30 Minuten, nur im Speicher. „App schon installiert – anmelden“ für erneutes Verbinden
- ☑ Einstellungen → Marktplätze → OTTO: Versandprofil (ShippingProfiles V1) und Produktsicherheit (GPSR): Händler vorbefüllt aus dem Firmenprofil, E-Mail oder Website Pflicht, Rolle Händler bzw. Händler und Hersteller

### Sprint N9 – OTTO-Angebote und Bestand ☑ (29.12.)

- ☑ Artikel → „Bei OTTO verkaufen“: OTTO-Kategorie und Marke suchen (Listen von OTTO, einen Tag zwischengespeichert), Merkmale der Kategorie als Felder (Auswahl bei festen Werten, wichtige zuerst), Optionen der Varianten gehen je Variante mit, abweichender Hersteller je Artikel, Preis je Variante. Lebensmittel-Kategorien mit Angaben zum Lebensmittelunternehmer statt Produktsicherheit
- ☑ Products V5 asynchron: Übertragung → Vorgang; angenommen → Versandprofil und online, abgelehnt → Grund an der Variante. Bilder als JPG (die Storefront macht sie beim ersten Abruf aus dem WebP); EAN Pflicht, nicht mit 2
- ☑ Abgleich alle fünf Minuten: Bestand bis 200 SKUs je Aufruf (Availability V1), Preis nur, wenn geändert; abschalten und wieder anbieten je Variante (OTTO löscht nicht)

### Sprint N10 – OTTO-Bestellungen und Versand ☑ (29.12.)

- ☑ Orders V4 (geändert seit dem letzten Lauf, 10 min Überlappung): ANNOUNCED wartet, PROCESSABLE kommt als „bezahlt“ mit Zeichen „OTTO“; Stücke je SKU zusammengefasst, stornierte Positionen fallen weg, Versandkosten aus `initialDeliveryFees`. Kein Kundenkonto (Rechnungsadresse nur mit Weiterleitungsadresse). Alles storniert vor dem Versand → Storno in wawisys
- ☑ Versand mit Sendungsnummer und Retouren-Sendungsnummer (Feld beim Versenden, nur bei OTTO-Bestellungen; DHL, Hermes, GLS) per Shipments V1, je Teilsendung die passenden Positionen; ohne eins von beiden Hinweis in der Notiz, Meldung in OTTO Partner Connect
- ☑ Tests: OTTO-Formate ohne Netz, DB (Import ohne Kundenkonto, Retouren-Sendungsnummer, laufende Übertragung), Browsertest `e2e/otto.spec.ts` gegen einen Nachbau von Partner Connect und der OTTO Market API
  **Done:** Mit Lens App in der OTTO-Sandbox: installieren, Artikel übertragen (OTTO nimmt an), Testbestellung → Bestellung in wawisys, Bestand sinkt, versenden mit Retoure → OTTO zeigt den Versand. ☐ offen – braucht Lens App in OTTO Partner Connect (Sandbox Apps)

### Sprint N11 – eBay-Variantengruppen ☑ (Len, 29.12.: „Automatisch ab 2 Varianten“, „Knopf ,Als Gruppe neu einstellen'“, „Häkchen je Variante“)

- ☑ Artikel mit mindestens zwei Varianten gehen als ein Angebot mit Auswahl zu eBay (Inventory API `inventory_item_group`, `publish_by_inventory_item_group`, `withdraw_by_inventory_item_group`): Kategorie und Merkmale für den Artikel, Häkchen und Preis je Variante, Optionen als `variesBy` und als Merkmal je Variante, Bildwechsel mit der ersten Option bei Variantenbildern. Abgewählte Varianten verlassen die Gruppe, ihr Angebot wird gelöscht
- ☑ Laufende Einzelangebote bleiben; „Als Gruppe neu einstellen“ beendet und löscht sie und stellt die Gruppe ein. Keine Migration: `details.groupKey` an den Angeboten; Bestand, Preis, Bestellungen und Versand weiter je SKU
- ☑ Tests: Gruppen-Formate ohne Netz, Browsertest `e2e/ebay.spec.ts` (neue Gruppe ohne L, Preis je Variante, beenden; Einzelangebote umstellen)
  **Done:** Mit Lens eBay-Sandbox: Artikel mit Größen als Gruppe einstellen, bei eBay die Auswahl sehen, eine Größe kaufen → Bestellung in wawisys mit der richtigen Variante. ☐ offen – braucht Lens Schlüsselsatz

### Sprint N12 – Befristete Rabatte auf Marktplätzen ☑ (Len, 01.01.: „danach weiter mit dem nächsten Sprint“)

- ☑ Schalter je verbundenem Marktplatz (Einstellungen → Marktplätze, `settings.sales`, von Haus aus aus, keine Migration): laufende Rabatte (M19, M20) gehen mit dem Abgleich zu eBay, Amazon und OTTO, nach dem Ende wieder der normale Preis
- ☑ Ohne eigenen Marktplatzpreis gilt der Rabattpreis aus dem Shop, ein eigener Preis sinkt um denselben Prozentsatz. Übertragen wird nur der Preis, kein Streichpreis
- ☑ Ein Preis für alle Wege (`channelPriceSql`): Abgleich, Einstellen, Aktualisieren. OTTO nimmt Übertragungen verzögert an – wawisys merkt sich den geschickten Preis (`details.taskPrice`) und korrigiert, wenn der Rabatt dazwischen endet
- ☑ Tests: DB (`marketplace.db.test.ts`), Browsertest `e2e/ebay.spec.ts` gegen den Nachbau
  **Done:** eBay-Angebot zu 12,00 €, Rabatt 20 % läuft, Schalter an → eBay bekommt 9,60 €, nach dem Ende wieder 12,00 €. ☑ im Browsertest gegen den Nachbau; ☐ mit echten Konten (Len)

### Später

- eBay-Benachrichtigungen statt Abfrage
- OTTO: mehrere Retourenadressen (`returnAddressCarrierId`), Retouren und Rückerstattungen über die Returns-API, Sendungen mit Spedition

## Phase Q – SEO-Bereich (Len, 29.12.: „Felder + Prüfung“, Regeln nach wanalyse)

### Sprint Q1 – SEO-Felder und Onpage-Prüfung ☑ (29.12.)

- ☑ Eigener SEO-Titel und eigene Meta-Beschreibung für Startseite, Kategorien, Artikel, Seiten und Beiträge (Migration 0136: `seo_title`, `seo_description` an `shops`, `categories`, `products`, `content_pages`). Leer = wie bisher („Name · Shop“, Anfang der Beschreibung bzw. Auszug). Eigener Titel steht ohne „· Shop“; Kategorien ab Seite 2 behalten „Name – Seite n“. Die Beschreibung der Startseite gilt für alle Seiten ohne eigene
- ☑ Menüpunkt „SEO“ (Recht `shop:design`): Prüfung aller veröffentlichten Seiten aus den Daten (`packages/db/src/seo-rules.ts`, Kennungen aus dem wanalyse-Katalog): Titel fehlt/zu lang (ca. 580 px)/zu kurz (< 20 Zeichen)/doppelt/gleich H1 (T04–T06, I05), Meta-Beschreibung fehlt/von der Startseite geerbt/zu lang (ca. 1000 px)/zu kurz (< 70)/doppelt (T07–T09), H1 > 70 Zeichen (T36), wenig Text (Artikel < 100, Seiten < 250 Wörter; I04), Bilder ohne Alt-Text bzw. Alt > 125 Zeichen (I06, I14), Adresse > 115 Zeichen bzw. mit Großbuchstaben/Unterstrich (T27, T28), Seiten ohne Suchmaschinen (T14). Jeder Befund verlinkt zum Beheben
- ☑ Bearbeiten je Seite mit Google-Vorschau und Längenbalken (Zeichen und ungefähre Pixel, Arial 20/14 px)
- ☑ Tests: Regeln ohne Datenbank, DB (Übersicht, Felder speichern, Mandantentrennung), Browsertest `e2e/seo.spec.ts`
  **Done:** Im Demo-Shop einen Befund beheben, im Shop den neuen Titel im Browser-Tab sehen.

### Sprint Q2 – Hauptkeyword ☑ (Len, 29.12.: „Hauptkeyword setzen und prüfen, ob es in Titel und Beschreibung steht“)

- ☑ Feld „Hauptkeyword“ je Seite (Migration 0137: `seo_keyword` an `shops`, `categories`, `products`, `content_pages`), live geprüft beim Tippen: im Titel, in der Meta-Beschreibung, in der Überschrift (H1), in der Adresse (Umlaute wie im Slug), im Text (Artikelbeschreibung, Seiten ohne Abschnitte). Treffer ohne Groß-/Kleinschreibung, Bindestrich = Leerzeichen, alle Wörter in beliebiger Reihenfolge zählen
- ☑ Prüfung: kein Hauptkeyword (Hinweis), nicht im Titel bzw. in der Beschreibung (Warnung), nicht in H1, Adresse oder Text (Hinweis), dasselbe Keyword auf mehreren Seiten (Warnung, Kannibalisierung)
- ☑ Tests: Regeln, DB, Browsertest `e2e/seo.spec.ts`

### Sprint Q3 – Marke, SEO-Felder über die API, Preisangaben ☑ (Len, 29.12.)

- ☑ Marke je Artikel (Migration 0138: `products.brand`) in Admin, REST-API und Claude-Verbindung. Strukturierte Daten nennen sie nur, wenn sie eingetragen ist (vorher stand dort der Shopname); der ChatGPT-Feed nimmt die Marke des Artikels zuerst, sonst die aus den Einstellungen
- ☑ `seo_title`, `seo_description` und `seo_keyword` (Hauptkeyword) der Artikel über REST-API und Claude-Verbindung lesen und setzen; ohne Angabe unverändert, leer = automatisch
- ☑ Strukturierte Daten: eine Variante = `Offer` mit festem Preis, mehrere = `AggregateOffer` mit Preisspanne
  **Done:** Marke eintragen und im Rich-Results-Test sehen. ☐ Rich-Results-Test nach dem Ausrollen

### Sprint Q4 – GEO: häufige Fragen und KI-Suchmaschinen ☑ (Len, 29.12.: „GEO für KI-Suchmaschinen, FAQ je Seite und Artikel, auch für den Claude-Schlüssel“; Fragen nach wanalyse GEO-3)

- ☑ Häufige Fragen je Seite (Migration 0139: `seo_faq` jsonb an `shops`, `categories`, `products`, `content_pages`; höchstens 10, Frage ≤ 200, Antwort ≤ 1200 Zeichen). Bearbeiten im SEO-Bereich je Seite
- ☑ Shop zeigt die Fragen aufklappbar unter Startseite, Kategorie, Artikel, Inhalts- und Landingpage sowie Blogbeitrag, dazu `FAQPage` als strukturierte Daten (nur sichtbare Fragen)
- ☑ GEO-Prüfung: keine Fragen (G01), weniger als 3 (G02), Antwort unter 60 (G03) bzw. über 800 Zeichen (G04), Frage ohne „?“ (G05)
- ☑ `/llms.txt` je Shop automatisch: Beschreibung, Fragen der Startseite, Kategorien, Artikel (bis 300), Seiten und Blog mit einem Satz; nur geöffnete, aufgenommene Shops, ohne Seiten „nur für Mitglieder“
- ☑ Schalter „KI-Crawler“ (Migration 0139: `shops.ai_crawlers`): aus = robots.txt sperrt GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, Claude-User, anthropic-ai, PerplexityBot, Perplexity-User, Google-Extended, Applebot-Extended, CCBot, meta-externalagent, Bytespider; Google und Bing bleiben frei
- ☑ Claude-Verbindung: `wawisys_seo_read` (alle Seiten mit Feldern, Fragen und Befunden) und `wawisys_seo_update` (Titel, Beschreibung, Hauptkeyword, Fragen je Seite) mit dem Recht `shop:design`
- ☑ Tests: Regeln, DB, llms.txt, robots.txt, Werkzeuge, Browsertest `e2e/seo.spec.ts`
  **Done:** Für einen Artikel drei Fragen eintragen, im Shop aufklappen und im Rich-Results-Test als FAQ sehen.

### Sprint Q5 – Suche nach Herstellernummer ☑ (Len, 30.12.: „Supersuche nach Keywords und Artikelnummer, auf die Startseite; die Nummer muss auf jeder Produktseite stehen“)

- ☑ Je Artikel Herstellernummern (OE-Vergleich), passende Gerätemodelle und unsichtbare Suchwörter (Migration 0141: `products.part_numbers`, `fits_models`, `search_keywords`) in Admin, REST-API und Claude-Verbindung
- ☑ Suche: Trennzeichen egal, Teil der Nummer ab 4 Zeichen, genaue Nummer zuerst („Beste Treffer“), Tippfehler werden nur bei Wörtern ohne Ziffern ausgeglichen
- ☑ Vorschläge beim Tippen (`/suche/vorschlaege`, 120 Anfragen je Minute und IP), auch ohne JavaScript weiter als normales Formular nutzbar
- ☑ Abschnitt „Suche“ für die Startseite; Nummern und Modelle auf der Produktseite; strukturierte Daten als `additionalProperty`, nicht als `mpn`
  **Done:** Nummer vom alten Teil auf der Startseite eintippen und beim richtigen Artikel landen.

### Sprint Q6 – App „Google Shopping“ ☑ (Len, 30.12.: „Eigene App, offene URL“, „Versand im Merchant Center“)

- ☑ App „Google Shopping“ im Katalog (Recht `products:read`); installiert = Feed an, keine Tabelle
- ☑ Produktfeed `/google-shopping.xml` (RSS 2.0, g:-Attribute) für Google Merchant Center, auch für Meta-, Pinterest- und Microsoft-Kataloge: je Variante ein Eintrag mit `item_group_id`, eigenem Link `?variante=SKU` (die Produktseite wählt sie vor), Farbe/Größe/Material/Muster aus den Optionen, EAN als `gtin` (sonst `identifier_exists` no), Marke nur aus dem Artikel, Grundpreis (`unit_pricing_measure`), Versandgewicht, Kategorie als `product_type`
- ☑ Ohne Versandkosten im Feed – die stellt der Händler im Merchant Center ein; Hinweis auf den Bewertungsfeed für Sterne
- ☑ Admin-Seite mit Feed-URL, Zählung (ohne Marke, ohne EAN, ausgeschlossen, übersprungen) und Vorschau
- ☑ Tests: Feed ohne Datenbank, DB, Browsertest `e2e/google-shopping.spec.ts`
  **Done:** ☐ Feed-URL im Merchant Center von Roboteile ohne Fehler abgerufen (Len)

### Sprint Q7 – Fragen direkt am Artikel, Bilder ersetzen ☑ (Len, 30.12.: „die Funktion zum manuellen Erstellen muss auch unter dem jeweiligen Artikel im Backend“)

- ☑ „Häufige Fragen (GEO)“ auf der Artikelseite mit eigenem „Fragen speichern“ (Recht `products:write`), dieselben Daten wie im SEO-Bereich. Keine Migration
- ☑ Befunde G01–G05 führen dorthin, wo die Fragen stehen: Artikel zur Artikelseite, alles andere in den SEO-Bereich (vorher zur Kategorien- bzw. Artikelseite ohne Feld)
- ☑ REST-API und Claude-Verbindung: `faq` beim Artikel lesen und setzen
- ☑ REST-API: Bild ersetzen (`PUT /products/{id}/images/{image_id}`, Platz, Variante und Alt-Text bleiben) und löschen (`DELETE`)
- ☑ Shop: Die Galerie nimmt das Seitenverhältnis des Titelbilds (4:5 bis 16:9), Bilder werden nicht mehr beschnitten
- ☑ Shop, Feinschliff: Option mit nur einem Wert steht als Text da (kein durchgestrichener Knopf bei „ausverkauft“), Abstand über „Häufige Fragen“, lange Kategorienamen brechen am Handy um
  **Done:** Am Artikel fünf Fragen eintragen und im Shop unter dem Artikel aufklappen.

### Sprint Q8 – Top-Leiste, Handy-Menü, beliebte Suchen, Fußzeile ☑ (Len, 30.12.: „Top Navigation fehlt generell … mit Icons und oder auch eine Laufschrift“)

- ☑ Menü → „Top-Leiste“: bis zu sechs Hinweise mit Icon und Link, stehend oder als Laufschrift, eigene Farbe (`shop_frames`, Migration 0143, RLS)
- ☑ Handy: Die Leiste mit Kategorien unter dem Logo entfällt; dafür Menüknopf mit Seitenleiste, Untermenüs zum Aufklappen und „Mein Konto“
- ☑ Abschnitt „Suche“: Beispiele als kleine farbige Links in höchstens zwei Zeilen; „Beliebtes aus dem Shop, dann eigene“ oder „Nur eigene Beispiele“
- ☑ Beliebt = meistgesucht, angeklickt und gekauft in 60 Tagen (`shop_popular`): nur Summen je Tag ohne Besucherdaten, nur Suchen mit Treffern, ohne Bots
- ☑ Menü → „Fußzeile gestalten“: Text, Adresse, Überschriften, soziale Netzwerke, Copyright-Zeile; Links als Spalten statt in einer Reihe
  **Done:** Laufschrift mit Icon anlegen, am Handy das Menü öffnen, nach einem Teil suchen und es unter dem Suchfeld wiederfinden.

### Sprint Q9 – Herstellernummer per Handy-Kamera suchen ☑ (Len, 30.12.: „beim Suchen-Button auch ein Kamera-Button … Foto vom Handy der Herstellernummer des Geräts … das Bild darf nicht abgespeichert werden, nur die Nummer lesen“; „Text + Barcode“, „Auswahl antippen“, „Abschnitt Suche + Suchseite, Schalter“)

Ziel: Der Kunde fotografiert das Typenschild seines Geräts und findet das passende Teil, ohne die Nummer abzutippen. Baut auf Q5 (Suche nach Herstellernummer) und dem Lager-Scanner (M14) auf.

- ☑ **Datenschutz zuerst:** Live-Kamera per `getUserMedia`, Standbild nur in einem Canvas außerhalb der Seite (kein `<input capture>`), nach dem Lesen geleert, Kamera-Track sofort gestoppt. Kein Upload, keine Datei, kein Tracking des Bildes; zum Server geht nur die angetippte Nummer (`/suche?q=…`) und die Trefferzahl über `/suche/vorschlaege` (wie beim Tippen, mit Ratenbegrenzung). Hinweis im Sucher: „Das Foto verlässt dein Handy nicht …“
- ☑ **Erkennung im Browser:** `tesseract.js` 7 (Apache-2.0, LSTM, Sprachdaten `eng` best_int aus `@tesseract.js-data/eng`) und `barcode-detector` (zxing-wasm, wie M14). Alles vom eigenen Origin unter `/ocr/`: `scripts/copy-ocr.mjs` kopiert die Dateien (~15 MB, nicht im Repo, `.gitignore`) vor `next dev`/`next build`, Dockerfile übernimmt `public/`, Proxy lässt `/ocr/` durch, Cache eine Woche. Worker ohne Blob (`workerBlobURL: false`). Lädt erst beim Tipp auf den Kamera-Knopf (dynamischer Import). Test `ocr-assets.test.ts` (Pfade, zxing-Prüfsumme, Hauptversion Kern = tesseract.js)
- ☑ **Kandidaten statt Rohtext:** `partNumberCandidates(text)` (Vitest): Nummern ab 4 Zeichen mit Ziffern, Trennzeichen innerhalb einer Nummer zusammen, kurze Kürzel davor dazu („LC 140S“), Verwechsler O/I/S/B/… nur zwischen zwei Ziffern, Beschriftungen (`Art.-Nr.`, `Type`, `Model`, `P/N`, `PNC`, auch in der Zeile darüber) vorn, Seriennummern hinten, Jahreszahlen/Einheiten/IP-Schutzarten raus, doppelte weg, höchstens 6; Barcodes ohne Adressen (`barcodeCandidate`)
- ☑ **Auswahl antippen:** Nummern als Links (≥ 44 px) mit „x Treffer“, Nummern mit Treffern vorn. Ohne Nummer „Keine Nummer erkannt – näher ran, Licht an, oder Nummer eintippen.“, Knopf „Nochmal“
- ☑ **Wo:** Kamera-Knopf neben „Suchen“ in `SearchForm` mit `large` (Abschnitt „Suche“, Suchseite), nicht im Kopf. Schalter „Kamera-Knopf zeigen“ im Abschnitt „Suche“ (Standard aus); die Suchseite zeigt ihn, wenn ein sichtbarer Such-Abschnitt (Startseite oder Landingpage) ihn eingeschaltet hat. Ohne Kamera/`mediaDevices` und ohne JavaScript kein Knopf
- ☑ **Shop-Header:** `Permissions-Policy` `camera=(self)`, CSP `script-src` + `'wasm-unsafe-eval'` (`csp.test.ts`)
- ☑ **Barrierefreiheit:** Sucher als modaler `<dialog>` (Fokus bleibt drin, Esc schließt), „Schließen“, Ergebnis per `aria-live`; Tippen bleibt immer möglich
- ☑ **Tests:** `part-number-candidates.test.ts` (Husqvarna PNC, Gardena Art.-Nr. darüber, Worx-Modell, Seriennummer hinten), `ocr-assets.test.ts`, `csp.test.ts`, Browsertest `apps/storefront/e2e/kamera-suche.spec.ts` mit Fake-Kamera (Typenschild als Y4M aus `e2e/typenschild.ts`): ohne Schalter kein Knopf, Nummer erkannt mit „1 Treffer“, Antippen → Suchseite mit Treffer, Kamera aus, nur GET ohne Inhalt an den eigenen Server, Texterkennung vom eigenen Server
- ☑ **Hilfe** (Artikel → Kamera-Suche), **Blogbeitrag** `/blog/ersatzteil-per-foto-finden`; Video später
  **Done:** Am Handy im Demo-Shop auf „Kamera“ tippen, ein Typenschild fotografieren, die erkannte Nummer antippen und beim passenden Teil landen – im Netzwerk-Tab steht nur die Suchanfrage, kein Bild.

### Sprint Q10 – Videos in der Artikelgalerie, Abschnitt „Video“ ☑ (Len, 31.12.: „Bildergalerie auch mit Video möglich bei Artikeln. Komponente beim Design auch ein YouTube-Video einfügen können“; „YouTube/Vimeo + eigenes MP4“, „Frei sortierbar“, „Video mit Titel/Text, Layout wählbar“)

- ☑ **Datenmodell:** Tabelle `product_videos` (Migration 0147, RLS), Art `youtube`/`vimeo` (nur ID) oder `file` (Pfad mit Endung); Prüfung in der Tabelle, dass genau eine Quelle gesetzt ist. Eigene Tabelle, damit Feeds und Marktplätze, die `product_images` lesen, nie ein Video bekommen. `position` teilt sich die Reihe mit den Bildern (`nextMediaPosition`), `reorderProductMedia` sortiert gemischt, `mergeGallery` mischt für die Anzeige – das Titelbild bleibt ein Bild. Höchstens 5 Videos je Artikel
- ☑ **Link lesen:** `parseVideoLink` (`content-rules.ts`) für youtu.be, watch?v=, shorts/, embed/, live/, youtube-nocookie.com, vimeo.com/…, player.vimeo.com/video/… und reine IDs; fremde Hosts und falsche IDs fallen weg
- ☑ **Eigene Datei:** PUT `/api/artikel/[id]/videos`, gestreamt wie die Downloads (S8), höchstens 50 MB, MP4/WebM an den ersten Bytes erkannt (`sniffVideo`), sonst gelöscht. `/media` liefert Videos mit Range-Anfragen (`videoResponse`, nötig für Safari auf dem iPhone) aus Admin und Shop
- ☑ **Vorschaubilder:** `/media/_video/<anbieter>/<id>` – der Server holt das Bild einmal von `i.ytimg.com` bzw. über Vimeo-oEmbed (nur `i.vimeocdn.com`), höchstens 2 MB, nur JPEG/WebP/PNG, und legt es im Speicher ab; Fehlschläge eine Stunde nicht wiederholen. Der Browser des Kunden spricht bis zum Tipp nicht mit YouTube oder Vimeo
- ☑ **Admin:** Galerie-Verwaltung mit Bildern und Videos in einer Reihe (Pfeile, Ziehen), „Video verlinken“, „Video hochladen“, Beschreibung je Video; beim Löschen des Artikels gehen eigene Dateien mit
- ☑ **Shop:** Galerie mit Videos (eigene Datei mit `controls`, YouTube/Vimeo über `ConsentEmbed` mit Vorschaubild, „Video abspielen“ startet sofort), Punkte unter der Galerie zeigen Videos als ▶
- ☑ **Abschnitt „Video“** (`video`, Gruppe Inhalt): Link, Überschrift, Text, Knopf, Aufbau „Video groß“ oder „Video neben dem Text“, Seite, eigenes Vorschaubild aus den Medien
- ☑ **Tests:** `content-rules.test.ts`, `catalog-rules.test.ts`, `video.test.ts` (Erkennung, Range, Vorschaubild mit festem Host), `catalog.db.test.ts` (Reihe, Titelbild, Quelle, Tenant), Browsertest `apps/admin/e2e/artikel-video.spec.ts`: Link und MP4 anhängen (falsche Datei, falscher Link abgelehnt), Shop zeigt beide, MP4 mit 206, nichts von YouTube vor dem Tipp, danach youtube-nocookie mit autoplay; Abschnitt unter der Produktseite
- ☑ **Hilfe** (Artikel, Seiten gestalten), **Blogbeitrag** `/blog/produktvideo-im-online-shop`
  **Done:** Am Artikel einen YouTube-Link einfügen und ein kurzes MP4 hochladen, beides zwischen die Bilder schieben – im Shop stehen die Videos in der Galerie, YouTube lädt erst nach dem Tipp.

### Sprint Q11 – Beschreibungstext für Kategorien ☑ (Len, 31.12.: „Kurz oben, lang unten“, „Einfache Auszeichnung“, „Eigene Kategorie-Seite“, „Nur auf Seite 1“)

- ☑ **Datenbank:** `categories.intro` (höchstens 300 Zeichen, reiner Text) und `categories.description` (höchstens 20 000 Zeichen, Textformat der Inhaltsseiten), Migration 0149; `getCategory`, `setCategoryTexts` (nur angegebene Felder)
- ☑ **Admin:** eigene Seite `/artikel/kategorien/[id]` mit Name, Einleitung, Text und Formathilfe, Links „Im Shop ansehen“ und zum SEO-Bereich; in der Liste „Text schreiben“ bzw. „Text bearbeiten“. SEO-Befunde zu Kategorien führen dorthin
- ☑ **Shop:** Einleitung unter der Überschrift, Text mit Zwischenüberschriften (H2), fett und Links unter den Artikeln vor Abschnitten und FAQ – beides nur auf Seite 1. Ohne eigene Meta-Beschreibung nimmt die Seite die Einleitung, sonst den Anfang des Textes; `/llms.txt` ebenso
- ☑ **SEO-Prüfung:** Einleitung und Text zählen für „Hauptkeyword im Text“ (ohne Text wie bisher nicht geprüft), keine Mindestlänge
- ☑ **REST-API** `GET /api/v1/categories`, `GET`/`PATCH /api/v1/categories/{id}` (products:read/products:write); **Claude** `wawisys_list_categories`, `wawisys_update_category`
- ☑ **Tests:** `seo.db.test.ts` (speichern, Keyword im Text, nur ein Feld, fremder Mandant), Browsertest `apps/admin/e2e/kategorie-text.spec.ts` (zu langer Text abgelehnt, Einleitung oben, H2/fett/Link unten, Meta-Beschreibung), **Hilfe**, Blog
  **Done:** Bei einer Kategorie „Text schreiben“, zwei Sätze und einen Absatz mit Zwischenüberschrift speichern – im Shop steht beides, Google bekommt die Einleitung als Beschreibung.

### Später

- Fragen-Vorschläge aus wanalyse (DataForSEO „Ähnliche Fragen“, GEO-3) direkt im SEO-Bereich
- Hauptkeyword auch in den Abschnitten von Landingpages suchen
- Prüfung gegen die ausgelieferte Seite (H1/H2 aus dem HTML, Ladezeit) über wanalyse
