import type { BlogPost } from "../types";

export default {
  slug: "open-source-warenwirtschaft",
  title: "Open-Source-Warenwirtschaft mit Shop: selbst hosten oder Cloud",
  seoTitle: "Open-Source-Warenwirtschaft mit Shop",
  description:
    "wawisys ist eine Open-Source-Warenwirtschaft mit Online-Shop unter der AGPL-3.0: in der wawisys Cloud nutzen oder mit Docker Compose selbst hosten.",
  date: "2026-12-23",
  kind: "Neuigkeiten",
  keywords: [
    "Open-Source-Warenwirtschaft",
    "Warenwirtschaft selbst hosten",
    "Open Source Online-Shop",
    "AGPL-3.0",
  ],
  answer:
    "wawisys ist eine Open-Source-Warenwirtschaft mit Online-Shop. Der Quellcode liegt unter der AGPL-3.0 offen auf GitHub. Du nutzt entweder die wawisys Cloud, bei der wir Server, Updates und Backups übernehmen, oder deine IT betreibt wawisys mit Docker Compose auf dem eigenen Server – dann ohne Tarife und Grenzen.",
  body: `
    Artikel, Lager, Bestellungen, Rechnungen und Shop in einer App – und dazu der komplette Quellcode zum Nachlesen. Seit heute zeigt das auch die Startseite von wawisys.com.

    ## Was heißt Open-Source-Warenwirtschaft bei wawisys?

    Als Open-Source-Warenwirtschaft steht der Quellcode von wawisys auf [GitHub](https://github.com/wawisys/wawisys) unter der GNU Affero General Public License v3.0 (AGPL-3.0). Jeder kann nachsehen, wie wawisys arbeitet – etwa wie die Daten verschiedener Händler voneinander getrennt sind. Wer wawisys verändert und anderen übers Netz anbietet, muss den geänderten Quellcode zugänglich machen. Verwaltung und Shops zeigen dafür einen Link „Quellcode“.

    Name und Logo von wawisys sind nicht mitlizenziert; was dabei gilt, steht in der Markenrichtlinie im Repository.

    ## Cloud oder selbst hosten: Was passt zu mir?

    - **wawisys Cloud:** Konto auf app.wawisys.com anlegen, Tarif wählen, fertig. Server, Updates und Backups übernehmen wir, die Daten liegen bei mittwald in Deutschland. Die Tarife findest du unter [Preise](/#preise).
    - **Selbst hosten:** Für Unternehmen mit eigener IT. wawisys läuft per Docker Compose mit Verwaltung, Shops, Postgres und Caddy, das die HTTPS-Zertifikate auch für Händler-Domains selbst holt. Es gibt keine Tarife und keine Grenzen.

    Die Funktionen sind dieselben – vom [Shop-Umzug](/blog/shop-umzug) über die [E-Rechnung](/blog/e-rechnung-zugferd-xrechnung) bis zum [DATEV-Export](/blog/datev-export).

    ## Was brauche ich, um die Open-Source-Warenwirtschaft selbst zu hosten?

    1. Einen Linux-Server mit Docker und Docker Compose, erreichbar auf Port 80 und 443 – mindestens 2 CPU-Kerne, 4 GB RAM und 20 GB Speicher.
    2. Eine Domain, bei der du DNS-Einträge setzen kannst, zum Beispiel für app.firma.de und die Shop-Adressen.
    3. Ein Postfach zum Versenden (SMTP), denn ohne Mail gibt es keine Bestätigung der Registrierung.

    Die Schritte stehen in der [Anleitung zum Selbsthosten](https://github.com/wawisys/wawisys/blob/main/docs/SELBST-HOSTEN.md). Nach dem ersten Konto schaltest du die offene Registrierung ab und lädst dein Team per Einladung ein – mit den passenden [Rollen und Rechten](/blog/rollen-und-rechte).

    ## Wie bringe ich mich ein?

    Fragen und Ideen gehören in die GitHub-Discussions, Fehler und Wünsche in die Issues. Was neu ist, steht in den Releases – und hier im [wawisys-Blog](/blog/wawisys-blog).
  `,
  faq: [
    {
      q: "Ist die Open-Source-Warenwirtschaft wawisys kostenlos?",
      a: "Selbst gehostet gibt es keine Tarife und Grenzen; Server und Betrieb übernimmt deine IT. In der wawisys Cloud zahlst du einen Tarif und wir kümmern uns um Server, Updates und Backups.",
    },
    {
      q: "Darf ich wawisys verändern?",
      a: "Ja, die AGPL-3.0 erlaubt das. Bietest du die veränderte Version anderen übers Netz an, musst du deren Quellcode zugänglich machen. Name und Logo sind nicht mitlizenziert.",
    },
    {
      q: "Wo finde ich den Quellcode?",
      a: "Auf GitHub unter github.com/wawisys/wawisys, zusammen mit der Anleitung zum Selbsthosten, den Releases und den Discussions.",
    },
  ],
  related: [
    "warenwirtschaft-und-online-shop",
    "shop-umzug",
    "rollen-und-rechte",
    "warenwirtschaft-selbst-hosten",
  ],
} satisfies BlogPost;
