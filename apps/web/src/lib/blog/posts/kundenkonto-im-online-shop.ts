import type { BlogPost } from "../types";

export default {
  slug: "kundenkonto-im-online-shop",
  title: "Kundenkonto im Online-Shop: Bestellungen, Adressen und Passwort",
  seoTitle: "Kundenkonto im Online-Shop – mit wawisys",
  description:
    "Kundenkonto im Online-Shop mit wawisys: Kunden sehen Bestellungen mit Rechnung und Sendung, speichern Adressen für die Kasse und melden sich mit Passwort an.",
  date: "2026-12-23",
  kind: "Neu",
  keywords: [
    "Kundenkonto im Online-Shop",
    "Kundenkonto",
    "Kundenlogin",
    "Bestellübersicht",
    "Gastbestellung",
  ],
  answer:
    "Das Kundenkonto im Online-Shop von wawisys liegt unter „Mein Konto“ und ist in jedem Shop eingebaut. Kunden melden sich mit E-Mail und Passwort an und sehen alle Bestellungen mit dieser Adresse, auch frühere Gastbestellungen, mit Rechnung, Gutschrift und Sendungsverfolgung. Sie speichern Name und Adressen, die Kasse füllt sie dann vor. Angelegt wird das Konto über einen Link per Mail, angemeldet bleiben sie 30 Tage.",
  body: `
    Viele Kunden bestellen ein zweites Mal – und möchten dann nicht wieder alles eintippen oder die Bestätigungsmail suchen. Dafür hat jeder wawisys-Shop jetzt ein Kundenkonto im Online-Shop. Einrichten musst du nichts: Oben rechts neben dem Warenkorb steht ein Symbol für „Mein Konto“.

    ## Wie legen Kunden ein Kundenkonto im Online-Shop an?

    1. Unter „Mein Konto“ bei „Neu hier oder Passwort vergessen?“ die E-Mail-Adresse eintragen.
    2. Den Link aus der Mail öffnen und „Jetzt anmelden“ tippen. Erst der Knopf löst den Link ein, damit Virenscanner im Postfach ihn nicht vorab verbrauchen.
    3. Ein Passwort mit mindestens 10 Zeichen festlegen.

    Danach melden sich Kunden mit E-Mail und Passwort an. Wer schon als Gast bestellt hat, findet diese Bestellungen sofort im Konto – der Link per Mail bestätigt, dass die Adresse ihm gehört.

    ## Was sehen Kunden im Konto?

    - **Bestellungen:** alle Bestellungen mit dieser Adresse in deinem Shop mit Datum, Betrag und Status. Ein Tipp öffnet die Bestellseite mit Rechnung, [Gutschrift](/blog/gutschrift-bei-ruecksendung), Sendungsverfolgung und „Vertrag widerrufen“.
    - **Abos:** der Weg zu „Meine Abos“ zum Pausieren, Überspringen oder Kündigen – siehe [Abos verkaufen](/blog/abos-verkaufen).
    - **Merkliste und „Erneut bestellen“:** gemerkte Artikel auf jedem Gerät, und eine frühere Bestellung mit einem Tipp zurück in den Warenkorb – mehr in [Merkliste im Online-Shop](/blog/merkliste-im-online-shop).
    - **Name und Adressen:** Rechnungs- und abweichende Lieferadresse. In der Kasse sind sie dann vorausgefüllt, ebenso E-Mail und Telefon.
    - **Passwort ändern, abmelden, Konto schließen.**

    ## Wie sicher ist das Kundenkonto?

    Passwörter speichert wawisys nur als Argon2id-Hash, wie bei der Anmeldung in der Verwaltung. Nach zehn Anmeldeversuchen in einer Viertelstunde ist für diese Adresse erst einmal Pause, und von außen ist nicht zu erkennen, ob es zu einer Adresse ein Konto gibt. Wer das Passwort ändert, ist auf allen anderen Geräten abgemeldet. Ein vergessenes Passwort setzt man über den Link per Mail neu.

    Den Passwort-Hash sehen weder du noch die REST-API oder der Export. In der Kundenansicht steht nur „Kundenkonto seit …“.

    ## Was passiert, wenn ein Kunde sein Konto schließt?

    Das Passwort wird gelöscht und der Kunde überall abgemeldet. Bestellungen und Rechnungen bleiben bei dir, denn sie müssen aufbewahrt werden. Wer später wieder ein Konto möchte, legt es mit dem Link einfach neu an.

    Kunden, die du für [Kauf auf Rechnung](/blog/kauf-auf-rechnung-mahnwesen) freigibst, können sich ebenfalls über das Konto anmelden. Welche [Zahlarten](/blog/zahlarten-im-shop) sie dann sehen, entscheidest weiter du.
  `,
  faq: [
    {
      q: "Muss ich das Kundenkonto im Online-Shop einschalten?",
      a: "Nein. Jeder wawisys-Shop hat „Mein Konto“ eingebaut; Kunden können weiter auch als Gast bestellen.",
    },
    {
      q: "Sehen Kunden ihre alten Gastbestellungen im Kundenkonto?",
      a: "Ja. Das Konto zeigt alle Bestellungen mit derselben E-Mail-Adresse in deinem Shop, auch die aus der Zeit vor dem Konto.",
    },
    {
      q: "Wie lange bleiben Kunden angemeldet?",
      a: "30 Tage, solange sie sich nicht abmelden oder das Passwort ändern. Danach melden sie sich mit E-Mail und Passwort neu an.",
    },
  ],
  related: [
    "b2b-preise-im-online-shop",
    "zahlarten-im-shop",
    "abos-verkaufen",
    "kauf-auf-rechnung-mahnwesen",
  ],
} satisfies BlogPost;
