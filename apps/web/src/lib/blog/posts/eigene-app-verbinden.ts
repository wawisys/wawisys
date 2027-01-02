import type { BlogPost } from "../types";

export default {
  slug: "eigene-app-verbinden",
  title: "Eigene App verbinden: Programme an wawisys anschließen, ohne Schlüssel zu verschicken",
  seoTitle: "Eigene App verbinden mit wawisys",
  description:
    "Eigene App verbinden in wawisys: Deine Agentur schickt einen Link, du siehst die Rechte, stimmst zu und beendest den Zugang jederzeit mit einem Tipp.",
  date: "2027-01-02",
  kind: "Neu",
  keywords: ["Eigene App verbinden", "Schnittstelle Warenwirtschaft", "REST-API", "Agentur"],
  answer:
    "Eine eigene App verbinden heißt: Ein Programm deiner Agentur bekommt Zugriff auf deine Firma in wawisys. Du öffnest dafür einen Link, siehst die verlangten Rechte und stimmst zu. Einen API-Schlüssel musst du nicht verschicken. Unter Apps entfernst du die Verbindung jederzeit, der Zugang endet dann sofort. Eigene Apps gibt es ab dem Tarif Shop.",
  body: `
    Viele Händler lassen sich etwas Eigenes bauen: eine Anbindung an die Kasse, einen Abgleich mit dem Lager oder eine Auswertung. Bisher musstest du dafür einen API-Schlüssel anlegen und ihn der Agentur schicken. Jetzt kannst du eine eigene App verbinden, und der Schlüssel landet in keiner E-Mail mehr.

    ## Wie kann ich eine eigene App verbinden?

    1. Die Agentur legt die App in ihrer eigenen wawisys-Firma an und schickt dir den Installationslink.
    2. Du öffnest den Link und meldest dich an.
    3. Du siehst, wer hinter der App steht, was sie darf und an welche Adresse der Zugang geht.
    4. Mit „Verbinden“ stimmst du zu, mit „Ablehnen“ bekommt die App nichts.

    Zustimmen dürfen Inhaber und Verwaltung. Die App bekommt nie mehr Rechte, als die zustimmende Person selbst hat.

    ## Was darf eine verbundene App?

    Nur das, was auf der Seite steht, zum Beispiel „Artikel lesen“. Ändert die Agentur später die Rechte, gelten sie erst, wenn du neu zustimmst. Unter Apps siehst du jede Verbindung mit ihren Rechten und wann sie zuletzt benutzt wurde.

    wawisys prüft eigene Apps nicht. Verbinde deshalb nur Programme von Entwicklern, die du kennst und beauftragt hast. Sieht eine App Daten deiner Kunden, brauchst du mit dem Anbieter einen Vertrag zur Auftragsverarbeitung.

    Hat das Programm eine eigene Oberfläche, öffnest du die [App in der Warenwirtschaft](/blog/app-in-der-warenwirtschaft) direkt, ohne zweites Login. Apps können auch etwas im Shop zeigen, zum Beispiel eine [Größentabelle im Online-Shop](/blog/groessentabelle-im-online-shop).

    ## Wie beende ich den Zugang?

    Unter Apps bei der Verbindung auf „Entfernen“ tippen. Der Zugang endet sofort, und wawisys meldet der App, dass sie die Daten deiner Firma löschen soll. Löschst du einen Kunden, bekommen Apps mit Zugriff auf Kundendaten ebenfalls eine Meldung. Ob der Anbieter dann wirklich löscht, kann wawisys nicht prüfen. Das gehört in euren Vertrag.

    ## Was brauchen Agenturen und Entwickler?

    Eine eigene Firma in wawisys ab dem Tarif Shop. Unter Apps → „Eigene Apps“ legst du die App an und bekommst Client-ID, Geheimnis und Installationslink. Zum Testen verbindest du sie mit deiner eigenen Firma, danach mit einer weiteren. Eine Gebühr für die Registrierung gibt es nicht. Den Ablauf mit Beispielen beschreibt die [Anleitung für Entwickler](https://github.com/wawisys/wawisys/blob/main/docs/EIGENE-APPS.md).

    Wer kein eigenes Programm braucht, kommt oft ohne aus: Mit [Claude](/blog/claude-verbinden) fragst du deine Warenwirtschaft im Chat, und wer im Team was darf, regeln [Rollen und Rechte](/blog/rollen-und-rechte).
  `,
  faq: [
    {
      q: "Kann ich eine eigene App verbinden, ohne programmieren zu können?",
      a: "Ja. Du öffnest nur den Link deiner Agentur und stimmst zu. Programmieren muss, wer die App baut.",
    },
    {
      q: "Gelten meine bisherigen API-Schlüssel weiter?",
      a: "Ja. API-Schlüssel funktionieren wie bisher, zum Beispiel für eigene Skripte.",
    },
    {
      q: "Mit wie vielen Firmen lässt sich eine App verbinden?",
      a: "Mit der eigenen Firma des Entwicklers und einer weiteren. Für einen zweiten Kunden legt die Agentur eine zweite App an.",
    },
  ],
  related: ["claude-verbinden", "rollen-und-rechte", "warenwirtschaft-und-online-shop"],
} satisfies BlogPost;
