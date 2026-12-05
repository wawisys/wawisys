# Bei wawisys mitmachen

Danke, dass du wawisys verbessern willst! Fragen und Ideen gehören in die
[Discussions](https://github.com/wawisys/wawisys/discussions), Fehler und konkrete Aufgaben in die
[Issues](https://github.com/wawisys/wawisys/issues/new/choose).

## Bevor du loslegst

- Lies [docs/KONZEPT.md](../docs/KONZEPT.md) (was wawisys ist) und
  [docs/ENTWICKLERREGELN.md](../docs/ENTWICKLERREGELN.md) (wie wir arbeiten). Die harten Regeln
  stehen in [CLAUDE.md](../CLAUDE.md) – sie gelten für Menschen und KI-Assistenten gleich.
- Größere Änderungen erst in einem Issue oder einer Discussion abstimmen. Neue Abhängigkeiten und
  Abweichungen vom Stack nur nach Rückfrage.
- Issues mit dem Label `good first issue` eignen sich für den Einstieg. Wer zuerst einen passenden
  PR einreicht, bekommt ihn gemergt – diese Issues werden nicht zugewiesen.

## Ablauf

1. Repo forken und lokal einrichten (siehe [README](../README.md#entwickeln)).
2. Branch anlegen: `git checkout -b fix/kurze-beschreibung`
3. Änderung machen, Tests ergänzen.
4. Lokal prüfen:

   ```sh
   pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm test:db
   ```

5. Committen – deutsch, ein Satz, was sich für Nutzer ändert.
6. Pushen und einen Pull Request gegen `main` öffnen. Mit dem PR stimmst du der
   [Contributor License Agreement](CLA.md) zu.
7. Review abwarten. Gemergt wird nur mit grüner CI.

## Was wir besonders genau prüfen

- **Mandantentrennung:** Fachliche Daten nur über `withTenant(…)`, neue Tabellen mit `tenant_id`
  brauchen eine RLS-Policy.
- **Rechte serverseitig** mit `requirePermission(…)` bzw. `requireTenant()`.
- **Validierung mit Zod**, Fehlermeldungen auf Deutsch.
- **Keine Secrets** im Code; neue Umgebungsvariablen in `.env.example`.
- **Mobile first** und barrierefrei (Touch-Ziele ≥ 44 px).

## Sicherheitslücken

Bitte nie als öffentliches Issue – siehe [SECURITY.md](../SECURITY.md).

## Verhalten

Es gilt unser [Verhaltenskodex](CODE_OF_CONDUCT.md).
