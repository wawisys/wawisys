import { VIDEO_SELF_HOSTING } from "@wawisys/ui/videos";
import type { BlogPost } from "../types";

export default {
  slug: "warenwirtschaft-selbst-hosten",
  title: "Warenwirtschaft selbst hosten: wawisys mit Docker installieren (Video)",
  seoTitle: "Warenwirtschaft selbst hosten mit Docker – wawisys",
  description:
    "Warenwirtschaft selbst hosten: wawisys von GitHub laden, .env ausfüllen und mit Docker Compose auf dem eigenen Linux-Server starten – Video in 80 Sekunden.",
  date: "2026-12-29",
  kind: "Anleitung",
  keywords: [
    "warenwirtschaft selbst hosten",
    "wawisys Docker",
    "Open-Source-Warenwirtschaft installieren",
    "Online-Shop selbst hosten",
  ],
  answer:
    "Eine Warenwirtschaft selbst hosten geht mit wawisys auf jedem Linux-Server mit Docker und Docker Compose: drei DNS-Einträge setzen, das Repository von GitHub klonen, in der .env Adressen, Passwörter und das Postfach eintragen und mit „docker compose up -d“ starten. Danach legst du im Browser die erste Firma an.",
  body: `
    wawisys ist Open Source unter der AGPL-3.0. Wer eine eigene IT hat, betreibt Warenwirtschaft und Shops auf dem eigenen Server – ohne Tarife und ohne Grenzen. Wie du die Warenwirtschaft selbst hosten kannst, zeigt das Video in gut 80 Sekunden.

    ## Was brauche ich, um eine Warenwirtschaft selbst hosten zu können?

    - einen Linux-Server mit Docker und Docker Compose, erreichbar auf Port 80 und 443
    - mindestens 2 CPU-Kerne, 4 GB RAM und 20 GB Speicher
    - eine Domain, bei der du DNS-Einträge setzen kannst
    - ein Postfach zum Versenden (SMTP)

    ## Wie läuft die Installation ab?

    1. DNS: Verwaltung (z. B. app.firma.de), Basis der Shop-Adressen und ein Platzhalter für alle Shops zeigen auf den Server.
    2. Das Repository von GitHub klonen und in deploy/selbst-hosten die .env aus der Vorlage anlegen.
    3. Adressen, Passwörter, Schlüssel und das Postfach eintragen; den Schlüssel für die Feldverschlüsselung erzeugt ein Skript.
    4. Mit „docker compose up -d“ starten. Beim Start spielt die Verwaltung die Datenbank ein.
    5. Im Browser registrieren, Firma anlegen und danach die offene Registrierung abschalten.

    Die HTTPS-Zertifikate holt Caddy selbst, auch für eigene Domains der Shops. Ein Backup der Datenbank entsteht jede Nacht.

    ## Was unterscheidet selbst hosten von der wawisys Cloud?

    In der Cloud übernehmen wir Server, Updates und Backups, und es gibt Tarife. Selbst gehostet ist jede Firma frei und unbegrenzt; um Updates und Backups kümmert sich deine IT. Mehr zum Modell steht unter [Open-Source-Warenwirtschaft](/blog/open-source-warenwirtschaft), was Warenwirtschaft und Shop zusammen leisten unter [Warenwirtschaft und Online-Shop](/blog/warenwirtschaft-und-online-shop).
  `,
  faq: [
    {
      q: "Kostet es etwas, die Warenwirtschaft selbst zu hosten?",
      a: "wawisys selbst ist kostenlos; es fallen nur die Kosten für deinen Server, die Domain und das Postfach an.",
    },
    {
      q: "Wie spiele ich Updates ein, wenn ich die Warenwirtschaft selbst hosten will?",
      a: "Mit „git pull“, „docker compose pull“ und „docker compose up -d“. Wer einen festen Stand will, setzt IMAGE_TAG auf ein Release und erhöht die Nummer für ein Update.",
    },
  ],
  related: ["open-source-warenwirtschaft", "warenwirtschaft-und-online-shop", "shop-umzug"],
  video: VIDEO_SELF_HOSTING,
} satisfies BlogPost;
