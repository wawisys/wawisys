import type { BlogPost } from "../types";

export default {
  slug: "groessentabelle-im-online-shop",
  title: "Größentabelle im Online-Shop: Blöcke von Apps auf der Artikelseite",
  seoTitle: "Größentabelle im Online-Shop zeigen – wawisys",
  description:
    "Größentabelle im Online-Shop: Eine App deiner Agentur zeigt Tabelle, Hinweis oder Rechner direkt am Artikel, im Design deines Shops und ohne Wartezeit.",
  date: "2027-01-02",
  kind: "Neu",
  keywords: ["Größentabelle im Online-Shop", "Größenberater", "Artikelseite", "Shop erweitern"],
  answer:
    "Eine Größentabelle im Online-Shop zeigst du in wawisys mit einer App deiner Agentur. Sie liefert Titel, Text und Tabelle zu jedem Artikel, dein Shop stellt alles im eigenen Design dar. Du wählst, ob der Block vor oder nach der Beschreibung steht. Ein Rechner lädt erst, wenn der Besucher darauf tippt.",
  body: `
    Passt mir das in M oder in L? Wer das auf der Artikelseite nicht beantwortet bekommt, fragt nach oder kauft nicht. Eine Größentabelle im Online-Shop gehört deshalb direkt an den Artikel. Apps, die du mit wawisys verbindest, können sie jetzt dort zeigen.

    ## Wie kommt die Größentabelle im Online-Shop an den Artikel?

    1. Deine Agentur baut eine App, die zu einem Artikel die passende Tabelle liefert, und schickt dir den Installationslink.
    2. Du siehst, von welcher Domain der Inhalt kommt, und stimmst zu. Wie das geht, steht unter [Eigene App verbinden](/blog/eigene-app-verbinden).
    3. Unter „Apps“ wählst du bei „Block im Shop“ den Platz: vor oder nach der Beschreibung.

    Danach öffnest du einen Artikel im Shop. Beim ersten Aufruf holt wawisys den Inhalt im Hintergrund, einige Sekunden später ist er beim nächsten Aufruf da.

    ## Was kann ein Block außer einer Tabelle zeigen?

    Einen Titel, einen Text mit Listen und Links, eine Tabelle und einen Knopf für etwas Interaktives. Denkbar sind zum Beispiel:

    - Pflegehinweise zum Material
    - ein Größenberater, der nach Körpermaßen fragt
    - technische Daten aus dem System deines Herstellers

    Für Artikel, zu denen die App nichts hat, erscheint auch nichts.

    ## Wird mein Shop dadurch langsamer?

    Der Shop wartet nie auf die App. Er zeigt, was schon gespeichert ist, und holt Neues im Hintergrund. Antwortet die App nicht, bleibt der letzte Stand bis zu sieben Tage stehen. Den Fehler siehst du unter „Apps“.

    ## Was erfährt der Anbieter über meine Besucher?

    Beim Abholen der Tabelle nur, um welchen Artikel es geht. Ein Rechner oder Berater lädt erst, wenn der Besucher auf den Knopf tippt. Daneben steht, von wem der Inhalt kommt und dass dabei Daten wie die IP-Adresse übertragen werden. Auf Warenkorb und Kundenkonto hat er keinen Zugriff. Nenne den Anbieter in deiner Datenschutzerklärung.

    ## Was brauchen Entwickler?

    Eine Adresse mit https, die JSON liefert. HTML ist nicht vorgesehen, damit kein fremder Code in deinen Shop kommt. Felder und Grenzen beschreibt die [Anleitung für Entwickler](https://github.com/wawisys/wawisys/blob/main/docs/EIGENE-APPS.md). Braucht die App eine eigene Oberfläche für Einstellungen, öffnest du sie als [App in der Warenwirtschaft](/blog/app-in-der-warenwirtschaft).
  `,
  faq: [
    {
      q: "Brauche ich für eine Größentabelle im Online-Shop immer eine App?",
      a: "Nein. Für wenige Artikel reicht oft ein Absatz in der Beschreibung. Eine App lohnt sich, wenn viele Artikel eigene Tabellen haben oder ein Rechner dazukommt.",
    },
    {
      q: "Kann ich den Block wieder ausblenden?",
      a: "Ja. Unter „Apps“ bei „Block im Shop“ die Auswahl „Nicht zeigen“ speichern. Entfernst du die App, verschwindet der Block ebenfalls.",
    },
    {
      q: "Ab welchem Tarif gibt es Blöcke von Apps?",
      a: "Ab dem Tarif Shop, so wie eigene Apps insgesamt.",
    },
  ],
  related: ["eigene-app-verbinden", "app-in-der-warenwirtschaft"],
} satisfies BlogPost;
