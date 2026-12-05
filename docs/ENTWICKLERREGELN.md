# Entwicklerregeln – wawisys

Gilt für Menschen und KI-Assistenten. Übernommen aus den Regeln von inhouseticket und wanalyse
(Len, 26.10.2026), gekürzt auf das, was hier zutrifft. Die **harten Regeln stehen in
`CLAUDE.md`** (Mandantentrennung, Rechte, Zod, Tokens, Mobile first, Secrets) und werden hier
nicht wiederholt – bei Widerspruch gilt `CLAUDE.md`, und diese Datei wird angepasst.
`docs/SPRINTPLAN.md` bestimmt Reihenfolge und Umfang, `docs/KONZEPT.md` das Produkt,
`docs/ENTSCHEIDUNGEN.md` hält fest, warum etwas so ist.

> Regeln, die nicht automatisch geprüft werden, werden nicht eingehalten. Wo es geht, steht
> dahinter, was sie prüft.

## 1. Arbeitsweise

1. **Prüfen, nicht annehmen.** Vor einer Änderung Schema, Migrationen und vorhandene Bausteine
   lesen. Next.js 16 weicht vom Trainingswissen ab (`proxy.ts` statt Middleware) – Doku in
   `node_modules/next/dist/docs/`.
2. **Kleine Schritte.** Eine Aufgabe = ein Commit, der für sich ausrollbar ist.
3. **Keine ungefragten Zusatzfunktionen.** Ideen gehen in den Sprintplan.
4. **Keine neue Abhängigkeit ohne Rückfrage:** was löst sie, was kostet sie, wie ginge es mit
   Bordmitteln. Festhalten in `ENTSCHEIDUNGEN.md`.
5. **Keine erfundenen Werte.** Beispielwerte nur dort, wo sie als Beispiel erkennbar sind.
6. **Unsicherheit benennen** statt raten.
7. Nichts löschen oder umformatieren, was nicht zur Aufgabe gehört.

## 2. Git und Ausrollen

- Commits deutsch, ein Satz, was sich für Nutzer ändert. Direkt auf `main`; `main` ist immer
  ausrollbar.
- Ausgerollt wird von Hand nach grünem CI (`docs/DEPLOYMENT.md`), nie mit rotem Lauf.
- Neue Tabelle, Constraint oder Funktion mit Tragweite → Eintrag in `ENTSCHEIDUNGEN.md` mit
  Datum und verworfenen Alternativen.
- Migrationen nur über `pnpm db:generate` bzw. als eigene SQL-Migration; committete Migrationen
  nie nachträglich ändern.

## 3. Code

- TypeScript `strict` + `noUncheckedIndexedAccess` (tsconfig). Kein `any`, `unknown` plus
  Prüfung. `@ts-expect-error` nur mit Begründung.
- Server Components sind Standard, `"use client"` so tief im Baum wie möglich.
- Komponente rendert, `lib/` rechnet, `packages/db/src/queries/` holt.
- Datum, Zahl, Geld nur über `Intl` (`de-DE`), Beträge in Cent als ganze Zahl.
- Bausteine aus `packages/ui` zuerst prüfen; jeden gibt es genau einmal.
- Richtwert: Komponente ≤ 200 Zeilen, Route-Handler ≤ 120 Zeilen, sonst aufteilen.
- Zahlen mit Bedeutung als benannte Konstante (`PAYMENT_GRACE_DAYS`, `MAX_UPLOAD_BYTES`).

## 4. Server und Daten

- Jede Eingabe am Rand mit Zod: Server Actions, Route-Handler, MCP-Werkzeuge, Umgebung beim
  Start (`lib/env.ts`, in Produktion ohne Standardwerte für Geheimnisse).
- Zeiten als `timestamptz` (UTC), Umrechnung nach `Europe/Berlin` nur in der Oberfläche.
- Fremde Dienste (PayPal, Mollie, Importer) sind nie die Wahrheit aus der Anfrage: Webhooks
  und Rücksprünge lösen nur einen Abgleich beim Dienst aus, Beträge kommen aus `plans.ts`
  bzw. der Bestellung, nie vom Client.

## 5. Sicherheit

Ergänzt `CLAUDE.md` Regeln 1–3 und 7.

| Regel                                                                                                                                                                              | Geprüft durch                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Keine Geheimnisse im Repo – **das Repo ist öffentlich**, also auch nicht in der Historie                                                                                           | CI-Job `sicherheit` (gitleaks, `.gitleaks.toml`)                                |
| Keine bekannte Lücke ab „hoch“ in Abhängigkeiten, die in Betrieb gehen                                                                                                             | CI-Job `sicherheit` (`pnpm audit --prod`), Dependabot                           |
| Mandantentrennung: jede Tabelle mit `tenant_id` hat RLS                                                                                                                            | `rls.db.test.ts`                                                                |
| Rechte serverseitig in jeder Seite, Aktion und Route                                                                                                                               | `server-actions.test.ts` (jede Server-Action), `sicherheit.db.test.ts` (Rollen) |
| Server ruft Adressen von Nutzern nur über `safeFetch` ab (`lib/safe-fetch.ts`): interne Ziele werden beim Verbindungsaufbau gesperrt, auch in IPv6 verpackt, keine Weiterleitungen | `safe-fetch.test.ts`, `url-check.test.ts`                                       |
| Webhooks von außen nur mit geprüfter Signatur bzw. Abgleich beim Absender                                                                                                          | `paypal/webhook/route.test.ts`, `paypal.test.ts`; Mollie per Code-Review        |
| API-Schlüssel, Einladungen, Tokens nur gehasht speichern, Klartext genau einmal zeigen                                                                                             | Code-Review                                                                     |
| Ein Schlüssel hat nie mehr Rechte als die Person, die ihn anlegt, und endet mit ihrer Mitgliedschaft                                                                               | `sicherheit.db.test.ts`                                                         |
| Rate-Limits für Anmeldung (je Adresse, nicht nur über Better Auths Router), Kasse, API und MCP                                                                                     | `auth-limit.test.ts`, `rate-limit.test.ts`                                      |
| Antworten verraten nicht, ob es ein Konto gibt                                                                                                                                     | Code-Review                                                                     |
| Kein `dangerouslySetInnerHTML` außer für JSON-LD (mit `<`-Escape)                                                                                                                  | Code-Review                                                                     |
| Uploads am Inhalt prüfen (sharp liest das Bild), nicht an Endung oder MIME-Header                                                                                                  | `media.test.ts`                                                                 |
| Sicherheits-Header inkl. Content-Security-Policy in allen drei Apps                                                                                                                | `next.config.ts`, live mit `curl -I`                                            |
| Keine personenbezogenen Daten, Tokens oder Zugangsdaten in Logs                                                                                                                    | Code-Review                                                                     |

## 6. Fehlerbehandlung

- Keine leeren `catch`-Blöcke ohne Grund; mindestens Logging ohne personenbezogene Daten und
  ein sichtbarer Zustand.
- Nutzer sehen nie einen rohen Fehlercode ohne Handlungsmöglichkeit.
- Fremde Dienste dürfen ausfallen: Die Seite zeigt, was geht, und sagt, was fehlt.

## 7. Barrierefreiheit

- Kontrast ≥ 4,5:1 für Text, ≥ 3:1 für Bedienelemente (`-text`-Tokens in `styles.css`).
- Sichtbarer Fokusring, nie `outline: none` ohne Ersatz.
- Dialoge: Fokus bleibt drin, `Esc` schließt, Fokus kehrt zurück.
- Asynchrone Änderungen über `aria-live` melden; Farbe nie als einziger Informationsträger.

## 8. Tests und Gates

- Nach jeder Aufgabe: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.
- **CI** (`.github/workflows/ci.yml`): Format, Lint, Typen, Tests, Build, Migrationen, DB-Tests,
  Secret-Scan, Abhängigkeitsprüfung. Images entstehen nur, wenn alles grün ist.
- **Zwei Firmen sehen ihre Daten getrennt** – DB-Tests, nie übersprungen.
- Performance: Lighthouse mobil ≥ 95 für Shop und Website (Simulation **und** echte Drosselung,
  `docs/SPRINTPLAN.md` C9).
- Klickpfade im Browser (Playwright, nur lokal gegen die Entwicklungs-DB, nicht in der CI):
  `pnpm --filter @wawisys/admin e2e` spielt die Abnahmen durch (Rabattcodes, Lager, Team,
  Betrieb, Bewertungen, Abos), `pnpm --filter @wawisys/storefront e2e` den Cookie-Banner –
  Voraussetzungen und Aufräumen im README. Was dort nicht abgedeckt ist, wird weiter im
  Produktions-Build per Chrome geprüft, bevor es ausgerollt wird.
