# KI Automat – Betrieb

Wie das MHD-Wochenangebot im Alltag läuft, was man einstellt, woran man Störungen erkennt und wie man
alles sofort stoppt. Für Händler und Betrieb (wawisys Cloud und Selbst hosten).

## Ablauf einer Woche

| Zeit (Standard, Europe/Berlin) | Schritt                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| Mittwoch 8 Uhr                 | Charge wählen (feste Regel), Preis rechnen, Texte (KI oder Standardtext), Banner und Bilder        |
| bis Donnerstag 8 Uhr           | Freigabe im Modus „Mit Freigabe“ – „Freigeben“, „Andere Charge“ oder „Diese Woche aussetzen“       |
| Donnerstag 8 Uhr               | Angebot und Banner live, danach Prüfung der Shopseite (bis zu drei Versuche im Abstand von 5 Min.) |
| Donnerstag 10 Uhr              | Angebotsmail an bestätigte Abonnenten – nur nach bestandener Prüfung, mit geprüftem Mailserver     |
| Mittwoch 23:59 Uhr             | Angebot endet, normales Banner und normaler Preis sind zurück; Ergebnis im Protokoll               |

Das Angebot endet früher, wenn die Charge ausverkauft ist oder das Ende vor dem MHD (Standard 17
Tage) früher liegt. Noch offene Mails gehen dann nicht mehr raus. Gibt es keine passende Charge,
passiert nichts außer einem Eintrag im Protokoll.

## Restbestand (Haken am Artikel)

Gibt es in einer Woche keine passende MHD-Charge, nimmt der Automat einen Restbestand: einen
aktiven Artikel mit Haken „Restbestand für KI Automat“ (Artikel → KI Automat), mit Bild und Bestand,
dessen Preis er noch nicht gesenkt hat. Von mehreren gewinnt der mit dem höchsten Warenwert. MHD hat
immer Vorrang (Len, 30.12.).

- Der Preis aller Varianten sinkt zur Live-Zeit **dauerhaft** um den eingetragenen Rabatt
  (Vorschlag 30 %). Gerechnet wird vom niedrigsten Preis der letzten 30 Tage, nicht vom aktuellen
  Preis – für Restbestände gilt die MHD-Ausnahme der Preisangabenverordnung nicht (§ 11 PAngV).
- Shop, Banner und Mail nennen den Grund: „Restposten: 30 % günstiger als der niedrigste Preis der
  letzten 30 Tage (9,00 €)“. Auf der Artikelseite steht das 30 Tage lang, danach nur „Restposten“.
- Banner und Mail laufen eine Woche (bis zum Tag vor dem nächsten Live-Tag). Danach endet der Lauf,
  der gesenkte Preis bleibt. Je Artikel senkt der Automat nur einmal.
- Freigabe wie beim MHD je nach Modus. „Andere Charge“ gibt es beim Restbestand nicht.
- Scheitert die Prüfung der Shopseite dreimal, nimmt der Automat die Senkung zurück – außer bei
  Varianten, deren Preis inzwischen jemand geändert hat. Der Artikel kommt später wieder infrage.
- Preisvorschläge (KI Automat → Preise) lassen Artikel mit Haken aus.

Der Worker schaut alle 5 Minuten nach. Ein Schritt kommt darum bis zu 5 Minuten nach der
eingestellten Zeit. Jeder Schritt lässt sich gefahrlos wiederholen: Eine Woche hat genau einen Lauf,
eine Kampagne hat genau eine Angebotsmail.

## Einstellungen (KI Automat → Einstellungen, nur Inhaber)

- **Ein/aus und Modus:** „Nur Vorschau“ (nichts geht live), „Mit Freigabe“, „Vollautomatisch“.
  Empfohlener Livegang: erst „Nur Vorschau“, dann vier Läufe „Mit Freigabe“, dann
  „Vollautomatisch“.
- **Zeiten:** Vorbereiten, Live gehen, Angebotsmail (Tag und volle Stunde). Die Mail muss in derselben
  Woche nach dem Live gehen liegen.
- **Angebotsmail automatisch:** an oder aus. Ist sie aus, sendet man im Reiter „E-Mail“ von Hand.
- **Auswahl:** Mindestmenge, Restlaufzeit beim Start (Standard 24–60 Tage), Ende vor dem MHD.
- **Mailserver:** Einstellungen → E-Mail-Versand. Ohne geprüften eigenen Server keine Angebotsmail.

## Prüfung der Shopseite

Nach dem Livegang ruft wawisys die Shopseiten so ab wie ein Kunde (ohne Anmeldung, Bruttopreise):

- Artikelseite mit `?angebot=1`: Seite lädt, Preis von heute mit Rabatt, MHD-Hinweis, Knopf „In den
  Warenkorb“ aktiv
- Startseite: Angebotsbanner mit Link zum Angebot

Besteht die Seite dreimal nicht, werden Angebot und Banner zurückgenommen und der Lauf gilt als
fehlgeschlagen. Die Mail geht dann nicht raus. Die Firmenadresse (sonst der Inhaber) bekommt eine Mail
mit den Gründen.

Häufige Ursachen:

- Shop noch nicht freigeschaltet (Livegang) oder Domain zeigt woanders hin
- Artikel inaktiv oder nur für Mitglieder
- Theme ohne Kaufknopf
- Shop nicht erreichbar

## Störungen

| Was                             | Woran man es sieht                                             | Was der Automat tut                                  |
| ------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------- |
| KI-Gateway fällt aus            | Protokoll: „Standardtext (KI nicht erreichbar)“                | weiter mit festem Text, Preis und Charge unverändert |
| Mailserver nicht geprüft        | Protokoll: „Keine Angebotsmail: Erst den eigenen Mailserver …“ | Angebot läuft, keine Mail                            |
| Viele Mails scheitern           | Reiter „E-Mail“: gestoppt, Grund „Zu viele Fehler“             | stoppt ab 10 Fehlern und über 20 % Fehlerquote       |
| Prüfung der Shopseite scheitert | Lauf „Fehlgeschlagen“, Mail an die Firma                       | Angebot und Banner zurück, keine Mail                |
| Charge ausverkauft              | Protokoll: „Angebot beendet (ausverkauft). Ergebnis: …“        | Banner weg, offene Mails übersprungen                |
| Worker steht                    | nichts geht live, Protokoll bleibt stehen                      | – (Admin-Container prüfen, Logs `[automat]`)         |

## Notstopp

**KI Automat → Übersicht → „Alles anhalten“** (jeder mit Freigaberecht):

- stoppt offene Läufe
- beendet laufende Angebote des Automaten sofort, damit ist das Banner weg
- stoppt eine laufende Angebotsmail, offene Empfänger werden übersprungen

„Fortsetzen“ kann nur der Inhaber. Danach gilt wieder der Zeitplan, ein gestoppter Lauf kommt nicht
zurück.

Einzeln geht es auch:

- „Diese Woche aussetzen“ in der Vorschau
- „Versand stoppen“ im Reiter „E-Mail“
- „Angebot beenden“ an der Charge (Lager → Chargen)

## Ergebnis

Je Lauf, live als „Bisher“, am Ende im Protokoll und in der Übersicht:

- verkaufte Angebotsstücke und Umsatz brutto (ohne stornierte Bestellungen)
- Rest der Charge
- Abmeldungen vom Newsletter seit der Angebotsmail

## Preisvorschläge (KI Automat → Preise)

Vorschläge entstehen beim Öffnen der Seite aus Abverkauf (90 Tage, ohne Abo und MHD-Angebot),
Bestand, Einkaufspreis und Lieferzeit des Hauptlieferanten. Nichts ändert sich ohne Freigabe.

- **Senken** um den Schritt (Standard 5 %), wenn der Bestand länger als 90 Tage reicht oder
  60 Tage nichts verkauft wurde; **erhöhen**, wenn er kürzer als Lieferzeit + 14 Tage reicht und
  mindestens 10 Verkäufe in 90 Tagen da sind; unter der Mindestmarge immer erhöhen.
- Feste Grenzen: nie unter die Mindestmarge (Standard 30 % vom Nettopreis), höchstens 10 % je
  Schritt, frühestens 14 Tage nach der letzten Preisänderung (auch einer von Hand), gerundet auf
  ,x9. Kein Vorschlag ohne Einkaufspreis, bei laufendem MHD-Angebot und unter 28 Tagen Daten.
- Regeln: Standard für alle, Abweichungen je Kategorie (nur Inhaber).
- Freigabe einzeln („Übernehmen“) oder gesammelt („Ausgewählte übernehmen“); Inhaber und Verwaltung
  mit dem Recht, Artikel zu ändern. Gilt ein Vorschlag beim Übernehmen nicht mehr genauso, lehnt
  wawisys ab („bitte neu laden“).
- **Rückgängig** 30 Tage lang mit einem Klick, solange der Preis seitdem nicht anders geändert wurde.
- Im Shop ändert sich nur der Preis, ohne Streichpreis. Bei Senkungen steht der niedrigste Preis
  der letzten 30 Tage dabei – wer trotzdem mit dem Rabatt wirbt, muss ihn nennen (PAngV § 11);
  fehlt der Verlauf, nicht als Rabatt bewerben.
