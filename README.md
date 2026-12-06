<p align="center">
  <a href="https://wawisys.com">
    <img src="./.github/assets/logo.svg" width="96" height="96" alt="wawisys-Logo" />
  </a>
</p>

<h2 align="center">Warenwirtschaft und Shop in einem – Open Source</h2>

<p align="center">
  <a href="https://wawisys.com">Website</a> ·
  <a href="./docs/KONZEPT.md">Dokumentation</a> ·
  <a href="https://github.com/wawisys/wawisys/projects">Roadmap</a> ·
  <a href="https://github.com/wawisys/wawisys/discussions">Discussions</a> ·
  <a href="https://demo.wawisys.com">Demo</a>
</p>

<p align="center">
  <a href="https://wawisys.com">
    <img src="./.github/assets/cover.png" alt="wawisys – Dashboard und Shop" />
  </a>
</p>

# Warum wawisys

Kleine Händler pflegen Artikel, Lager und Bestellungen oft in mehreren Systemen: einer
Warenwirtschaft, einem Shop und dazu Tabellen. wawisys bringt das zusammen. Firma registrieren,
Artikel anlegen, mobilen Shop auf eigener Domain live schalten – Bestand, Bestellungen, Abos und
Bewertungen laufen an einer Stelle. Jede Firma ist per Row Level Security sauber von den anderen
getrennt. Mehr dazu im [Konzept](docs/KONZEPT.md).

# Installation

### Cloud

Am schnellsten geht es mit der gehosteten Version: Konto auf
[app.wawisys.com](https://app.wawisys.com) anlegen, fertig. Server und Updates übernehmen wir.

### Selbst hosten

Unternehmen mit eigener IT betreiben wawisys auf dem eigenen Server: Docker Compose mit
Verwaltung, Shops, Postgres und Caddy (HTTPS auch für Händler-Domains), ohne Tarife und Grenzen.
Anleitung: [docs/SELBST-HOSTEN.md](docs/SELBST-HOSTEN.md). Eigenes Repo, eigene Änderungen und
Updates übernehmen – auch ohne GitHub: [docs/EIGENE-VERSION.md](docs/EIGENE-VERSION.md).

# Alles, was ein Shop braucht

<!-- Illustrationen im Stil der Oberfläche (Beispielshop „nordfaden“); echte Screenshots können sie später ersetzen -->

### Artikel und Lager

Artikel mit Varianten, mehrere Lager, Mindestbestände und Inventur – am Handy wie am Rechner.

<p align="center"><img src="./.github/assets/feature-artikel.png" alt="Artikel und Lager" width="800" /></p>

### Shop auf eigener Domain

Mobiler Shop unter `<name>.wawisys.com` oder der eigenen Domain, mit Logo, Markenfarbe und Schrift
des Händlers.

<p align="center"><img src="./.github/assets/feature-shop.png" alt="Shop" width="800" /></p>

### Bestellungen, Rechnungen und Versand

Bestellungen bearbeiten, Rechnungen als PDF, Rabattcodes und Zahlungsarten.

<p align="center"><img src="./.github/assets/feature-bestellungen.png" alt="Bestellungen" width="800" /></p>

### Abos und Bewertungen

Kundenabos mit Pausieren, Überspringen und Kündigen ([docs/ABOS.md](docs/ABOS.md)) und
Produktbewertungen mit Bitte um Bewertung nach dem Versand ([docs/BEWERTUNGEN.md](docs/BEWERTUNGEN.md)).

<p align="center"><img src="./.github/assets/feature-abos.png" alt="Abos und Bewertungen" width="800" /></p>

### Umzug und KI

Umzugs-Assistent für bestehende Shops und eine Verbindung zu Claude (MCP) unter
`app.wawisys.com/mcp`: Bestand, Bestellungen und Berichte per Chat.

<p align="center"><img src="./.github/assets/feature-umzug-ki.png" alt="Umzug und KI" width="800" /></p>

# Stack

- [TypeScript](https://www.typescriptlang.org/) im Monorepo mit [pnpm](https://pnpm.io/) und
  [Turborepo](https://turborepo.com/)
- [Next.js 16](https://nextjs.org/) (App Router) für Verwaltung, Shops und Marketing-Seite
- [PostgreSQL 18](https://www.postgresql.org/) mit [Drizzle](https://orm.drizzle.team/) und Row
  Level Security
- [Better Auth](https://www.better-auth.com/) (Passwort und Magic Link), [Zod](https://zod.dev/)
- [Tailwind CSS 4](https://tailwindcss.com/), [Vitest](https://vitest.dev/) und
  [Playwright](https://playwright.dev/)

# Mitmachen

- [Discussions](https://github.com/wawisys/wawisys/discussions) – Fragen und Ideen
- [Issues](https://github.com/wawisys/wawisys/issues/new/choose) – Fehler melden, Funktionen wünschen
- [Releases](https://github.com/wawisys/wawisys/releases) – was neu ist
- [Beitragen](.github/CONTRIBUTING.md) · [Verhaltenskodex](.github/CODE_OF_CONDUCT.md) ·
  [Sicherheitslücke melden](SECURITY.md)

# Lizenz

wawisys steht unter der [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). Wer
wawisys verändert und als Dienst im Netz anbietet, muss den geänderten Quellcode den Nutzern
zugänglich machen. Name und Logo sind nicht mitlizenziert ([Markenrichtlinie](.github/TRADEMARK.md)).
Software Dritter und ihre Lizenzen: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

# Entwickeln

## Lokal starten

Voraussetzungen: Node 24, pnpm 10, Docker Desktop.

```sh
pnpm install
docker compose up -d        # Postgres 18 (Port 5462) + Mailpit (SMTP 1027, Web 8027)
pnpm db:migrate             # als Besitzer-Rolle
pnpm db:seed                # demo@wawisys.test / demo-passwort-123, Shop „demo“
pnpm dev                    # Admin :3100, Storefront :3101
```

`*.localhost` lösen nur Chrome und Firefox selbst auf – Safari fragt den macOS-Resolver, der die
Subdomains nicht kennt. Deshalb nimmt die Storefront lokal auch `localhost:3101/s/<slug>` an
(nur im Dev-Modus). `curl` braucht einen `Host`-Header.
Umgebungsvariablen: [.env.example](.env.example). Ohne Angabe gelten lokale Vorgaben, die zu
`docker-compose.yml` passen – für die Entwicklung ist keine `.env` nötig.

Demo-Katalog (20 Artikel „nordfaden“) einspielen: API-Schlüssel mit `products:write` anlegen, dann
`WAWISYS_API_KEY=wws_… node scripts/demo-katalog.mjs http://localhost:3100`.

Registrierung ausprobieren: http://localhost:3100/registrieren → Bestätigungsmail in Mailpit →
Link öffnen → Tenant, Owner-Mitgliedschaft und Shop entstehen, Dashboard öffnet sich.

## Befehle

| Befehl                                       | Zweck                                                               |
| -------------------------------------------- | ------------------------------------------------------------------- |
| `pnpm dev` / `pnpm build`                    | beide Apps                                                          |
| `pnpm lint` · `pnpm typecheck` · `pnpm test` | Prüfungen (Unit-Tests ohne Datenbank)                               |
| `pnpm test:db`                               | RLS-Isolation gegen `wawisys_test` (braucht `docker compose up -d`) |
| `pnpm db:generate`                           | Migration aus dem Schema erzeugen (`packages/db/drizzle`)           |
| `pnpm db:migrate` · `pnpm db:seed`           | Migrationen anwenden, Demo-Daten anlegen                            |
| `pnpm --filter @wawisys/admin e2e`           | Browsertests der Abnahmen (siehe unten)                             |
| `pnpm --filter @wawisys/storefront e2e`      | Browsertests Cookie-Banner                                          |

## Browsertests (Playwright)

Die Abnahmen aus der Aufgabenliste laufen als Klickpfade in Chromium, je einmal als Handy und am
Rechner: Rabattcodes, Menü und mehrere Lager, Team-Einladung, Betreiber-Bereich, Bewertungen,
Kundenabos (`apps/admin/e2e/`). Voraussetzungen: `docker compose up -d`, Migrationen und Seed,
Mailpit auf SMTP 1027 / Web 8027 (die Tests lesen Mails über dessen API) und einmal
`pnpm --filter @wawisys/admin exec playwright install chromium`.

```sh
pnpm --filter @wawisys/admin e2e                       # startet Admin und Storefront, falls sie nicht laufen
pnpm --filter @wawisys/admin e2e --project desktop -g Rabatt   # nur ein Ablauf
```

- Laufen schon Dev-Server, nutzen die Tests sie. Für den Betreiber-Bereich muss die Verwaltung
  dann mit `OPERATOR_EMAILS=e2e-betreiber@wawisys.test` gestartet sein (startet Playwright sie
  selbst, setzt es das).
- Testdaten heißen „E2E …“ bzw. `e2e-…@wawisys.test` und liegen im Demo-Shop der
  Entwicklungs-DB; vor und nach jedem Lauf räumt `e2e/global-setup.ts` sie weg (auch Mails in
  Mailpit, Rechnungs-PDFs und Fotos). Bewertungs-Einstellungen des Demo-Shops werden
  wiederhergestellt.
- Zahlungen laufen über Vorkasse; fremde Hosts beantworten die Tests selbst. Wartezeiten
  (Bitte um Bewertung „x Tage nach Versand“) überspringen sie direkt in der DB.
- Nicht in der CI: Dort gibt es keine Datenbank mit Seed und keine Mailpit.

## Aufbau

```
apps/admin        Next.js 16 – Verwaltung (PWA, mobile-first), Better Auth
apps/storefront   Next.js 16 – Shops, Auflösung per Hostname (src/proxy.ts)
packages/db       Drizzle-Schema, Migrationen inkl. RLS, Tenant-Kontext, Seed
packages/ui       Design-Tokens (Tailwind 4) und Basis-Komponenten im shadcn-Stil
docker/           Init-Skript für Postgres (Rollen)
docs/             Konzept, Datenbank, Entscheidungen
```

Mandantentrennung und Rollen: [docs/DATENBANK.md](docs/DATENBANK.md).
Abweichungen vom Startprompt: [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md).
Sprints: [docs/SPRINTPLAN.md](docs/SPRINTPLAN.md) · Betrieb: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
