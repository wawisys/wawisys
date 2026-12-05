# Abos für Händler – Konzept (Nachbau von „Seal Subscriptions“)

Stand 27.10.2026 · Auftrag von Len: „die App nachbauen, alle Features scannen, Sprintplan für
Claude Code – alles kostenlos“. Vorbild ist
[Seal Subscriptions](https://apps.shopify.com/seal-subscriptions?locale=de) (Shopify, 4,9 Sterne,
gut 3.100 Bewertungen, Tarife 0–24,95 $/Monat). Sprints: Phase S in [SPRINTPLAN.md](SPRINTPLAN.md).
Entscheidungen stehen am Ende.

## Ziel

Händler verkaufen in ihrem wawisys-Shop **wiederkehrende Lieferungen und Mitgliedschaften**
(Kaffee alle 4 Wochen, Futter monatlich, Abo-Box, Mitgliedschaft mit Rabatt). Kunden schließen
das Abo im normalen Checkout ab, verwalten es ohne Passwort über einen Link und kündigen mit einem
Klick. wawisys erzeugt jede Verlängerung als normale Bestellung – mit Lagerbuchung, Zahlung,
Rechnung und Versand wie bisher.

**Alles kostenlos:** Jede Funktion, die Seal auf vier Tarife verteilt, ist in wawisys in jedem
Tarif enthalten – ohne Grenze bei der Zahl der Abos, ohne Transaktionsgebühr, ohne Branding.

## Begriffe (wichtig wegen Verwechslung)

| Begriff                      | Bedeutung                                                              | Tabelle                                        |
| ---------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| **Tarif**                    | Was der Händler wawisys zahlt (PayPal, Phase T)                        | `subscriptions` (gibt es schon)                |
| **Abo-Plan**                 | Angebot im Shop: Intervall, Rabatt, Laufzeit, Vorauszahlung, Probezeit | `selling_plans`                                |
| **Abo (Kundenabo)**          | Vertrag zwischen Endkunde und Händler                                  | `subscription_contracts`, `subscription_lines` |
| **Verlängerung / Lieferung** | Ein Zyklus eines Abos; erzeugt eine Bestellung                         | `subscription_cycles`                          |

Im Code nie „subscription“ allein für Kundenabos verwenden – immer `subscription_contract…`.

## Feature-Scan: Seal → wawisys

Quellen: App-Store-Seite, [Feature-Seite](https://www.sealsubscriptions.com/features) und
[FAQ-Liste](https://www.sealsubscriptions.com/articles/frequently-asked-questions-list) (27.10.).
Spalte „Seal-Tarif“ zeigt, wo Seal die Funktion einordnet – in wawisys ist alles frei.

### Verkaufen und Preise

| Funktion                                                                       | Seal-Tarif  | Sprint |
| ------------------------------------------------------------------------------ | ----------- | ------ |
| Klassisches Abo (Lieferung und Zahlung je Intervall)                           | Kostenlos   | S1/S2  |
| Prepaid-Abo (z. B. 6 Lieferungen vorab bezahlt)                                | Kostenlos   | S7     |
| Abo-Rabatt „Im Abo kaufen und sparen“ (%, Betrag, Festpreis)                   | Kostenlos   | S1     |
| Gestaffelte Rabatte (z. B. 1.–3. Lieferung 10 %, danach 15 %)                  | Kostenlos   | S1     |
| Treuerabatt ab der n-ten Verlängerung                                          | Kostenlos   | S6     |
| Höherer Rabatt bei mehreren Abo-Artikeln                                       | –           | S6     |
| Kostenlose Probezeit mit automatischem Preiswechsel                            | Kostenlos   | S7     |
| Einrichtungsgebühr, Mindestbestellwert fürs Abo                                | –           | S1     |
| Gratis-Geschenk bei erster Bestellung oder zu einer bestimmten Lieferung       | –           | S6     |
| Versand nur bei der ersten Bestellung / gratis im Abo                          | –           | S1     |
| Mindestlaufzeit (Kündigung erst nach n Lieferungen), Ende nach n Lieferungen   | Kostenlos   | S1/S6  |
| Feste Abrechnungstermine (jeden 1., Zeitschriften), Stichtag (Cutoff)          | LEGEND      | S7     |
| Abo-Boxen (kuratiert und „Box selbst zusammenstellen“)                         | Kostenlos   | S7     |
| Geschenk-Abo                                                                   | –           | S7     |
| Mitgliedschaften, shopweiter Mitgliederrabatt, Inhalte nur für Mitglieder      | Kostenlos   | S8     |
| Digitale Abos (Downloads, Zugang)                                              | Kostenlos   | S8     |
| „Jetzt abonnieren“-Knopf (direkt in den Checkout)                              | LEGEND      | S2     |
| Quick-Checkout-Assistent, 1-Klick-Checkout-Links für Mails und Social          | RISING STAR | S9     |
| Rabattcodes für Abonnenten (ein Code je Bestellung, auch für Folgelieferungen) | –           | P2     |

### Shop-Widget

| Funktion                                                                      | Seal-Tarif | Sprint |
| ----------------------------------------------------------------------------- | ---------- | ------ |
| Auswahl „Einmalkauf / Im Abo“ auf der Produktseite, Vorauswahl, „Nur im Abo“  | Kostenlos  | S2     |
| Intervall-Auswahl, Ersparnis und Folgepreis sichtbar, Abo-Vorteile als Liste  | Kostenlos  | S2     |
| Gestaltung über die Design-Tokens des Shops (kein eigenes CSS, siehe Phase G) | Kostenlos  | S2     |
| Abo-Kennzeichnung im Warenkorb, Abo im Warenkorb ändern                       | Kostenlos  | S2     |
| Ohne Seal-Branding                                                            | bezahlt    | –      |

### Abrechnung und Zahlung

| Funktion                                                                   | Seal-Tarif  | Sprint |
| -------------------------------------------------------------------------- | ----------- | ------ |
| Automatische Abbuchung (Mollie-Mandat: Karte, SEPA-Lastschrift, PayPal)    | Kostenlos   | S2/S3  |
| Wiederkehrende Rechnungen statt Abbuchung (Zahlungslink bzw. Vorkasse)     | Kostenlos   | S3     |
| Zeitpunkt der ersten Abbuchung, Abbuchung zu Tag und Uhrzeit               | –           | S3     |
| Fehlgeschlagene Zahlung: Wiederholungen (Anzahl, Abstand), Mahnmails       | Kostenlos   | S3     |
| Kunde aktualisiert seine Zahlungsart per Link                              | Kostenlos   | S4     |
| Versandkosten bei jeder Verlängerung neu berechnen                         | Kostenlos   | S3     |
| Produktpreise automatisch übernehmen (Preis-Sync)                          | RISING STAR | S3     |
| Preis bei Intervallwechsel neu berechnen                                   | SUPERSALE   | S4     |
| Erinnerung vor der Verlängerung (zugleich SEPA-Vorabankündigung)           | SUPERSALE   | S3     |
| Erste Mail erneut senden                                                   | SUPERSALE   | S5     |
| Lagerkontrolle: Verlängerung bei fehlendem Bestand überspringen und melden | Kostenlos   | S3     |

### Kundenportal (ohne Passwort, Magic Link)

| Funktion                                                                          | Seal-Tarif | Sprint |
| --------------------------------------------------------------------------------- | ---------- | ------ |
| Zugang per Magic Link, auch für Gastkunden                                        | SUPERSALE  | S4     |
| Pausieren, Lieferung überspringen, Liefertermin verschieben                       | Kostenlos  | S4     |
| Intervall ändern, Menge ändern, Variante oder Produkt tauschen (mit Tauschrabatt) | SUPERSALE  | S4     |
| Einmal-Artikel zur nächsten Lieferung hinzufügen                                  | –          | S4     |
| Lieferadresse und Zahlungsart ändern                                              | Kostenlos  | S4     |
| Kündigen (Kündigungsbutton nach § 312k BGB)                                       | Kostenlos  | S2/S4  |
| Händler legt fest, welche Aktionen erlaubt sind                                   | Kostenlos  | S4     |

### Kündigung und Kundenbindung

| Funktion                                                                              | Seal-Tarif  | Sprint |
| ------------------------------------------------------------------------------------- | ----------- | ------ |
| Individueller Kündigungsablauf: Grund abfragen, Angebot (Rabatt, Pause, Überspringen) | RISING STAR | S6     |
| Auswertung der Kündigungsgründe, Kundenbindung                                        | LEGEND      | S9     |
| Mindestanzahl Lieferungen vor der Kündigung                                           | Kostenlos   | S6     |

### Verwaltung im Admin

| Funktion                                                                     | Seal-Tarif  | Sprint |
| ---------------------------------------------------------------------------- | ----------- | ------ |
| Abo-Liste mit Suche und Filtern, Detail mit Verlauf, bearbeiten              | Kostenlos   | S5     |
| Abo manuell anlegen (z. B. telefonische Bestellung)                          | Kostenlos   | S5     |
| Zahlungskalender: kommende, übersprungene, fehlgeschlagene Zahlungen         | RISING STAR | S5     |
| Bestandsprognose für die nächsten Verlängerungen, „Bestellungen von morgen“  | Kostenlos   | S5     |
| Massenaktionen: pausieren, Termin verschieben, Intervall/Rabatt/Preis ändern | Kostenlos   | S5     |
| Export der Abos (CSV)                                                        | Kostenlos   | S5     |
| Abo-Bestellungen gekennzeichnet, Kunden mit aktivem/inaktivem Abo markiert   | Kostenlos   | S5/S8  |
| Versandprofile für Abos                                                      | RISING STAR | S1     |

### Auswertung, Mails, Schnittstellen

| Funktion                                                                    | Seal-Tarif | Sprint                    |
| --------------------------------------------------------------------------- | ---------- | ------------------------- |
| Kennzahlen: aktive Abos, MRR, neue, Kündigungen, Abwanderungsrate, Prognose | SUPERSALE  | S9                        |
| Mailvorlagen bearbeiten, Vorschau                                           | Kostenlos  | S9                        |
| REST-API und Webhooks für Abos                                              | Kostenlos  | S9                        |
| Claude-MCP: Abos lesen, Kennzahlen (Seal: Lesezugriff für KI-Agenten)       | Kostenlos  | S9                        |
| Import von Abos aus Seal, Recharge, Appstle, Stripe (CSV)                   | Kostenlos  | S9                        |
| Mehrsprachigkeit (Seal: 18 Sprachen)                                        | Kostenlos  | später (Shop ist deutsch) |

### Bewusst nicht übernommen

- **Shopify POS** – wawisys hat keine Kasse. Kommt, falls es eine Kasse gibt.
- **Partner-Apps** (Klaviyo, Gorgias, Attentive, PageFly, GemPages, Bundler) – angebunden über
  Webhooks und später den App-Marktplatz (Phase F), nicht fest eingebaut.
- **GA4-Tracking** – wawisys-Shops tracken nicht ohne Einwilligung (ENTSCHEIDUNGEN.md).
- **Mehrere Währungen** – wawisys rechnet in Euro.
- **Gutscheinkarten als Zahlungsmittel** – gibt es in wawisys noch nicht.

## Technik in wawisys

- **Zahlung:** Mollie mit Schlüssel je Händler gibt es schon (`apps/storefront/src/lib/mollie.ts`,
  Payments-API). Abos nutzen Mollies Wiederkehr-Zahlungen: Erste Zahlung mit
  `sequenceType: "first"` und Mollie-Kunde → Mandat → jede Verlängerung als
  `sequenceType: "recurring"` vom Server, ohne Kunde. Karte, SEPA-Lastschrift und PayPal (über
  Mollie) liefern Mandate. Mollie-Kunden-ID und Mandats-ID liegen am Vertrag; Kartendaten nie bei
  uns. Vorkasse bleibt als „Rechnungsmodus“: Je Verlängerung eine Bestellung mit Zahlungslink.
- **Takt:** Verlängerungen laufen über die vorhandene Job-Warteschlange (`jobs`, `claim_job()`,
  ENTSCHEIDUNGEN.md, Punkt 9). Ein stündlicher Planer legt fällige Zyklen an; jeder Zyklus ist
  über `(contract_id, cycle_no)` eindeutig, damit nie doppelt gebucht oder abgebucht wird.
- **Bestellung:** Jede Verlängerung nutzt die vorhandene Bestell-Logik (Nummer, Lagerbuchung,
  Rechnung, Mails, Webhook `order.created`) mit `orders.subscription_contract_id`.
- **Kundenportal:** Seite in der Storefront unter `/abo/…`, Zugang über einen gehashten
  Einmal-Link (wie die Statusseite der Bestellung und die Design-Vorschau), Sitzung als Cookie
  mit kurzer Laufzeit. Kein Kundenkonto mit Passwort nötig.
- **Mandantentrennung:** Alle neuen Tabellen mit `tenant_id` und RLS (Regel 1). Der Mollie-Webhook
  findet die Firma über eine schmale `SECURITY DEFINER`-Funktion, wie bei PayPal
  (`subscription_tenant()`).
- **Rechte:** neue Berechtigungen für Abos lesen/schreiben in `packages/db/src/roles.ts`
  (Inhaber, Verwaltung; Versand nur lesen) – Name beim Bau an die vorhandenen anpassen.

## Recht (Deutschland) – vor dem Livegang prüfen lassen ⚠

- **Kündigungsbutton (§ 312k BGB):** Wer Abos online verkauft, braucht eine gut sichtbare
  Schaltfläche „Verträge hier kündigen“, die ohne Login erreichbar ist (Fuß jedes Shops mit Abos)
  und zu einer Bestätigungsseite „jetzt kündigen“ führt; Eingangsbestätigung per Mail. Ein
  Rückhalteangebot (S6) darf die Kündigung nicht erschweren – nur als überspringbarer Hinweis.
  Die „Mindestanzahl Lieferungen“ von Seal geht nur als vorher vereinbarte Mindestlaufzeit.
- **Laufzeit (§ 309 Nr. 9 BGB):** Erstlaufzeit höchstens 2 Jahre; danach nur unbefristete
  Verlängerung mit Kündigungsfrist von höchstens einem Monat.
- **Bestellknopf (§ 312j BGB):** „Zahlungspflichtig abonnieren“; Preis je Lieferung, Intervall,
  Laufzeit und Kündigung direkt über dem Knopf.
- **Preisangaben (PAngV):** Preis je Lieferung und Abrechnungszeitraum, bei Staffel und Probezeit
  auch der spätere Preis.
- **Widerruf:** Bei regelmäßiger Lieferung beginnt die Frist mit der ersten Lieferung
  (§ 356 Abs. 2 Nr. 1 d BGB); Widerrufsfunktion aus C6 erfasst Abos.
- **SEPA-Vorabankündigung:** Erinnerung vor jeder Abbuchung mit Betrag und Datum; Frist in den
  AGB-Mustern verkürzen (z. B. 2 Tage).
- **Probezeit:** Hinweis vor dem Wechsel auf den bezahlten Preis.
- **AGB und Datenschutz** der Händler um Abos ergänzen (Muster in den Rechtstexten aus C6).

## Prompt für Claude Code (VS Code)

Je Sprint einmal, nach Lens Freigabe:

```text
Lies CLAUDE.md, docs/ABOS.md und Phase S in docs/SPRINTPLAN.md. Setze Sprint S<n> um.
Zeig mir zuerst den Plan (Tabellen, Migrationen, Seiten, Tests) und warte auf meine Freigabe.
Danach: pnpm lint && pnpm typecheck && pnpm test && pnpm test:db, Sprint im SPRINTPLAN abhaken,
Commit als feat(s<n>): …
```

## Entscheidungen (Len, 27.10.)

Festgehalten in ENTSCHEIDUNGEN.md, Punkt 45.

1. **Fest eingebaut**, unter Einstellungen → Abos einschaltbar (Standard: aus). Keine eigene App
   im Marktplatz (Phase F).
2. **In jedem Tarif, auch Start, ohne Grenze** bei der Zahl der Abos. Abo-Verlängerungen zählen
   zur Start-Grenze von 20 Bestellungen im Monat – Bestellungen laufen nach T2 ohnehin weiter.
3. **Abbuchungen nur über Mollie** (Karte, SEPA-Lastschrift, PayPal über Mollie). Ohne Mollie
   gibt es nur den Rechnungsmodus; Stripe und PayPal direkt erst, wenn sie im Checkout ankommen.

## Noch offen

1. **Reihenfolge:** S1–S5 ergeben ein vollständiges, verkaufbares Abo. S6–S9 danach nach Bedarf.
2. **Rechtliche Prüfung** der Abo-Texte, des Kündigungsablaufs und der AGB-Muster (Anwalt).
