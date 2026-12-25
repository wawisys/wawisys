# Bewertungen – Konzept (Nachbau von „Judge.me“)

Stand 01.11.2026 · Auftrag von Len: „Bewertungssystem analysieren, einplanen zum Nachbauen,
Sprintplanung“. Vorbild ist [Judge.me](https://judge.me/) (Shopify, Tarife Free und Awesome
15 $/Monat), angesehen im
[Demo-Shop „Sorelle“](https://judge-me-demo-store-sorelle.myshopify.com/products/luxury-merino-shawl?variant=49927619150152)
und auf der [Preisseite](https://judge.me/pricing). Sprints: Phase R in [SPRINTPLAN.md](SPRINTPLAN.md).
Offene Fragen und Entscheidungen stehen am Ende.

## Ziel

Kunden bewerten gekaufte Artikel und den Shop mit Sternen, Text und Fotos. Der Händler fragt nach
dem Versand automatisch per Mail nach, moderiert und antwortet im Admin. Sterne erscheinen auf
Produktseite, Kategorie-Kacheln, Startseite und in Google (Rich Results, Merchant-Feed).

**Alles kostenlos und eingebaut:** wie bei den Abos ohne Tarifgrenze – kein „Awesome“-Aufpreis
für Erinnerungen, eigene Fragen, Google Shopping oder Gestaltung. Gestaltet wird über die
Design-Tokens des Shops (kein eigenes CSS, Phase G).

**Kein fremdes Skript im Shop:** Judge.me lädt ein JavaScript-Widget nach. Bei uns rendert der
Server die Bewertungen in die Seite – Sterne und Texte sind ohne JavaScript da (Tempo, SEO,
Cookie-frei). Nur Formular, Filter und Bildansicht brauchen kleine Client-Teile.

## Begriffe

| Begriff                | Bedeutung                                                           | Tabelle (geplant)                         |
| ---------------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| **Produktbewertung**   | Sterne 1–5, Titel, Text, Fotos zu einem Artikel (optional Variante) | `reviews` mit `product_id`                |
| **Shopbewertung**      | Bewertung des Shops insgesamt (Service, Versand)                    | `reviews` ohne `product_id`               |
| **Verifizierter Kauf** | Bewertung gehört zu einer bezahlten Bestellung mit diesem Artikel   | `reviews.order_id`, `verified`            |
| **Bewertungsanfrage**  | Mail nach dem Versand mit Link zum Formular, ggf. Erinnerung        | `review_requests` (Job wie bei Abo-Mails) |
| **Frage / Antwort**    | Kundenfrage zum Artikel, öffentlich mit Antwort des Händlers        | `product_questions`                       |

## Feature-Scan: Judge.me → wawisys

Quellen: Demo-Produktseite (01.11., im Browser angesehen), Preisseite mit Funktionsvergleich,
Hilfe-Artikel zu [Anfragen und Erinnerungen](https://judge.me/help/en/articles/11792628-review-request-reminders),
[Vorlagen je Schritt](https://judge.me/help/en/articles/8388105-using-different-templates-for-request-sequences)
und [Formular im Shop und per Mail](https://judge.me/help/en/articles/11497126-collecting-reviews-via-in-store-web-form-and-emails).
Spalte „Judge.me“: Free bzw. Awesome (A). In wawisys ist alles frei.

### Anzeigen im Shop (so sieht es im Demo-Shop aus)

| Funktion                                                                                              | Judge.me | Sprint |
| ----------------------------------------------------------------------------------------------------- | -------- | ------ |
| Sterne mit Anzahl unter dem Produkttitel („★★★★☆ 8 reviews“), Klick springt zu den Bewertungen        | Free     | R1     |
| Sterne auf Kategorie- und Suchkacheln                                                                 | Free     | R1     |
| Bewertungsbereich: Durchschnitt, Anzahl, Verteilung 5→1 Sterne als Balken (Klick filtert)             | Free     | R1     |
| Sortierung: relevant, neueste, beste, schlechteste, nur mit Bildern, Bilder zuerst, hilfreichste      | Free     | R1     |
| Karte: Sterne, Name (gekürzt), „Verifiziert“, Datum, Variante, Titel, Text mit „Mehr“, Fotos          | Free     | R1     |
| „Hilfreich?“ mit Daumen hoch/runter und Zähler                                                        | Free     | R1     |
| Antwort des Händlers unter der Bewertung                                                              | Free     | R3     |
| Reiter „Produktbewertungen · Shopbewertungen · Fragen“                                                | Free     | R4 ☑   |
| Fragen und Antworten („Ask a question“)                                                               | Free     | R4 ☑   |
| Seite „Alle Bewertungen“ (Happy Customers Page)                                                       | Free     | R4 ☑   |
| Abschnitt „Bewertungen“: echte Bewertungen als Karussell oder Raster (Cards, Testimonial)             | Free     | R5 ☑   |
| Schwebendes Siegel („4,4 ★“) am Rand, öffnet die drei neuesten; kein Pop-up, das von selbst aufgeht   | Free     | R5 ☑   |
| Foto-Galerie aller Kundenbilder, Bildansicht groß                                                     | A        | R1     |
| Eigene Fragen im Formular (z. B. Größe, Alter, „Würden Sie empfehlen? 0–10“) und Anzeige an der Karte | A        | R3     |
| Filter nach eigenen Fragen („Filters“)                                                                | A        | R3     |
| Bewertungen in anderen Sprachen mit „Original anzeigen“                                               | A        | –      |
| KI-Zusammenfassung „Kunden sagen …“ mit Themen-Chips (Qualität, Wärme …)                              | A        | –      |
| Video-Bewertungen, Video-Karussell                                                                    | Free     | –      |
| Medaillen, „Certified“-Siegel des Judge.me-Netzwerks, Instagram-UGC, TikTok-Shop                      | Free/A   | –      |

### Bewertungen einsammeln

| Funktion                                                                                   | Judge.me | Sprint |
| ------------------------------------------------------------------------------------------ | -------- | ------ |
| Formular im Shop: Sterne, Titel, Text, Name, E-Mail, Fotos                                 | Free     | R1     |
| E-Mail bestätigen (ohne Kauf: unverifiziert, aber echt), Spam-Schutz                       | Free     | R1     |
| Bewertungsanfrage per Mail nach dem Versand, Zeitpunkt je Lieferart einstellbar            | Free     | R2     |
| Bewerten direkt aus der Mail bzw. ohne Login über einen Link (alle Artikel der Bestellung) | Free     | R2     |
| Erinnerung(en), eigene Vorlage je Schritt                                                  | A        | R2     |
| Wiederholungskäufe und Varianten: nicht erneut fragen, wenn schon bewertet                 | Free     | R2     |
| Links und QR-Code (z. B. Beileger im Paket), Anfrage für frühere Bestellungen und Listen   | Free     | R2     |
| Shopbewertung in derselben Anfrage                                                         | A        | R4 ☑   |
| Rabattcode als Dank für eine Bewertung (mit Foto)                                          | A        | R2     |
| Abo-Lieferungen: nur nach der ersten (bzw. alle n Lieferungen) fragen                      | –        | R2     |
| SMS, Shop-App, Bündel                                                                      | A/Free   | –      |

### Verwalten

| Funktion                                                                                         | Judge.me | Sprint |
| ------------------------------------------------------------------------------------------------ | -------- | ------ |
| Liste mit Filtern (Sterne, Status, verifiziert, mit Foto, Artikel), Freigeben, Verbergen         | Free     | R3     |
| Automatisch veröffentlichen nach Regeln, Spam- und Schimpfwortfilter                             | Free     | R1/R3  |
| Öffentlich antworten, Kunde bekommt eine Mail                                                    | Free     | R3     |
| Schlagworte (Tags), Hinweis bei neuer Bewertung (schlechte sofort)                               | A        | R3     |
| Import und Export: CSV (Judge.me, Shopify Product Reviews, WooCommerce), Abgleich per SKU/Handle | Free     | R3     |
| Antwortvorschlag, Stimmung und Themen per KI                                                     | A        | –      |
| Import von Amazon, AliExpress, Etsy                                                              | Free     | –      |

### SEO, Feeds, Schnittstellen

| Funktion                                                                                 | Judge.me | Sprint |
| ---------------------------------------------------------------------------------------- | -------- | ------ |
| `AggregateRating` und `Review` im Produkt-JSON-LD (Google-Sterne in den Suchergebnissen) | Free     | R1     |
| Google-Merchant-Feed mit Produktbewertungen (Sterne in Google Shopping)                  | A        | R5 ☑   |
| Bewertungen im ChatGPT-Feed (App „ChatGPT Ads“)                                          | –        | R5 ☑   |
| REST-API, Webhook `review.created`/`.published`, Claude-Werkzeuge                        | A        | R5 ☑   |
| Klaviyo, Mailchimp, Gorgias, Smile … (fremde Dienste)                                    | A        | –      |

## Recht (Deutschland/EU) – fließt in die Sprints ein

Vor dem Livegang anwaltlich prüfen lassen (Eintrag in `LEGAL_TODO.md`).

1. **Transparenz, § 5b Abs. 3 UWG:** Wer Bewertungen zeigt, muss sagen, _ob und wie_ er
   sicherstellt, dass sie von echten Käufern stammen. → Fester Hinweis im Bewertungsbereich
   („So prüfen wir Bewertungen“) mit Text, der sich aus den Einstellungen ergibt (nur Käufer /
   alle mit bestätigter E-Mail; Kennzeichnung „Verifizierter Kauf“).
2. **Keine Fälschung, kein Wegsortieren, UWG Anhang Nr. 23b/23c:** „Verifiziert“ nur mit Bestellung;
   keine selbst angelegten Bewertungen ohne Herkunft (Import immer mit Quelle). Moderation nur nach
   sachlichen Regeln (Spam, Beleidigung, kein Bezug zum Artikel, Rechtsverstoß, persönliche Daten)
   – **schlechte Bewertungen dürfen nicht allein wegen der Sterne verborgen werden.** Darum gibt es
   keine Regel „nur ab 4 Sternen veröffentlichen“; „erst prüfen“ gilt für alle Sterne gleich.
3. **Anreize:** Bewertungen, für die es einen Rabattcode gab, tragen sichtbar „Mit Dankeschön
   bewertet“; der Code gibt es für jede Bewertung, nicht nur für gute.
4. **Bewertungsanfrage per Mail ist Werbung** (BGH, Urteil vom 10.07.2018 – VI ZR 225/17). Erlaubt
   entweder mit Einwilligung (Häkchen in der Kasse) oder nach § 7 Abs. 3 UWG (Bestandskunde, Hinweis
   auf Widerspruch schon in der Kasse und in jeder Mail). → Einstellung im Admin, Vorgabe nach
   Anwaltsrat; Abmeldelink in jeder Anfrage; Abmeldung gilt für alle Anfragen dieser Adresse.
5. **Datenschutz:** Name gekürzt („Erika M.“), E-Mail nie öffentlich; Löschung auf Wunsch
   (Kunde löschen löscht oder anonymisiert seine Bewertungen); Fotos nur mit Zustimmung zu den
   Nutzungsbedingungen im Formular (Rechte am Bild, keine Personen ohne deren Einverständnis).
6. **Melden (DSA Art. 16):** Jeder kann eine Bewertung melden („Melden“ → Grund); der Händler sieht
   Meldungen im Admin und entscheidet mit Begründung.
7. **Google:** Sterne in Suchergebnissen nur für Produktbewertungen – Shopbewertungen nicht als
   Rich Result auszeichnen (eigene Bewertungen der Firma gelten als „self-serving“).

## Aufbau in wawisys

- **Datenmodell (R1):** `reviews` (Mandant, Artikel/Variante oder null für Shop, Bestellung,
  Kunde, E-Mail, Anzeigename, Sterne 1–5, Titel, Text, Status `pending|published|hidden|spam`,
  verifiziert, Quelle `shop|request|import`, Sprache, Antwort mit Zeitpunkt, hilfreich-Zähler,
  Anreiz ja/nein, Import-Referenz), `review_media` (Bilder über `packages/media`, wie
  Artikelbilder), `review_votes` (hilfreich, je Besucher-Cookie gedrosselt), `review_reports`.
  Durchschnitt und Verteilung je Artikel als Abfrage mit Index; bei Bedarf später eine
  Zusammenfassungs-Spalte. RLS wie überall.
- **Shop:** Bewertungsbereich als Server-Komponente unter der Produktseite; Filter und Sortierung
  über URL-Parameter (`?sterne=1&sort=neueste`), damit es ohne JavaScript und cachebar geht.
  Formular als Bottom-Sheet auf dem Handy. Bewerten ohne Login über Token-Link (wie Kundenportal
  und Kündigung).
- **Mails:** Bewertungsanfrage, Erinnerung, Bestätigung, Antwort des Händlers – über die Job-Warteschlange und
  den Mail-Editor aus S9 (eigene Texte mit Platzhaltern).
- **Admin:** neuer Bereich „Bewertungen“ (Recht `reviews:write`, Rolle Kundenservice darf
  antworten); Einstellungen unter Einstellungen → Bewertungen.
- **Bezug zum App-Marktplatz:** Bewertungen sind eingebaut (App im Katalog „eingebaut“); F3 hat
  seit R5 ein anderes Beispiel.

## Sprint R4 – Shopbewertungen, Kundenfragen, „Alle Bewertungen“ (25.12.)

- **Shopbewertungen** stehen in `reviews` mit `product_id` null – eine Gesamtnote (1–5 Sterne,
  Text), keine getrennten Noten für Service und Versand (Len, 25.12.). Je E-Mail-Adresse eine
  (eine neue ersetzt die alte, eindeutiger Teilindex). Gleiche Regeln wie Produktbewertungen
  (Wer darf bewerten, Prüfung, Melden, Antwort); „Verifizierter Kauf“, wenn unter der Adresse
  eine bezahlte Bestellung liegt. Keine Fotos, keine eigenen Fragen, kein Dankeschön-Code.
  Über die Bewertungsanfrage: freiwilliger Block „Wie war dein Einkauf?“, verifiziert, die
  Anfrage zählt dadurch nicht als erledigt.
- **Nur Produktbewertungen** in Google-Feed, ChatGPT-Feed, Abschnitt, Siegel, JSON-LD und Export:
  Google zeigt Sterne für Bewertungen des eigenen Shops nicht (self-serving). Admin, API
  (`type=product|shop`), Hinweis-Mails, Antwort und Melden umfassen beide.
- **Kundenfragen** in `product_questions` (Status `unconfirmed|open|answered|hidden`): Frage mit
  Name und E-Mail, Bestätigung per Mail unter `/bewertungen/frage/<token>` (7 Tage), danach
  Hinweis an den Händler. Im Shop **nur mit Antwort** (Len, 25.12.). Die erste Antwort geht per
  Mail an die Person (abschaltbar). Mails mit festen Texten, nicht im Mail-Editor. Fragen mit
  Links werden markiert; „Kunde löschen“ anonymisiert auch Fragen.
- **Produktseite:** Reiter über `?reiter=bewertungen|shop|fragen`, ohne JavaScript.
- **Seite „Alle Bewertungen“** `/bewertungen`: Reiter Artikel/Shop, Durchschnitt, Verteilung,
  Filter nach Sternen und Artikel (`?art=shop&sterne=&artikel=&seite=`), 20 je Seite; gefilterte
  Ansichten `noindex`, kein JSON-LD; in der Sitemap. Menü-Art „Alle Bewertungen“ erscheint nur
  mit eingeschalteten Bewertungen. Abschnitt und Siegel verlinken darauf.

## Sprint R5 – Bausteine, Feeds, Schnittstellen (24.12.)

- **Abschnitt „Bewertungen“** (`reviews`, Gruppe Vertrauen, im Seiten-Editor): die neuesten
  veröffentlichten Bewertungen mit Text als Karussell oder Raster; Auswahl ab 4 Sternen, nur 5
  oder alle, auf Wunsch nur mit Foto, 3–12 Stück. Daneben stehen immer Durchschnitt und Anzahl
  **aller** Bewertungen, und eine Auswahl nach Sternen steht als Satz darunter („Auswahl: die
  neuesten Bewertungen ab 4 Sternen“) – eine Auswahl der guten darf nicht als Gesamtbild
  durchgehen (UWG § 5b, § 5 Abs. 1). Fällt weg, solange Bewertungen aus sind oder es keine gibt.
  „Kundenstimmen“ bleibt für Zitate, die der Händler selbst einträgt.
- **Bewertungs-Siegel** unter Shop gestalten → Aufbau (aus, unten links, unten rechts): Sterne,
  Durchschnitt und Anzahl am Rand jeder Seite, ein Tipp öffnet die drei neuesten (jede
  Sternezahl) und den ersten Satz aus „So prüfen wir Bewertungen“. Ohne JavaScript (`details`).
  Liegt der Cookie-Knopf in derselben Ecke, rückt das Siegel darüber; auf dem Handy weicht es der
  Kaufleiste der Produktseite aus. Anker `bewertungen` und `bewertungs-siegel` für Zusatz-CSS.
- **Öffentlich** zählen nur Artikel, die jeder sehen darf (aktiv, nicht nur für Mitglieder – auch
  nicht über die Kategorie): in Abschnitt, Siegel und Google-Feed.
- **Google-Feed** `https://<shop>/google-bewertungen.xml`: alle veröffentlichten Bewertungen im
  Schema 2.5 (gegen das XSD geprüft), Adresse unter Einstellungen → Bewertungen. Kennzeichnet
  `is_verified_purchase`, `is_incentivized_review` (Dankeschön-Rabatt – Google erlaubt das nur
  gekennzeichnet) und `collection_method` (Bitte per Mail = `post_fulfillment`, Formular =
  `unsolicited`, Umzug ohne Angabe). Artikel über GTIN (nur mit gültiger Prüfziffer) und SKU.
  Nach „Kunde löschen“ als „Anonym“. Nur im eröffneten Shop mit eingeschalteten Bewertungen, eine
  Stunde zwischengespeichert. Google zeigt Sterne erst ab 50 Bewertungen und verlangt den vollen
  Feed mindestens monatlich – deshalb als geplanter Abruf in Merchant Center.
- **ChatGPT-Feed:** Spalten `review_count` und `star_rating` (0–5, zwei Nachkommastellen) aus dem
  OpenAI-Produktschema, je Variante die Werte des Artikels; leer, wenn Bewertungen aus sind.
- **REST-API:** `GET /api/v1/reviews` (Filter `status`, `product_id`, `rating`, `since`,
  `unanswered`), `GET /api/v1/reviews/{id}`, `POST /api/v1/reviews/{id}/reply` (`reply`,
  `notify`). Scopes `reviews:read` und `reviews:write`; neues Recht „Bewertungen ansehen“
  (`reviews:read`) für Inhaber, Verwaltung und Kundenservice. Unbestätigte Bewertungen gibt es nach
  außen nicht.
- **Webhooks:** `review.created`, sobald eine Bewertung bestätigt ist (auch wenn sie noch geprüft
  wird), `review.published`, sobald sie im Shop steht (sofort, per Freigabe oder Massenfreigabe,
  nur beim Wechsel). Umzüge per CSV melden nichts. Daten: `{ review }` wie in der API.
- **Claude:** `wawisys_list_reviews` (lesen, ohne E-Mail-Adressen, mit Durchschnitt) und
  `wawisys_reply_review` (öffentlich antworten – Claude stimmt den Text vorher ab).

## Entschieden (Len, 01.11.)

1. **Keine KI-Funktionen.** Keine Zusammenfassung, keine Themen-Chips, keine Antwortvorschläge, keine
   Übersetzung – kein Sprachmodell im Bewertungssystem. Sprint R6 entfällt.
2. **Nur Fotos.** Video-Bewertungen und Video-Karussell kommen nicht.
3. **Mail-Anfragen nur mit Einwilligung:** Häkchen in der Kasse („Ich möchte nach der Lieferung um
   eine Bewertung gebeten werden“), nicht vorangekreuzt; ohne Häkchen keine Anfrage. Abmeldelink in
   jeder Mail. Die Bestandskunden-Regel (§ 7 Abs. 3 UWG) kommt nur, wenn der Anwalt sie empfiehlt.
