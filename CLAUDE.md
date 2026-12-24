# CLAUDE.md – wawisys

Kontextdatei für Claude Code. Liegt im Repo-Root und wird in jeder Session gelesen.

## Was ist das?

Schlanke Warenwirtschaft + Multi-Tenant-Shop („wawisys“). Sprints: `docs/SPRINTPLAN.md` ·
Datenbank/RLS: `docs/DATENBANK.md` ·
Abos für Händler (Phase S): `docs/ABOS.md` · Bewertungen (Phase R): `docs/BEWERTUNGEN.md` ·
Marktplätze (Phase N): `docs/MARKTPLAETZE.md` ·
Seiten-Baukasten (Phase W): `docs/SEITEN-BAUKASTEN.md` ·
Selbst hosten: `docs/SELBST-HOSTEN.md`

## Domains

- `app.wawisys.com` Verwaltung · `<slug>.wawisys.com` und Händler-Domains → Storefront ·
  `demo.wawisys.com` Demo-Shop zum Vorstellen ·
  `app.wawisys.com/mcp` (Claude-MCP, Phase E). wawisys Cloud läuft bei mittwald (`docs/DEPLOYMENT.md`).

## Stack

pnpm + Turborepo · Next.js 16 App Router · TypeScript strict · Tailwind 4 · PostgreSQL 18 + Drizzle ·
Better Auth (Passwort + Magic Link) · Zod · Vitest · Docker Desktop für Postgres und Mailpit

## Befehle

- `docker compose up -d` · `pnpm db:migrate` · `pnpm db:seed` · `pnpm dev`
- Claude Code im Browser (kein Docker): `bash scripts/cloud-session.sh` statt `docker compose up -d`
- Nach jeder Aufgabe: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`
- **Blog:** Jede neue Funktion, jeder Sprint bekommt in derselben PR einen Beitrag für wawisys.com/blog
  (`apps/web/src/lib/blog/posts/`, Datum = Release-Tag, aus Händlersicht, nur belegte Aussagen).
  Ein Hauptkeyword je Beitrag steht in URL, H1, einer H2, Kurzantwort, Fließtext, FAQ und
  Meta-Beschreibung; dazu interne Links – `blog.test.ts` prüft das.

## Harte Regeln

1. **Mandantentrennung per RLS:** Fachliche Daten nur innerhalb von `withTenant(db, tenantId, …)`
   lesen und schreiben. Die Apps verbinden als `wawisys_app` – nie als Besitzer-Rolle.
   Neue Tabelle mit `tenant_id` → RLS-Policy in einer Migration (Test prüft das).
2. **Über Tenant-Grenzen** nur mit einer schmalen `SECURITY DEFINER`-Funktion (docs/DATENBANK.md).
3. **Rechte serverseitig:** `requirePermission("…")` (Rollen in `packages/db/src/roles.ts`) bzw.
   `requireTenant()` in jeder Seite und Server-Action; Menüs blenden nur zusätzlich aus.
4. **Validierung mit Zod** im Server; Fehlermeldungen deutsch.
5. **Keine Hex-Werte in Komponenten** – Design-Tokens aus `packages/ui/src/styles.css`.
6. **Mobile first:** Touch-Ziele ≥ 44 px, Bottom-Navigation auf dem Handy.
7. **Secrets** nur per Env, nie im Code. `.env.example` aktuell halten.
8. `drizzle-orm` nur über `@wawisys/db` importieren (eine Instanz, sonst passen die Typen nicht).
9. Vor Abweichungen vom Stack nachfragen und die Entscheidung im Pull Request begründen.
