# Datenbank und Mandantentrennung

## Rollen

| Rolle           | Zweck                                                          | Verbindung                 |
| --------------- | -------------------------------------------------------------- | -------------------------- |
| `wawisys_owner` | besitzt Schema, Tabellen und Funktionen, führt Migrationen aus | `MIGRATION_DATABASE_URL`   |
| `wawisys_app`   | Lesen und Schreiben, **kein** Besitzer, **kein** `BYPASSRLS`   | `DATABASE_URL` beider Apps |

Tabellenbesitzer umgehen Row-Level-Security. Die Apps dürfen deshalb nie als `wawisys_owner`
verbinden. Lokal legt [docker/postgres/init-roles.sh](../docker/postgres/init-roles.sh) beide Rollen und die
Datenbanken `wawisys` und `wawisys_test` an. Auf dem Live-Server dasselbe Skript (ohne die
lokalen Passwörter) einmal als Superuser ausführen.

## Row-Level-Security

- Jede fachliche Tabelle trägt `tenant_id` und die Policy `tenant_isolation`:
  `tenant_id = app_tenant_id()` für Lesen und Schreiben ([Migration 0001](../packages/db/drizzle/0001_rls.sql)).
- `app_tenant_id()` liest `current_setting('app.tenant_id')`. Gesetzt wird es nur über
  `withTenant(db, tenantId, fn)` – `set_config(…, true)` gilt bis zum Ende der Transaktion und
  sickert über den Verbindungspool nicht in andere Anfragen.
- Ohne Kontext ist jede fachliche Tabelle leer und nicht beschreibbar.
- Ein neuer Tenant entsteht im eigenen Kontext: Die ID wird in der App erzeugt, dann gesetzt,
  dann eingefügt (`createTenant`). Es gibt keine Hintertür für „noch kein Tenant“.
- `domains` darf nur auf einen Shop desselben Tenants zeigen (Trigger).
- `order_items.unit_cost` (Einkaufspreis je Stück beim Kauf, für Marge und Rohertrag) setzt der
  Trigger `order_items_cost` über `order_item_unit_cost(variant, selection)` bzw.
  `variant_unit_cost(variant)` (Migration 0114). Die Funktionen laufen als Aufrufer, RLS gilt
  also wie für jede Abfrage – eine fremde Variante hat keinen EK.
- `shipments` und `shipment_items` (Teillieferungen, Migration 0115) sind ein Nachweis: die
  App-Rolle legt Sendungen an, ändert bei `shipments` nur `carrier`, `tracking_number`,
  `return_carrier` und `return_tracking_number` (Retoure für OTTO, Migration 0135) und
  `channel_reported_at` (Meldung an eBay/Amazon/OTTO je Sendung, Migration 0123) und bei
  `shipment_items` nichts. Die letzte Sendung (`final`) legt `shipOrder` an, wenn es vorher
  Teilsendungen gab (`orders.partially_shipped_at`). Ein Etikett gehört über
  `shipping_labels.order_shipment_id` zu einer Teilsendung (L3); ohne Sendung ist es das offene
  Etikett der Bestellung. `order_items.channel_line_id` hält die Position beim Marktplatz.
- `wishlists` und `wishlist_items` (Merkliste, Migration 0116): eine Gast-Liste ist nur über ihre
  ID im Cookie erreichbar (`customer_id` null), eine Konto-Liste über den Kunden (eine je Shop).
  Alte Gast-Listen räumt `delete_stale_wishlists(days)` über alle Firmen ab (SECURITY DEFINER,
  löscht nur Listen ohne Kunde).
- `restock_alerts` (Mail „Wieder da“, Migration 0152): je Variante und Adresse eine Zeile, vom Link
  steht nur der Hash in der Datenbank. `restock_alert_tenants()` (SECURITY DEFINER) gibt dem Worker
  nur die IDs der Firmen mit Wartenden, alles Weitere läuft in `withTenant`.
  `delete_stale_restock_alerts()` (SECURITY DEFINER) löscht Unbestätigtes nach 7 Tagen, Wartende
  nach 12 Monaten und Unzustellbares nach 7 Tagen. `shops.restock_alerts` schaltet das Formular ein.
- `custom_apps` und `custom_app_installations` (eigene Apps, Migration 0154): die App gehört der
  Firma des Entwicklers, die Verbindung der Firma des Kunden, mit einer Momentaufnahme von Name,
  Adressen und Rechten zum Zeitpunkt der Zustimmung. Geheimnis, Code und Zugang stehen nur als Hash
  in der Datenbank. Verbindungen löscht die App-Rolle nie, sie werden beendet (`removed_at`);
  der Trigger `close_custom_app` beendet sie auch, wenn der Entwickler die App löscht.
  `webhook_endpoints.custom_app_installation_id` kennzeichnet Ziele von Apps. `page_url` ist die Seite
  der App in der Verwaltung, `session_secret_encrypted` der Schlüssel für ihren Ausweis (Migration 0156).
- `app_blocks` (Shop-Blöcke von Apps, Migration 0157): je Verbindung und Artikel der letzte Stand.
  Der Shop liest ihn und merkt Fehlendes mit `requested_at` vor, der Worker holt es. Endet die
  Verbindung, werden die Zeilen gelöscht.
- `product_price_tiers` (Staffelpreise, Migration 0117): `group_id` null = Stufe für alle Kunden.
  Der Unique-Schlüssel (Artikel, Gruppe, Menge) ist `NULLS NOT DISTINCT`, damit es je Menge nur
  eine Stufe „für alle“ gibt. Beide Fremdschlüssel laufen mit `tenant_id` (gleiche Firma) und
  löschen mit, wenn Artikel oder Gruppe gelöscht werden.
- `variant_price_tiers` (feste Staffelpreise, Migration 0153): wie `product_price_tiers`, aber je
  Variante mit `price_gross` in Cent. Gelesen werden beide zusammen (`tiersForProducts`).
- `invoice_payments` (Teilzahlungen auf Rechnungen, Migration 0122): Betrag und Tag je
  Zahlungseingang, RLS; die App legt an und löscht (Fehlbuchung), ändert aber nicht. Die Summe
  steht zusätzlich in `orders.paid_amount`. `invoice_settings` hat dazu `interest_enabled` und
  `base_rate` (Hundertstel Prozent), `dunning_notices` speichert `paid` und `interest` je Mahnung.
- `reorder_rules` und `reorder_settings` (Nachbestellen im KI Automat, Migration 0155): je Variante
  eine Regel mit fester Menge, Lieferant und Freigabe; der Auslöser ist `variants.min_stock`.
  `reorder_settings` hält je Firma an/aus, Uhrzeit, Mailvorlage und den Tag der letzten Prüfung; ihre
  Zeile ist während der Prüfung gesperrt. `purchase_orders.origin = 'reorder'` kennzeichnet
  Bestellungen des Automaten, `mail_to` die Adresse aus der Regel, `send_error` den Grund, wenn der
  Versand scheiterte.
- `purchase_settings` (Bestellvorschlag, Migration 0118): eine Zeile je Firma mit der Reichweite
  in Tagen (`tenant_id` ist Primärschlüssel); fehlt sie, gilt der Standard von 28 Tagen. Seit
  Migration 0121 dazu `seasonal` (Saisonfaktor aus dem Vorjahr, Standard an).
- `productions` (Fertigung, Migration 0134): je Fertigung (`assemble`) oder Zerlegung
  (`disassemble`, mit `source_id` der Fertigung) Variante, Lager, Menge und Charge der Fertigware;
  RLS, nur anhängen (UPDATE/DELETE der App-Rolle entzogen). Die Buchungen stehen im Lagerjournal
  mit Grund `production` und `stock_movements.production_id` (beim Löschen der Fertigung nur der
  Verweis null). Gefertigt wird nur ein Artikel mit `products.assembled` (vorproduziert: eigener
  Bestand, `set_components` ist das Rezept; nie zugleich `is_set`).
- `batch_recalls` (Rückruf einer Charge, Migration 0119) ist ein Nachweis: die App-Rolle darf
  einfügen und lesen, aber nicht ändern oder löschen. `stock_batches.blocked_at` (Sperre) darf die
  App-Rolle setzen; eine gesperrte Charge zählt wie eine abgelaufene nicht (`counted`, gesetzt vom
  Trigger `stock_batch_defaults` und von `refresh_batch_expiry()`).
- `batch_offers` (Angebot je Charge, Migration 0126): die App-Rolle darf anlegen und lesen, ändern
  nur `ended_at` (von Hand beenden), nicht löschen. Solange ein Angebot läuft, steht
  `stock_batches.offer_until` (letzter Verkaufstag; die App-Rolle darf die Spalte setzen) und die
  Charge zählt nicht im normalen Bestand (`counted`, wie gesperrt); ab dem Tag danach gibt
  `refresh_batch_expiry()` sie zurück. Verkauft wird sie nur über eine Warenkorb-Position mit
  `cart_items.batch_offer_id`, gebucht mit fester Charge; `order_items.batch_offer_id` merkt sich
  das Angebot (beim Löschen null).
- `automations`, `automation_runs`, `automation_log` (KI Automat, Migration 0127): eine Zeile je
  Firma und Ablauf (`mhd_weekly`) mit Ein/Aus, Modus, Grenzen und `paused_at`; ein Lauf je Woche
  (`period_key`, eindeutig) mit Vorschlag, Texten und Status. Die App-Rolle darf Automat und Läufe
  nicht löschen, das Protokoll nur anlegen und lesen. Charge und Angebot am Lauf werden beim
  Löschen null. Über alle Firmen liefert `automation_tenants()` (SECURITY DEFINER) nur die Firmen,
  deren Automat an ist oder noch einen freigegebenen oder laufenden Lauf hat und nicht angehalten
  ist; der Worker arbeitet sie stündlich ab.
- `campaigns` (Angebotsbanner, Migration 0128): eine Zeile je Lauf (`run_id` eindeutig) mit Vorlage,
  eigenem Bild und den gerenderten Bildern (`images`, `render_key`). Im Shop sichtbar nur, solange der
  Lauf live ist und sein Angebot läuft (kein eigener Zeitplan, nichts am Theme); Artikel aktiv und
  nicht nur für Mitglieder. Die App-Rolle darf Kampagnen nicht löschen (nur mit Lauf bzw. Firma).
- `automation_runs` (Wochenlauf, Migration 0130): Prüfung der Shopseite nach dem Livegang
  (`check_status` passed/failed, `check_result`, `check_attempts`), Angebotsmail (`mail_at`,
  `mail_status` started/skipped/manual), `excluded_batch_ids` für „Andere Charge“ und `result`
  (verkauft, Umsatz, Rest, Abmeldungen) am Ende des Angebots.
- `supplier_items.shelf_life_days` (Migration 0131): Haltbarkeit bei Lieferung in Tagen (1–3650,
  leer = aus den letzten Chargen geschätzt) – Obergrenze im Bestellvorschlag für Ware mit Charge.
- `shops.search_indexing` (Migration 0133, Standard `true`): `false` setzt den geöffneten Shop auf
  jeder Seite auf noindex (`apps/storefront/src/lib/indexing.ts`); Entwürfe sind es immer
- `price_rules` und `price_changes` (Preisvorschläge, Migration 0132, RLS): Regeln je Firma
  (eine Zeile ohne Kategorie = Standard, eindeutig je Kategorie) und übernommene Preisänderungen
  mit altem und neuem Preis, Rechnung und Rückgängig (`undone_at`). Den Preisverlauf schreibt
  weiter der Trigger an `variants`.
- `mail_servers` (eigener Mailserver, Migration 0129): ein SMTP-Zugang je Firma (`tenant_id` als
  Schlüssel), Passwort versiegelt (`mail_servers.password_encrypted`), Prüfergebnis in `checks`,
  `verified_at` nur mit allen fünf Punkten. Newsletter und Angebotsmail gehen nur bei `verified_at`
  darüber. `newsletter_campaigns.automation_campaign_id` (eindeutig, `on delete set null`) macht eine
  Aussendung zur Angebotsmail einer Kampagne; `stop_reason` hält den Grund eines Stopps fest.
- `supplier_price_history` (Preishistorie für den Lagerwert zum Stichtag, Migration 0120) ist ein
  Nachweis: nur anlegen und lesen. Geschrieben wird sie von einem aufgeschobenen Trigger an
  `supplier_items` (am Ende der Transaktion, nur bei echter Änderung); ohne Fremdschlüssel auf
  Variante und Einkaufsdaten, damit alte Stichtage nach dem Löschen bewertbar bleiben.
  `variant_unit_cost_at(variant, zeitpunkt)` liest sie als Aufrufer (RLS gilt).
- `consent_log` (App „Cookie-Banner“) ist ein Nachweis: die App-Rolle darf einfügen und lesen,
  aber nicht ändern oder löschen; alte Einträge räumt `purge_consent_log()` ab.
- `legal_acceptances` (Zustimmung zu AGB und AVV von wawisys) hat keine `tenant_id` und kein RLS:
  Sie gehört zur Person, nicht zur Firma (bei der Registrierung gibt es noch keine). Gelesen und
  geschrieben wird nur auf dem Server mit der eigenen `user_id`.

**Neue Tabelle mit `tenant_id`:** RLS und Policy in einer eigenen Migration ergänzen
(`pnpm --filter @wawisys/db exec drizzle-kit generate --custom --name …`). Der Test
`jede Tabelle mit tenant_id hat RLS aktiv` in `rls.db.test.ts` schlägt sonst fehl.

## Abfragen über Tenant-Grenzen

Wenige Fragen brauchen Daten ohne Tenant-Kontext. Dafür gibt es schmale
`SECURITY DEFINER`-Funktionen mit festem `search_path`, die nur die nötigen Spalten liefern:

| Funktion                                   | Wofür                                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `user_tenants(user_id)`                    | Tenants eines Kontos (Login, Tenant-Wechsel)                                                                                         |
| `shop_by_slug(slug)`                       | Storefront: `<slug>.wawisys.com`                                                                                                     |
| `shop_by_hostname(host)`                   | Storefront: eigene Domain, nur wenn verifiziert                                                                                      |
| `subscription_tenant(paypal_id)`           | PayPal-Webhook: Firma zu einem Abo (Phase T)                                                                                         |
| `delete_unverified_domains(hours)`         | Worker: Domains ohne Nachweis nach 24 h entfernen (gibt nur die Anzahl zurück)                                                       |
| `domain_hostname_taken(host)`              | Admin: Domain schon bei einem Shop nachgewiesen? (nur ja/nein; Einträge ohne Nachweis blockieren nicht)                              |
| `purge_consent_log()`                      | Worker: Cookie-Einwilligungen nach der Frist der Firma löschen (30 Tage bis 10 Jahre, Standard 3)                                    |
| `delete_pending_newsletter(days)`          | Worker: unbestätigte Newsletter-Anmeldungen nach 30 Tagen löschen (W4, gibt nur die Anzahl zurück)                                   |
| `billing_tenants()`                        | Worker: Firmen mit Abo oder geöffnetem Shop (außer intern) für den Lauf der Abrechnung (T2)                                          |
| `next_billing_invoice_number(year)`        | Rechnungen von wawisys an Händler (T3): nächste Nummer der Reihe WS-<Jahr> über alle Firmen, lückenlos (Zähler ohne Zugriff der App) |
| `shop_slug_taken(slug)`                    | Registrierung: Shop-Adresse noch frei?                                                                                               |
| `api_key_by_hash(hash)`                    | API: Schlüssel zum SHA-256-Hash mit der Rolle der anlegenden Person (nur, solange sie im Team ist)                                   |
| `reorder_tenants()`                        | Worker: Firmen mit eingeschaltetem Nachbestellen und aktiver Regel, nicht angehalten oder gesperrt (M21, Kennung und Name)           |
| `custom_app_by_client(client_id)`          | Zustimmungsseite (F1): App zur Client-ID mit Name des Entwicklers, Rechten und Adressen, ohne Geheimnis                              |
| `claim_custom_app(app_id)`                 | Zustimmung (F1): bindet die App an die aktuelle Firma, wenn sie noch frei ist (ja/nein)                                              |
| `custom_app_by_code(client, secret, code)` | Token-Endpunkt (F1): Verbindung zum gültigen Code, nur mit richtigem Geheimnis (Hashes)                                              |
| `custom_app_by_token(hash)`                | REST-API (F1): Firma und Rechte zum Zugang einer App                                                                                 |
| `custom_app_pages()`                       | Verwaltung (F2): Seiten der verbundenen Apps der aktuellen Firma mit Client-ID, ohne Apps gesperrter Entwickler                      |
| `custom_app_shop_blocks()`                 | Shop und Worker (F3): sichtbare Shop-Blöcke der aktuellen Firma, ohne Apps gesperrter Entwickler                                     |
| `app_blocks_due(limit)`                    | Worker (F3): vorgemerkte Blöcke aller Firmen, nur Kennungen, je App höchstens 20                                                     |
| `custom_app_connections()`                 | Entwickler (F1): Name der Firmen, die mit eigenen Apps verbunden sind                                                                |
| `mcp_oauth_actor(hash, resource)`          | Claude-Connector: Firma und Rolle zum Token                                                                                          |
| `invitation_by_token(hash)`                | Einladungsseite: Firma, Adresse, Rolle, Status                                                                                       |
| `accept_invitation(hash, user_id)`         | Einladung annehmen: nur offen, nicht abgelaufen, gleiche Adresse; legt die Mitgliedschaft an                                         |
| `delete_tenant(tenant_id, user_id)`        | Firma löschen: nur Inhaber, nie intern, ohne echte Rechnungen, laufenden Tarif, eigene Domain                                        |
| `dhl_tracking_tenants(since)`              | Worker: Firmen mit offenen DHL-Sendungen für die Sendungsverfolgung (P1b, nur Kennungen)                                             |
| `payment_reminder_tenants(now)`            | Worker: Firmen mit eingeschalteten Zahlungserinnerungen und fälliger Vorkasse-Bestellung (O1, nur Kennungen)                         |
| `dunning_tenants(now)`                     | Worker: Firmen mit automatischem Mahnwesen und überfälliger offener Rechnung (O2, nur Kennungen)                                     |
| `user_block_reason(user_id)`               | Anmeldung/Sitzung: Ist die Person vom Betreiber gesperrt? (Sprint B)                                                                 |
| `shop_blocked(slug, host)`                 | Storefront: Firma gesperrt → 503 „vorübergehend nicht erreichbar“ (Sprint B)                                                         |
| `operator_*(actor, …)`                     | Betreiber-Bereich `/betrieb`: Kennzahlen, Firmen, Personen, sperren, löschen, Protokoll (Sprint B)                                   |

Die Better-Auth-Tabellen (`user`, `session`, `account`, `verification`) haben bewusst keine RLS:
Ein Konto kann zu mehreren Tenants gehören.

Betreiber-Bereich (Sprint B, Migration 0093): `tenant_blocks`, `user_blocks` und `operator_log`
schreibt die App nie selbst – `wawisys_app` hat dort keine Schreibrechte (auf `user_blocks` und
`operator_log` gar keine), nur die `operator_*`-Funktionen. Die eigene Firmensperre liest die App
per RLS (Hinweis im Admin). Wer Betreiber ist, prüft der Server (`OPERATOR_EMAILS`); jede
`operator_*`-Funktion verlangt zusätzlich eine bestehende, nicht gesperrte Person und schreibt ins
Protokoll. Gesperrte Firmen lösen `shop_by_*`, `api_key_by_hash`, `mcp_oauth_actor` nicht mehr auf,
`subscription_due_tenants` lässt sie aus.
