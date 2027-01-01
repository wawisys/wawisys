import type { BlogPost } from "../types";

export default {
  slug: "b2b-preise-im-online-shop",
  title: "B2B-Preise im Online-Shop: Kundengruppen, Rabatt und Nettopreise",
  seoTitle: "B2B-Preise im Online-Shop – mit wawisys",
  description:
    "B2B-Preise im Online-Shop mit wawisys: Kundengruppen mit Rabatt in Prozent und festen Preisen je Artikel, Anzeige netto zzgl. MwSt., gültig nach der Anmeldung.",
  date: "2026-12-23",
  kind: "Neu",
  keywords: [
    "B2B-Preise im Online-Shop",
    "B2B-Preise",
    "Kundengruppen",
    "Händlerpreise",
    "Nettopreise",
  ],
  answer:
    "B2B-Preise im Online-Shop richtest du in wawisys über Kundengruppen ein, zum Beispiel „Händler“ oder „Gastro“. Eine Gruppe gibt Rabatt in Prozent auf alle Einmalkäufe, einzelne Artikel bekommen bei Bedarf einen festen Preis. Auf Wunsch zeigt der Shop der Gruppe die Preise netto zzgl. MwSt. Die Preise gelten, sobald der Kunde im Shop unter „Mein Konto“ angemeldet ist.",
  body: `
    Wiederverkäufer, Cafés und Vereine kaufen oft regelmäßig und in größeren Mengen – und erwarten andere Preise als Endkunden. Bisher hieß das: Rabattcode verschicken oder Bestellungen von Hand anpassen. Mit wawisys legst du B2B-Preise im Online-Shop einmal fest, und der Shop zeigt sie dem richtigen Kunden.

    ## So richtest du B2B-Preise im Online-Shop ein

    1. In der Verwaltung unter Kunden → Gruppen eine Kundengruppe anlegen, etwa „Händler“.
    2. Einen Rabatt in Prozent eintragen (0 bis 90 %). Er gilt für alle Artikel beim Einmalkauf.
    3. Bei Bedarf feste Preise je Artikelnummer setzen – der feste Preis gilt dann statt des Rabatts. Viele Preise auf einmal gehen mit [Preisliste importieren](/blog/preisliste-importieren).
    4. „Preise netto zeigen (zzgl. MwSt.)“ anhaken, wenn die Gruppe aus Geschäftskunden besteht. Feste Preise gibst du dann auch netto ein; wawisys rechnet die Mehrwertsteuer des Artikels dazu.
    5. Beim Kunden unter „B2B-Preise“ die Gruppe wählen. Für viele Kunden auf einmal kannst du die [Kundengruppen zuordnen per Datei](/blog/kundengruppen-zuordnen).

    ## Was sieht der Kunde im Shop?

    Ohne Anmeldung sieht jeder die normalen Preise. Meldet sich der Kunde unter „Mein Konto“ an (siehe [Kundenkonto im Online-Shop](/blog/kundenkonto-im-online-shop)), zeigt der Shop seine Preise: in den Artikelkacheln, auf der Produktseite mit „Dein Preis für „Händler““ und dem normalen Preis durchgestrichen, im Warenkorb und in der Kasse.

    Bei Gruppen mit Nettoanzeige stehen die Preise netto mit dem Hinweis „zzgl. MwSt.“. Warenkorb und Kasse zeigen den Warenwert netto und die Mehrwertsteuer getrennt; der Gesamtbetrag, die Rechnung und der [DATEV-Export](/blog/datev-export) bleiben wie gewohnt brutto je Steuersatz. Als Kleinunternehmer nach § 19 UStG zeigt dein Shop nie Nettopreise.

    ## Welche Regeln gelten für die Preise?

    - Ein Gruppenpreis ist nie teurer als der normale Preis. Setzt du einen festen Preis darüber, zahlt der Kunde den normalen Preis.
    - Ist der Kunde zugleich Mitglied mit Mitgliederrabatt aus einem [Abo](/blog/abos-verkaufen), gilt der günstigere Preis.
    - Abos behalten ihre eigenen Preise und Rabatte.
    - Mengenrabatt ab einer Stückzahl legst du als [Staffelpreise](/blog/staffelpreise-im-online-shop) am Artikel an, auf Wunsch nur für eine Gruppe. Auch dann gilt der günstigste Preis.
    - Die Gruppenpreise gelten nur, wenn die E-Mail-Adresse in der Kasse die des angemeldeten Kontos ist.
    - Löschst du eine Gruppe, zahlen ihre Kunden wieder die normalen Preise. Bestehende Bestellungen ändern sich nicht.

    Für Geschäftskunden passt dazu [Kauf auf Rechnung](/blog/kauf-auf-rechnung-mahnwesen) mit Zahlungsziel und Kreditlimit – beides stellst du beim selben Kunden ein.
  `,
  faq: [
    {
      q: "Sehen Gäste meine B2B-Preise im Online-Shop?",
      a: "Nein. B2B-Preise gelten nur für Kunden, die du einer Gruppe zuordnest, und erst, wenn sie unter „Mein Konto“ angemeldet sind.",
    },
    {
      q: "Kann ich Rabatt und feste Preise kombinieren?",
      a: "Ja. Der Rabatt in Prozent gilt für alle Artikel, ein fester Preis gilt für seine Variante stattdessen.",
    },
    {
      q: "Stehen auf der Rechnung Nettopreise?",
      a: "Die Rechnung weist wie bisher netto, Mehrwertsteuer je Steuersatz und brutto aus. Die Nettoanzeige betrifft Kacheln, Produktseite, Warenkorb und Kasse.",
    },
  ],
  related: [
    "kundenkonto-im-online-shop",
    "kauf-auf-rechnung-mahnwesen",
    "rabattcodes",
    "wawisys-blog",
  ],
} satisfies BlogPost;
