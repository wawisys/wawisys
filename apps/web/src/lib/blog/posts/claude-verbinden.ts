import type { BlogPost } from "../types";

export default {
  slug: "claude-verbinden",
  title: "Claude verbinden: Warenwirtschaft mit KI bedienen",
  description:
    "Claude verbinden und die Warenwirtschaft mit KI bedienen: Bestand, Umsatz und Bestellungen im Chat abfragen und Artikel pflegen – immer mit deinen Rechten.",
  date: "2026-12-09",
  kind: "Anleitung",
  keywords: [
    "Claude verbinden",
    "Warenwirtschaft mit KI",
    "Claude MCP",
    "KI im Online-Shop",
    "Claude Konnektor",
  ],
  answer:
    "Um Claude verbinden zu können, trägst du in claude.ai die Adresse app.wawisys.com/mcp als Konnektor ein und meldest dich an. Danach bedienst du deine Warenwirtschaft mit KI im Chat und fragst zum Beispiel „Welche Artikel laufen diese Woche leer?“. Claude handelt mit deinen Rechten, fragt vor Änderungen nach und darf nie mehr als du selbst. Die Anbindung ist optional und gibt es ab dem Tarif Shop.",
  body: `
    Manche Fragen stellt man lieber, als dafür durch Listen zu klicken: „Welche Artikel laufen diese Woche leer?“, „Was haben wir im November verkauft?“ oder „Leg die neue Teesorte mit drei Größen an.“ Dafür musst du nur einmal Claude verbinden – danach geht das im Chat. Technisch steckt ein MCP-Server dahinter – das Model Context Protocol, über das Claude mit anderen Programmen spricht.

    ## Wie kann ich Claude verbinden?

    1. Unter Einstellungen → „API-Schlüssel“ bei „Mit Claude verbinden“ die Adresse des MCP-Servers kopieren: app.wawisys.com/mcp.
    2. In claude.ai unter Einstellungen → Konnektoren „Benutzerdefinierten Konnektor hinzufügen“ wählen und die Adresse eintragen.
    3. Mit deinem wawisys-Konto anmelden und die Firma wählen.
    4. Im Chat fragen.

    Für Claude Code legst du stattdessen unter „Neuer Schlüssel“ einen Schlüssel an und führst den angezeigten Befehl im Terminal aus. Verbundene Anwendungen trennst du unter API-Schlüssel mit „Trennen“. Programme deiner Agentur schließt du anders an: Dafür kannst du eine [eigene App verbinden](/blog/eigene-app-verbinden).

    ## Was kann Claude in wawisys?

    - Artikel suchen, anlegen und pflegen, Bestand buchen.
    - Niedrigen Bestand finden und Umsätze auswerten.
    - Bestellungen auflisten und als bezahlt oder versendet markieren.
    - [Abos](/blog/abos-verkaufen) auflisten, Kennzahlen wie MRR nennen und Abos pausieren, fortsetzen, überspringen oder kündigen.
    - Händlerpreise je Gruppe lesen und setzen und [Kundengruppen zuordnen](/blog/kundengruppen-zuordnen).
    - Beim [Shop-Umzug](/blog/shop-umzug) Probelauf und Import anstoßen.
    - Shop-Design und Landingpages **als Entwurf** im [Seiten-Baukasten](/blog/seiten-baukasten) bauen – veröffentlichen kannst nur du.

    ## Ist das sicher?

    Claude handelt mit den Rechten der angemeldeten Person und fragt vor Änderungen nach. Eine Rolle wie „Lager“ sieht auch über Claude keine Umsätze – siehe [Team und Rollen](/blog/rollen-und-rechte). Stornos und Erstattungen gehen nur im Admin. Wer aus dem Team entfernt wird, verliert den Zugang sofort, auch über Claude.

    ## Muss ich Claude nutzen?

    Nein. Claude ist ein optionaler Zugang und erst aktiv, wenn du es selbst verbindest. Alles geht auch ohne KI im Admin.
  `,
  faq: [
    {
      q: "Wie kann ich Claude verbinden?",
      a: "Unter Einstellungen → „API-Schlüssel“ die Adresse app.wawisys.com/mcp kopieren, in claude.ai als benutzerdefinierten Konnektor eintragen und mit dem wawisys-Konto anmelden.",
    },
    {
      q: "Kann Claude Bestellungen stornieren?",
      a: "Nein. Stornos und Erstattungen gehen nur im Admin. Claude kann Bestellungen als bezahlt oder versendet markieren und fragt vorher nach.",
    },
    {
      q: "Ab welchem Tarif gibt es die Claude-Anbindung?",
      a: "Die Claude-Anbindung gibt es ab dem Tarif Shop.",
    },
  ],
  related: ["rollen-und-rechte", "seiten-baukasten", "abo-kennzahlen"],
} satisfies BlogPost;
