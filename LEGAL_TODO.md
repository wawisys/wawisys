# LEGAL_TODO – offene Punkte der Rechtstexte

Stand 27.10.2026. Die Texte liegen in `packages/legal` (Betreiber, AVV, Unterauftragsverarbeiter)
und `apps/web/src/app/{impressum,agb,datenschutz,avv,unterauftragsverarbeiter}`. Was hier steht,
ist Entwurf oder ungeklärt – **vor dem ersten zahlenden Händler anwaltlich prüfen lassen.**

## Anwaltlich prüfen

Von Len am 27.10.2026 abgenommen (die Punkte unten bleiben als Nachweis stehen). Neu seither:

- [ ] **AGB Abschnitt 5** (27.10., Sprint T2): anteilige Erstattung beim Wechsel in einen höheren
      Tarif, Downgrade nur innerhalb der neuen Grenzen, Shop wird bei Abo-Ende oder 30 Tagen
      offener Zahlung geschlossen (Daten bleiben)

- [ ] **AVV** (`/avv`, `packages/legal/src/avv.ts`) komplett, insbesondere:
  - Abschluss in Textform mit der AGB-Checkbox (Art. 28 Abs. 9 DSGVO) – reicht das?
  - Abschnitt 11: 30 Tage Export nach Vertragsende, Löschung der Sicherungen nach weiteren 14 Tagen
  - Abschnitt 12: Kontrollen vorrangig per Dokumentation, Kosten beim Händler
  - Anlage 1 (TOMs) gegen den tatsächlichen Betrieb
- [ ] **AGB-Ergänzungen** vom 27.10.: Betreiber UG, Meldeweg nach Art. 16 DSA (Abschnitt 6),
      AVV als Bestandteil und „keine Nutzung für eigene Zwecke/KI-Training“ (Abschnitt 7)
- [ ] **Datenschutz-Ergänzungen** vom 27.10.: Hinweis für Shop-Kunden, Verarbeitung in
      app.wawisys.com, Anmeldebremse, Verweis auf AVV und Unterauftragsverarbeiter
- [ ] **Eigenständige Dienste** (`/unterauftragsverarbeiter`): Ist Anthropic (Claude-Connector)
      wirklich kein Unterauftragsverarbeiter, sondern Dienst des Händlers? Gleiche Frage für die
      Umzugs-Quellen
- [ ] **Mollie Connect** (28.10.): wawisys speichert für verbundene Händler Zugangs-Tokens zu deren
      Mollie-Konto und legt in ihrem Namen Zahlungen und Erstattungen an. Bleibt Mollie
      eigenständiger Dienst des Händlers (`/unterauftragsverarbeiter`), oder braucht es einen Satz in
      AGB/AVV?
- [ ] **Textbaustein** für die Datenschutzerklärung der Händler (Admin → Rechtliches)
- [ ] **Cookie-Banner der Händler**: Standardtexte und -kategorien aus `@wawisys/consent`;
      Google „advanced“ Consent Mode (Tag lädt ohne Einwilligung, nur cookielose Pings) – zulässig?
      Bis zur Klärung steht der Standard auf „basic“

- [ ] **Open Source** (05.12., ENTSCHEIDUNGEN Punkt 103):
  - AGPL-3.0-only für das ganze Repo – passt das zum geplanten Geschäftsmodell?
  - `.github/CLA.md` (Rechteeinräumung inkl. kommerzieller Zweitlizenz) – wirksam per PR-Zustimmung?
  - `.github/TRADEMARK.md`; Wortmarke „wawisys“ anmelden?
  - AGPL § 13: Link „Quellcode“ in Verwaltung (unten auf „Mehr“) und in jedem Shop-Fuß, Ziel
    `SOURCE_URL` (06.12., Punkt 105) – genügt Ort und Form? Gelten Shop-Besucher als Nutzer?
  - ☑ Vor dem Umschalten auf öffentlich: Kundennamen, Konditionen und private Adressen entfernt,
    Kundenprojekte in eigenes privates Repo, öffentliches Repo startet ohne alte Historie (05.12.)
  - Offene Sicherheitspunkte vorher erledigen: 2FA für mStudio und GitHub (SECURITY_AUDIT F-14)
  - Lizenzhinweise in den Images (06.12.): `/app/LIZENZEN/` bzw. `/usr/share/wawisys-lizenzen/`,
    schriftliches Angebot für GPL-/LGPL-Quellcode in `THIRD-PARTY-NOTICES.md` – Wortlaut und ob
    Verweise auf Upstream (Alpine aports, sharp-libvips) genügen, prüfen lassen
  - Interne PDFs aus der Historie: am 06.12. mit `git filter-repo` entfernt (Force-Push von `main`
    und allen Tags; das Repo war seit 05.12. öffentlich). Offen: GitHub-Support entfernt die alten
    Commits aus den Pull-Request-Referenzen

## Fakten prüfen

- [ ] Anschrift von mittwald: Königsberger Straße 4–6, 32339 Espelkamp
- [ ] Haben alle bisherigen Verträge (PayPal-Abos, Händlerkonten) schon die UG als Vertragspartner?
      PayPal-Konto für die Abos und Rechnungen an Händler müssen zur UG gehören
- [ ] Bestehende Inhaber über die neuen AGB/AVV informieren (AGB Abschnitt 11: sechs Wochen
      vorher per E-Mail). Im Admin bestätigen sie den Stand selbst; eine Mail geht noch nicht raus
- [ ] Postfach für Meldungen nach dem DSA: heute `hello@wawisys.com` (`OPERATOR.abuse`) – eigenes
      Postfach (z. B. abuse@wawisys.com) anlegen?

## Noch nicht gebaut (bewusst)

- [ ] Gesamtexport (ZIP aus CSV + JSON) und Kontolöschung mit Wartefrist in den Einstellungen.
      Bis dahin: Export und Löschung auf Anfrage von Hand (AVV Abschnitt 11)
- [ ] Mail an alle Inhaber bei neuem Stand von AGB/AVV und bei neuen Unterauftragsverarbeitern
- [ ] Unterauftragsverarbeiter-Updates abonnieren (heute: Ankündigung per Mail an Inhaber)
- [ ] Tracking im Admin (Matomo, Conversion „signup_completed“ für Google Ads nach der
      Registrierung) – auf wawisys.com ist es vorbereitet und aus (ENTSCHEIDUNGEN 41)
- [ ] Payment für Händler: Mollie Connect und PayPal Partner Referral (eigenes Projekt)

## Kundenabos (Phase S) – vor dem ersten echten Abo prüfen lassen

- [ ] Preisänderung bei laufenden Abos (ENTSCHEIDUNGEN 52): Senken jederzeit, Erhöhen nur mit Mail
      mindestens 4 Wochen vorher und Hinweis auf das Kündigungsrecht. Braucht eine passende
      Klausel in den AGB-Mustern der Händler – Wirksamkeit prüfen (§ 307 BGB, Preisanpassung)
- [ ] Zahlungsart ändern über 0,01 € mit sofortiger Erstattung (ENTSCHEIDUNGEN 51): Hinweistext
      im Kundenportal, Angabe in der Datenschutzerklärung (Mollie-Kunde und Mandat)
- [ ] Händlerkündigung „sofort“ im Admin (ENTSCHEIDUNGEN 52): nur zulässig, wenn die AGB des
      Händlers sie vorsehen oder ein wichtiger Grund vorliegt – Hinweis im Admin oder Musterklausel
- [ ] Rückhalteangebot vor der Kündigung im Kundenportal (ENTSCHEIDUNGEN 55): nur dort, überspringbar,
      „Nein danke, jetzt kündigen“ gleichwertig; der Kündigungsbutton nach § 312k BGB zeigt keine
      Angebote. Prüfen, ob das als zulässig gilt (keine Erschwerung der Kündigung, UWG)
- [ ] Prepaid-Abo (ENTSCHEIDUNGEN 59): Block bis 24 Monate im Voraus bezahlt, Kündigung wirkt erst
      nach den bezahlten Lieferungen (keine anteilige Erstattung); „weiter je Lieferung“ danach als
      unbefristetes, jederzeit kündbares Abo. Prüfen, ob Vorauszahlung und fehlende Erstattung so in
      AGB-Mustern und Bestellübersicht ausreichend benannt sind (§ 309 Nr. 9 BGB, § 307 BGB)
- [ ] Cookie-Banner (ENTSCHEIDUNGEN 67–70, docs/consent/GAPS.md): Option Google „advanced“
      (lädt vor Einwilligung) behalten? Aufbewahrung des Einwilligungsprotokolls (3 Jahre) und
      Rechtsgrundlage; Standardtexte des Banners und der Baustein für die Datenschutzerklärung
      (Drittländer: TikTok, Pinterest, Google, Meta, Matomo Cloud); Tracking auf Login und
      Registrieren von app.wawisys.com in der Datenschutzerklärung von wawisys nennen
- [ ] Digitale Inhalte (ENTSCHEIDUNGEN 63): Pflicht-Häkchen in der Kasse „Ich möchte die Downloads
      sofort nach der Zahlung erhalten. Mir ist bekannt, dass mein Widerrufsrecht für diese digitalen
      Inhalte damit vorzeitig erlischt.“, Zeitpunkt an der Bestellung, Bestätigung in der
      Bestellmail. Prüfen: Wortlaut nach § 356 Abs. 5 BGB, Bestätigung nach § 312f Abs. 3 BGB, ob
      das Muster der Widerrufsbelehrung einen Hinweis für digitale Inhalte braucht und wie es bei
      Abos mit späteren Ausgaben aussieht (Zustimmung beim Abschluss gilt für alle Ausgaben?)
- [ ] Widerrufsfunktion und Kündigungsbutton als schlichte Links (ENTSCHEIDUNGEN 75, Len 01.11.):
      „Vertrag widerrufen“ (§ 356a BGB: Schaltfläche „hervorgehoben platziert“) und „Verträge hier
      kündigen“ (§ 312k BGB: „Schaltfläche“) stehen in Fußzeile 2 als Textlinks ohne Rahmen, mit dem
      gesetzlichen Wortlaut, auf jeder Seite, nicht entfernbar. Prüfen, ob ein Textlink in einer
      eigenen Zeile genügt oder eine Schaltfläche bzw. stärkere Hervorhebung nötig ist

## Bewertungen (Phase R) – vor dem Livegang prüfen lassen

- [ ] Hinweis „So prüfen wir Bewertungen“ (§ 5b Abs. 3 UWG): Wortlaut für „nur Käufer“ und „alle
      mit bestätigter E-Mail“; reicht die Kennzeichnung „Verifizierter Kauf“ je Bewertung?
- [ ] Bewertungsanfrage per Mail nur mit Häkchen in der Kasse (Len, 01.11.; BGH VI ZR 225/17):
      Wortlaut des Häkchens und der Datenschutz-Info; wäre § 7 Abs. 3 UWG (Bestandskunden mit
      Widerspruchshinweis) zulässig?
- [ ] Dankeschön-Rabattcode für Bewertungen: Kennzeichnung „Mit Dankeschön bewertet“ ausreichend?
- [ ] Moderationsregeln (Verbergen nur aus sachlichen Gründen, UWG Anhang Nr. 23b/23c),
      Nutzungsbedingungen für Fotos, Meldeweg nach Art. 16 DSA für Bewertungen
- [ ] „Melden“ (R3): Name und E-Mail sind freiwillig, Erklärung „richtig und vollständig“ ist
      Pflicht – genügt das Art. 16 Abs. 2 DSA? Muss die Person, deren Bewertung nach einer Meldung
      verborgen wird, eine Begründung bekommen (Art. 17 DSA)? Bisher bekommt nur der Melder die
      Entscheidung, die Adresse wird danach gelöscht.
- [ ] Kunde löschen: Bewertungen bleiben anonymisiert („Ehemaliger Kunde“) – reicht das für
      Art. 17 DSGVO, oder auf Wunsch immer ganz löschen? (Einzeln löschen geht im Admin.)
- [ ] Bewertungs-Umzug (R3): Dürfen Bewertungen aus dem alten Shop samt Namen, E-Mail und Fotos
      übernommen werden (Art. 6 Abs. 1 f DSGVO, gleicher Verantwortlicher)? Genügt der Hinweis
      „Übernommen von …“ an der Bewertung und der Satz in „So prüfen wir Bewertungen“ für
      § 5b Abs. 3 UWG? „Verifizierter Kauf“ übernehmen wir nur, wenn die Quelle es liefert.

- [ ] Versandetiketten (P1): Sendcloud bekommt Name, Adresse und ggf. E-Mail/Telefon der Kunden.
      Händler braucht einen Auftragsverarbeitungsvertrag mit Sendcloud; Satz in der
      Datenschutzerklärung (Baustein im Admin?). wawisys speichert nur die Schlüssel.

- [ ] Betreiber-Bereich (Sprint B, Entscheidung 97): AGB um ein Sperrrecht ergänzen (Gründe,
      z. B. Rechtsverstoß, Betrug, offene Zahlung; Folgen: Shop offline, Abos der Kunden ruhen,
      Daten bleiben; Anhörung/Mitteilung per Mail). Prüfen lassen, ob „Abos ruhen, ausgefallene
      Termine entfallen“ gegenüber den Endkunden des Händlers so in Ordnung ist und welche
      Informationspflicht der Händler hat. Datenschutzerklärung von wawisys: Betreiber sieht
      Inhaber-Kontakt und Kennzahlen je Firma (berechtigtes Interesse, Vertragserfüllung);
      Betreiber-Protokoll mit Aufbewahrungsfrist festlegen.

## Newsletter (W4) – vor dem ersten echten Einsatz prüfen lassen

- [ ] Einwilligungstext am Formular (`defaultNewsletterConsent`, `NEWSLETTER_PRIVACY_NOTE`): reicht
      „Absenden = Einwilligung“ ohne Häkchen, wenn der Text direkt am Knopf steht?
- [ ] Nachweis: IP-Adresse bei Anmeldung und Bestätigung speichern – nötig und verhältnismäßig?
      Wie lange nach der Abmeldung aufbewahren (Baustein nennt drei Jahre)?
- [ ] Baustein für die Datenschutzerklärung (`NEWSLETTER_PRIVACY_TEXT`), insbesondere die Rolle von
      wawisys als Auftragsverarbeiter
- [ ] Bestätigungs-Mail: fester Text ohne Werbung, Abmelde-Link schon in dieser Mail
- [ ] Newsletter-Mail (Schritt 2): reichen die Anbieterangaben im Fuß (Name, Anschrift, E-Mail aus
      dem Firmenprofil) oder braucht es das volle Impressum bzw. einen Link darauf?
- [ ] Rolle von wawisys beim Versand: Auftragsverarbeitung (AVV Anlage) – Newsletter-Versand und
      Abonnentendaten in die Liste der Verarbeitungen aufnehmen

## Tracking auf wawisys.com einschalten

1. Matomo betreiben (EU, IP-Anonymisierung auf 2 Bytes, Rohdaten nach 13 Monaten löschen) bzw.
   Google-Ads-Konto mit Conversion anlegen.
2. `MATOMO_URL`, `MATOMO_SITE_ID`, `GOOGLE_ADS_ID` beim Bauen des Images `wawisys-web` setzen
   (die Seite ist statisch) – Banner, CSP und Datenschutzerklärung folgen automatisch.
3. Datenschutzerklärung mit den eingeschalteten Diensten vorher anwaltlich prüfen lassen.
