# Design – Vorschlag v1

25.10.2026 · Drei Oberflächen, ein System: Backend (`app.wawisys.com`), Shop-Template
(`<slug>.shops.wawisys.com`), Marketing (`wawisys.com`). Grundlage sind die Tokens in
`packages/ui/src/styles.css`.

## Leitlinien

- **Ruhig statt bunt:** Grün (`brand`) nur für Primäraktion, Erfolg und aktiven Zustand.
- **Daumen zuerst:** Bottom-Navigation (Start, Artikel, Bestellungen, Kunden, Mehr), Primäraktion
  unten, Bottom-Sheets statt Modals, Touch-Ziele ≥ 44 px.
- **Zahlen in Mono:** SKUs, Belegnummern, Beträge in Geist Mono mit `tabular-nums`.
- **Händler-Marke im Shop:** Die Storefront überschreibt nur `brand`, `brand-contrast` und das
  Schriftpaar. Alles andere bleibt neutral.

## Typografie

- Backend + Marketing: **Geist** (400–700) und **Geist Mono** (400/500)
- Shop: drei Schriftpaare zur Wahl, z. B. **Bricolage Grotesque** + Geist (Standard),
  ein Serif-Paar, ein neutrales Paar

## Token-Ergänzungen (Vorschlag)

| Token                | Hell                     | Zweck                                |
| -------------------- | ------------------------ | ------------------------------------ |
| `--color-brand-soft` | `oklch(95% 0.04 160)`    | aktiver Nav-Eintrag, Badge „Bezahlt“ |
| `--color-warning`    | `oklch(75% 0.15 75)`     | niedriger Bestand                    |
| `--color-info`       | `oklch(55% 0.15 250)`    | Badge „Neu“                          |
| `--color-surface-2`  | `oklch(96.5% 0.005 250)` | Tabellenkopf, Hinweisflächen         |
| `--color-ink`        | `oklch(17% 0.01 260)`    | dunkle Marketing-Sektionen, Footer   |

Statusfarben für Bestellungen: Neu = info · Bezahlt = brand · Versendet = neutral · Storniert = danger.

**Umgesetzt am 25.10.:** Die fünf Tokens stehen in `packages/ui/src/styles.css`, mit eigenen Werten
für den Dark Mode (`brand-soft` 30 % .06 160, `warning` 80 % .14 75, `info` 70 % .13 250,
`surface-2` 25 % .012 260, `ink` 13 % .01 260). Schriften per `next/font/google`, selbst
ausgeliefert: Admin Geist + Geist Mono, Shop zusätzlich Bricolage Grotesque für Überschriften
(`font-display`). `.font-mono` setzt `tabular-nums`. Statusfarben als `<Badge tone=…>` in
`@wawisys/ui`. Der aktive Nav-Eintrag nutzt `brand-soft`.

**Ergänzt am 26.10. (Marketing-Seite, `apps/web`):**

| Token                  | Hell                   | Dunkel                 | Zweck                                       |
| ---------------------- | ---------------------- | ---------------------- | ------------------------------------------- |
| `--color-ink-text`     | `oklch(95% 0.005 260)` | wie hell               | Text auf `ink`                              |
| `--color-ink-muted`    | `oklch(70% 0.01 260)`  | wie hell               | Nebentext auf `ink`                         |
| `--color-ink-line`     | `oklch(30% 0.012 260)` | `oklch(25% 0.012 260)` | Linien auf `ink`                            |
| `--color-ink-surface`  | `oklch(21% 0.012 260)` | `oklch(17% 0.01 260)`  | Karten auf `ink`                            |
| `--color-ink-brand`    | `oklch(68% 0.15 160)`  | wie hell               | Akzent auf `ink` (Nummern, Balken, „→ 301“) |
| `--color-brand-text`   | `oklch(44% 0.13 160)`  | `oklch(82% 0.12 160)`  | kleiner grüner Text auf `brand-soft`        |
| `--color-info-text`    | `oklch(46% 0.15 250)`  | `oklch(80% 0.11 250)`  | kleiner blauer Text auf `info`-Tönung       |
| `--color-warning-text` | `oklch(45% 0.12 75)`   | `oklch(82% 0.13 75)`   | Text auf `warning`-Tönung („noch 3“)        |

`brand`/`info` als Textfarbe auf ihrer eigenen Tönung erreichen bei 11–13 px nur ~4,2:1
(Lighthouse); die `-text`-Varianten liegen über 4,5:1. Vorlagen der Seiten: `docs/design/`.

## Prompt für Claude Design

```
Gestalte ein zusammenhängendes Designsystem und Screens für „wawisys“ – eine schlanke
Warenwirtschaft mit Multi-Tenant-Shop für kleine Händler in DE/AT/CH. Sprache: Deutsch, Du-Form.

Stil: ruhig, präzise, modern (Richtung Linear/Stripe-Dashboard, aber wärmer). Viel Weißraum,
1-px-Ränder statt Schatten, Radius 10 px für Controls und 16 px für Karten. Keine Verläufe, keine Emojis.
Farben (OKLCH): bg 98.5% .003 250 · surface weiß · border 91% .006 250 · text 22% .02 260 ·
muted 50% .015 260 · brand 52% .17 160 (Grün) · danger 55% .2 25 · warning 75% .15 75 ·
info 55% .15 250. Dark Mode für jedes Token.
Schrift: Geist für UI, Geist Mono mit Tabellenziffern für SKUs, Belegnummern und Beträge.
Mobile first: Touch-Ziele ≥ 44 px, Bottom-Navigation auf dem Handy, Sidebar am Desktop.

1) Backend (app.wawisys.com), Handy 390 px und Desktop 1440 px:
   - Dashboard: Umsatz heute/30 Tage, offene Bestellungen, niedriger Bestand,
     Checkliste „Noch X Schritte bis zum Livegang“
   - Bestellungen: Liste mit Status-Badges (Neu, Bezahlt, Versendet, Storniert), Filter-Chips,
     Schnellaktion „Als versendet markieren“
   - Artikel-Detail mit Varianten (Größe/Farbe), Preis brutto, Steuersatz 19/7 %
   - Bestand buchen als Bottom-Sheet: Grund (Wareneingang, Korrektur, Schwund), Mengen-Stepper,
     „Bestand danach“
   - Import & Umzug: Fortschritt pro Datentyp, 301-Liste
   - Domain verbinden: DNS-Einträge, Status ausstehend → verifiziert → SSL aktiv → live
2) Shop-Template (mobile first, Lighthouse ≥ 95): Startseite (USP-Leiste, Hero, Kategorie-Kacheln,
   Bestseller-Grid), Kategorie mit Filter-Bottom-Sheet, Produkt mit Swipe-Galerie,
   Varianten-Chips (ausverkauft durchgestrichen), „Nur noch 3“, Sticky Add-to-Cart,
   Warenkorb-Drawer mit Gratis-Versand-Fortschritt, einseitiger Checkout
   (Kontakt → Adresse → Versand → Zahlung über Stripe/Mollie/PayPal) mit
   Button „Zahlungspflichtig bestellen“, Footer mit Impressum, AGB, Widerruf, Datenschutz.
   Händler ändern nur Logo, Markenfarbe und eines von drei Schriftpaaren – zeig die
   Startseite in zwei Markenfarben. Beispielhändler: „nordfaden“ (Merino und Leinen).
3) Marketing-Landingpage (wawisys.com), 1440 px und 390 px: Hero „Dein Lager, dein Shop, deine
   Bestellungen. In einer App.“ mit Desktop- und Handy-Mockup, Leiste „Umzug in einem Lauf von
   Shopify, WooCommerce, Shopware 6, plentyONE, weclapp, CSV“, 6 Funktionskarten, „In 6
   Schritten live“, dunkle Umzug-Sektion mit Import-Fortschritt und 301-Beispiel, Claude-MCP-
   Sektion mit Beispiel-Chat, FAQ, grüne Abschluss-CTA, Footer.
   Keine erfundenen Kennzahlen oder Kundenlogos; Preise als Platzhalter [PREIS].
```
