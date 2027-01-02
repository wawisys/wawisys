import type { BlogPost } from "../types";

export default {
  slug: "app-in-der-warenwirtschaft",
  title: "App in der Warenwirtschaft: eigene Programme direkt in wawisys öffnen",
  seoTitle: "App in der Warenwirtschaft öffnen – wawisys",
  description:
    "App in der Warenwirtschaft: Das Programm deiner Agentur öffnet sich direkt in wawisys, ohne zweites Login, am Rechner und auf dem Handy.",
  date: "2027-01-02",
  kind: "Neu",
  keywords: [
    "App in der Warenwirtschaft",
    "Warenwirtschaft erweitern",
    "Eigene Oberfläche",
    "Agentur",
  ],
  answer:
    "Eine App in der Warenwirtschaft ist ein Programm deiner Agentur, das sich direkt in wawisys öffnet. Du verbindest es einmal über einen Link und findest es danach unter „Apps“. Ein zweites Login ist nicht nötig: wawisys gibt der App einen Ausweis, der eine Minute gilt und weder Namen noch E-Mail enthält.",
  body: `
    Seit Kurzem kannst du eine [eigene App verbinden](/blog/eigene-app-verbinden), zum Beispiel einen Abgleich mit deiner Kasse. Bisher lief so ein Programm im Hintergrund, und wer etwas einstellen wollte, musste eine andere Seite öffnen. Jetzt bekommt die App in der Warenwirtschaft ihre eigene Seite.

    ## Wie öffne ich eine App in der Warenwirtschaft?

    1. Deine Agentur hinterlegt für ihre App eine Seite und schickt dir den Installationslink.
    2. Du siehst die Rechte der App und von welcher Domain ihre Seite kommt, und stimmst zu.
    3. Unter „Apps“ tippst du bei der Verbindung auf „Öffnen“.

    Am Rechner steht „Apps“ danach auch links im Menü. Auf dem Handy findest du den Punkt unter „Einstellungen“. Ist die App schon verbunden, stimmst du über den Link einmal neu zu, damit die Seite erscheint.

    ## Was sieht die App von mir?

    Sie erfährt, welche Firma die Seite offen hat, und bekommt eine Kennung für die Person, ohne Namen und E-Mail. Auf Daten wie Artikel oder Bestellungen greift sie nur mit den Rechten zu, denen du zugestimmt hast.

    Die Seite läuft abgeschottet in einem Rahmen. Sie kann den Rest der Verwaltung nicht lesen. Darüber steht immer, von wem sie kommt. Der Inhalt stammt vom Entwickler und ist von wawisys nicht geprüft. Gib dort deshalb nie dein wawisys-Passwort ein.

    ## Wer im Team darf die Seite öffnen?

    Nur wer alle Rechte der App auch selbst hat. Liest eine App Kundendaten, sieht das Lager ihre Seite nicht. Wie die Rollen aufgeteilt sind, steht unter [Rollen und Rechte](/blog/rollen-und-rechte).

    ## Was brauchen Entwickler dafür?

    Eine Seite mit https auf der eigenen Domain und ein kleines Skript von wawisys. Damit holt die App den Ausweis, zeigt Hinweise und öffnet Bereiche wie „Bestellungen“. Alles Weitere beschreibt die [Anleitung für Entwickler](https://github.com/wawisys/wawisys/blob/main/docs/EIGENE-APPS.md). Eigene Apps gibt es ab dem Tarif Shop.
  `,
  faq: [
    {
      q: "Brauche ich für eine App in der Warenwirtschaft ein zweites Passwort?",
      a: "Für wawisys nicht. Die App bekommt beim Öffnen einen kurzlebigen Ausweis. Ob sie zusätzlich ein eigenes Konto verlangt, entscheidet ihr Entwickler.",
    },
    {
      q: "Warum sehe ich bei einer verbundenen App kein „Öffnen“?",
      a: "Entweder hat die App keine eigene Seite, oder deiner Rolle fehlt eines der Rechte der App.",
    },
    {
      q: "Was passiert mit der Seite, wenn ich die App entferne?",
      a: "Sie verschwindet sofort, und der Zugang der App zu deinen Daten endet.",
    },
  ],
  related: ["eigene-app-verbinden", "rollen-und-rechte", "claude-verbinden"],
} satisfies BlogPost;
