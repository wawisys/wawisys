# Prompts für Claude Code – Startseite und App-Marktplatz

26.10.2026 · Vorlagen: [startseite.html](startseite.html) und [marktplatz.html](marktplatz.html)
(im Browser öffnen, laufen ohne Build). Aufbau und Tonalität nach dem Vorbild von wytboard.com:
weiße und hellgraue Sektionen im Wechsel, Browser-Mockup im Hero, Karten mit kleinen animierten
Vorschauen, Pill-Tabs, FAQ, volle Markenfarbe als Abschluss-CTA, Footer mit vier Spalten.
Farben, Radien und Schriften sind die wawisys-Tokens aus `packages/ui/src/styles.css`.

Zwei Prompts, nacheinander in je einer eigenen Session.

---

## Prompt 1 – Startseite wawisys.com

```
Baue die Marketing-Startseite für wawisys.com nach der Vorlage docs/design/startseite.html.
Lies vorher CLAUDE.md, docs/KONZEPT.md, docs/DESIGN.md, docs/DEPLOYMENT.md und
docs/ENTSCHEIDUNGEN.md.

Ziel
- Neue App apps/web (Next.js 16 App Router, TypeScript strict, Tailwind 4), ausgeliefert auf
  wawisys.com und www.wawisys.com (www → 308 auf wawisys.com). Statisch gerendert, keine
  Datenbank, kein Login.
- Wenn du statt einer neuen App eine andere Lösung für sinnvoller hältst (z. B. Route-Gruppe in
  apps/admin): erst fragen, dann in docs/ENTSCHEIDUNGEN.md festhalten (Regel 9).

Umsetzung
- Tokens und Fonts nur aus @wawisys/ui (styles.css importieren), Geist + Geist Mono per
  next/font, selbst ausgeliefert. Keine Hex- oder OKLCH-Werte in Komponenten (Regel 5) – fehlt
  ein Token (z. B. Text auf ink: ink-text, ink-muted, ink-line), ergänze es in styles.css mit
  Dark-Mode-Wert und dokumentiere es in docs/DESIGN.md.
- Sektionen in dieser Reihenfolge, je eine Komponente unter apps/web/src/components/landing/:
  Header (sticky, Funktionen · Umzug · Claude · Apps · Preise, Anmelden, „Kostenlos starten“) ·
  Hero mit Browser-Mockup (Dashboard) und Handy-Mockup (Shop „nordfaden“) · Leiste „Umzug in
  einem Lauf von …“ · So funktioniert’s (3 Karten) · Tabs „Für jeden Teil deines Alltags“
  (Bestellungen, Lager, Artikel, Team; WAI-ARIA-Tabs mit Pfeiltasten) · Funktionen (6 Karten) ·
  dunkle Umzug-Sektion mit Fortschritt und 301-Beispielen · Claude-Sektion mit Beispiel-Chat ·
  Apps-Teaser (verlinkt auf /apps) · Made & hosted in Germany · Preise · FAQ (details/summary) ·
  grüne Abschluss-CTA · Footer.
- Die Mockups sind HTML/CSS, keine Bilder, aria-hidden. Animationen nur per CSS und mit
  prefers-reduced-motion abgeschaltet.
- Mobile first: Touch-Ziele ≥ 44 px, auf dem Handy eine Sticky-CTA „Kostenlos starten“, die erst
  nach dem Hero erscheint. Keine horizontale Scrollleiste bei 360 px.
- CTAs: https://app.wawisys.com/signup, Anmelden: https://app.wawisys.com/login,
  Demo: https://demo.wawisys.com.
- Inhalte: Keine erfundenen Kennzahlen, Kundenlogos oder Bewertungen. Preise bleiben [PREIS]
  (Geschäftsmodell ist offen, KONZEPT.md). Quellsysteme als Text, keine fremden Logos.
- SEO: Metadata, Open-Graph-Bild (per next/og), sitemap.xml, robots.txt, Schema.org
  SoftwareApplication. Seite indexierbar (anders als admin).
- Rechtliches: /impressum und /datenschutz als einfache Seiten mit Platzhaltern [TEXT]; kein
  Tracking, kein Cookie-Banner.
- Lighthouse mobil ≥ 95 in allen vier Kategorien.

Deployment
- Dockerfile wie bei admin/storefront, Image ghcr.io/wawisys/wawisys-web, Eintrag in
  .github/workflows und deploy/compose.mittwald.yml, Port 3000, /health.
- Ingress für wawisys.com und www.wawisys.com im mStudio ist ein Schritt für Len: in
  docs/DEPLOYMENT.md unter „Einmalig im mStudio“ ergänzen, nicht selbst versuchen.

Tests und Abschluss
- Vitest: Header-Links, FAQ-Inhalte, Tabs (Pfeiltasten wechseln Panel).
- Ein Playwright-Screenshot bei 390 px und 1440 px zum Vergleich mit der Vorlage.
- pnpm lint && pnpm typecheck && pnpm test && pnpm test:db
- docs/SPRINTPLAN.md: Abschnitt „Marketing-Website“ mit Haken und Done-Kriterium ergänzen.
```

---

## Prompt 2 – App-Marktplatz

```
Baue den App-Marktplatz nach der Vorlage docs/design/marktplatz.html. Lies vorher CLAUDE.md,
docs/KONZEPT.md (Abschnitt „Plugins & App-Store“), docs/DATENBANK.md, docs/ENTSCHEIDUNGEN.md
und packages/db/src/roles.ts.

Rahmen
- Phase F (Apps per OAuth für Drittanbieter) ist noch offen. Diese Aufgabe baut Katalog,
  Oberfläche und Installation für die eigenen Apps von wawisys. Drittanbieter-OAuth, Admin-iFrames,
  Shop-Blöcke und Abrechnung kommen später – plane Schema und Komponenten so, dass sie
  dazukommen können, baue sie aber nicht.
- Offene Entscheidung „App-Modell und Umsatzbeteiligung“ nicht selbst treffen. Preise bleiben
  [PREIS].

Zwei Orte, eine Komponentenbibliothek
1. Öffentlich: wawisys.com/apps und /apps/[slug] in apps/web (statisch aus dem Katalog,
   „Installieren“ führt zu app.wawisys.com/apps/[slug]).
2. Im Backend: app.wawisys.com/apps und /apps/[slug] (apps/admin), erreichbar über
   Mehr → Apps. Zeigt zusätzlich, was im aktuellen Tenant installiert ist, und kann
   installieren/deinstallieren.
- Gemeinsame Komponenten in packages/ui: AppIcon, AppCard, AppStatusBadge, PermissionList,
  CategoryChips. Keine Hex-Werte.

Daten
- Katalog als Code in einem neuen Paket packages/apps (oder packages/db, frag kurz):
  id, slug, name, kurz, beschreibung, kategorie (import | payment | shipping | accounting |
  marketing | ai | shop | channels), anbieter (wawisys | partner), wirktIn (admin | shop),
  status (live | builtin | soon), preis (null = kostenlos), berechtigungen: Permission[],
  ziel (interner Link, z. B. /einstellungen/umzug?quelle=shopify). Zod-Schema für den Katalog.
- Berechtigungen nur aus PERMISSIONS in roles.ts. Für „Bald“-Apps sind in der Vorlage neue
  Scopes markiert (invoices:read, invoices:write, discounts:write, orders:write,
  storefront:blocks) – NICHT anlegen, solange die Funktion fehlt; im Katalog bis dahin leer lassen.
- Neue Tabelle app_installations (id, tenant_id, app_id, granted_permissions, installed_by,
  installed_at, uninstalled_at) mit RLS-Policy in der Migration (Regel 1, Test prüft das).
  Verlauf wie beim Team: nicht änderbar, wer hat wann installiert/entfernt.
- Die Importer und Claude gelten als installiert, wenn bereits ein Import bzw. eine
  Claude-Verbindung existiert – so muss niemand nachträglich „installieren“.

Verhalten
- Liste: Suche (Taste „/“ fokussiert), Kategorie-Chips mit Anzahl, Filter Wirkt in / Anbieter /
  Status / Kostenlos (Desktop-Spalte, auf dem Handy Bottom-Sheet), „Empfohlen“ nur ohne Filter,
  leerer Zustand mit Link „App vorschlagen“, Entwickler-Box (dunkel, ink-Token).
- Detail: Brotkrumen, Icon, Status-Badges, Bildschirmfotos als horizontale Snap-Leiste,
  „Was die App macht“, „Diese App darf“ (Berechtigung + lesen/schreiben), Details, Hilfe.
  Auf dem Handy Sticky-Leiste mit „Installieren“.
- Installieren als Bottom-Sheet (Desktop: Dialog): Tenant-Name, Liste der Berechtigungen,
  Hinweis, Bestätigen. Server-Action mit requirePermission("apikeys:write") – oder einer neuen
  Berechtigung "apps:write" für Inhaber und Verwaltung, wenn du das sauberer findest (dann in
  roles.ts, ENTSCHEIDUNGEN.md und Team-Seite nachziehen). Zod-Validierung, deutsche Fehler.
  Eine App darf nie Berechtigungen bekommen, die die installierende Person selbst nicht hat.
- Status „Eingebaut“ (Mollie, Stripe, PayPal) → Button führt zu /einstellungen/zahlung.
  Status „Bald“ → „Benachrichtigen, wenn verfügbar“ (speichert nur einen Eintrag, keine Mail).
- Deinstallieren entzieht sofort alle Rechte; Verlauf bleibt.

Tests und Abschluss
- Vitest: Katalog-Schema gültig, jede Berechtigung existiert in PERMISSIONS, Filterlogik.
- test:db: RLS auf app_installations (Tenant A sieht Installationen von B nicht), Installation
  mit Rechten über der eigenen Rolle wird abgelehnt.
- Mobile 390 px ohne horizontales Scrollen, Touch-Ziele ≥ 44 px.
- pnpm lint && pnpm typecheck && pnpm test && pnpm test:db
- docs/SPRINTPLAN.md (Sprint F1) und docs/ENTSCHEIDUNGEN.md aktualisieren.
```
