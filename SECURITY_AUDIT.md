# Krypto- & Sicherheits-Audit – wawisys

Stand: 06.11.2026 · Basis `origin/main` @ `6be47b0` · Modus: **fix** (Audit und Fixes von Len freigegeben)
Grundlage: OWASP ASVS 4/5, OWASP Cryptographic/Password Storage Cheat Sheets, BSI TR-02102, DSGVO Art. 32.
Branch `security/krypto-audit`, Umsetzung am Ende.

## Kurzfazit

Die Grundlage ist gut: nur `node:crypto`, Zufall überall aus `randomBytes`, API-Schlüssel, Einladungen,
Portal-Links, Bewertungs-Links und OAuth-Tokens nur als SHA-256-Hash, alle Signaturvergleiche mit
`timingSafeEqual`, Zahlungs-, Versand-, Import- und Webhook-Zugänge der Händler AES-256-GCM-verschlüsselt,
SMTP nur mit TLS, Rate-Limits je Adresse, RLS für die Mandantentrennung. gitleaks über alle 159 Commits:
**keine Funde**. Kein verbotenes Muster im Produktivcode.

Die Lücken lagen an drei Stellen:

1. **Format der Verschlüsselung** (F-01): kein Kontext (AAD), kein `keyId`, Schlüssel per SHA-256 statt HKDF,
   eigenes Format statt `v1:<keyId>:…`. Ein Wert ließ sich zwischen Spalten und Firmen vertauschen.
2. **Passwörter** (F-02): Better Auths scrypt mit 32 MiB, unter der OWASP-Empfehlung, kein Argon2id.
3. **HSTS** (F-04) fehlte in allen drei Apps.

Kein Finding ist „Kritisch“ oder „Hoch“. Alle drei Kernpunkte und F-03 (eigene Schlüssel für die
Feldverschlüsselung) sind im Branch gefixt.

| Phase               | Ampel vorher | nachher | Kurz                                                                                                        |
| ------------------- | ------------ | ------- | ----------------------------------------------------------------------------------------------------------- |
| 1 Transport         | 🟡           | 🟢      | SMTP mit TLS-Pflicht, Cookies `Secure`/`HttpOnly`/`Lax`; HSTS fehlte (gefixt). Redirect HTTP→HTTPS: Prüfen  |
| 2 Data at Rest      | 🟡           | 🟡      | K3 verschlüsselt (jetzt mit AAD/keyId/HKDF); K2 (Kunden, Bestellungen) und Dumps im Klartext (begründet)    |
| 3 Passwörter        | 🟡           | 🟢      | scrypt 32 MiB → Argon2id 64 MiB mit Rehash beim Login; Limits je Adresse und IP                             |
| 4 Tokens/Sessions   | 🟢           | 🟢      | CSPRNG, Hashes, HMAC, timing-safe; Feed-Token verlängert; kleine akzeptierte Reste                          |
| 5 Schlüssel/Secrets | 🟡           | 🟢      | Repo und Historie sauber; eigenes `ENCRYPTION_KEYS` mit `keyId` und Rotation, erzeugt beim Ausrollen (F-03) |
| 6 Verbotene Muster  | 🟢           | 🟢      | `Math.random` nur als UI-Fallback für IDs und im Lasttest; nichts im Sicherheitskontext                     |
| 8 Basis-Checks      | 🟡           | 🟡      | CSP, nosniff, Referrer-/Permissions-Policy, frame-ancestors da; 1× moderat (esbuild, nur Dev)               |
| 9 DSGVO             | –            | –       | Textbaustein unten                                                                                          |

---

## Phase 0 – Inventar

**Stack:** pnpm 10 + Turborepo, Node 24 (`node:24-alpine`), Next.js 16 (`apps/admin` Verwaltung,
`apps/storefront` Shops, `apps/web` Website), TypeScript strict, Drizzle 0.45 + postgres-js 3.4,
PostgreSQL 18 mit RLS (`withTenant`, Rolle `wawisys_app` ohne BYPASSRLS), Better Auth 1.7.12
(Passwort, Magic Link, `@better-auth/oauth-provider` für den Claude-MCP-Connector), Zod, Vitest.

**Datenspeicher:**

- PostgreSQL 18 als Container `db` im mittwald-Stack (Volume `pgdata`); täglicher `pg_dump` (Dienst `backup`,
  Volume `backups`, 14 Tage); mittwald-Projektbackup jede Nacht (30 Tage, enthält die Volumes)
- Dateisystem `STORAGE_DIR` (Volume `storage`): Produktbilder, Logos, Bewertungsfotos (öffentlich über
  `/media`, nur Bildformate, kein SVG), Rechnungs-PDFs und digitale Downloads (nur über Rechteprüfung bzw.
  signierte, ablaufende Links), Import-Dateien
- Kein Redis; Rate-Limits im Speicher bzw. in der Datenbank

**Externe Verbindungen:** Mollie (API-Schlüssel oder Mollie Connect OAuth), PayPal (Tarif-Abrechnung,
Webhook mit Abgleich bei PayPal), Sendcloud und DHL (Versand, Sendcloud-Webhook mit HMAC), Umzugsquellen
(Shopify, WooCommerce, Shopware, weclapp, plentyONE, Billbee), OpenAI Conversions API (App „ChatGPT Ads“),
mittwald-API (Shop-Subdomains), SMTP, ausgehende Händler-Webhooks (signiert, SSRF-Schutz `safeFetch`),
Claude über MCP/OAuth (`/mcp`).

### Datenklassifizierung

| Klasse | Objekt (Tabelle.Spalte bzw. Ort)                                                                                                | Schutz heute                                                                         |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| K3     | `account.password`                                                                                                              | jetzt Argon2id (vorher scrypt, F-02)                                                 |
| K3     | `payment_accounts.secret_encrypted/access_token_encrypted` (Mollie-Schlüssel, Refresh-/Access-Token)                            | AES-256-GCM, `ENCRYPTION_KEYS` (F-01, F-03)                                          |
| K3     | `shipping_accounts.secret_encrypted` (Sendcloud-Secret, DHL-Passwort)                                                           | AES-256-GCM, `ENCRYPTION_KEYS` (F-01, F-03)                                          |
| K3     | `import_sources.secret_encrypted`, `webhook_endpoints.secret_encrypted`, `chatgpt_ads_settings.api_key_encrypted`               | AES-256-GCM, `ENCRYPTION_KEYS` (F-01, F-03)                                          |
| K3     | `oauth_client.client_secret`                                                                                                    | jetzt AES-256-GCM mit `ENCRYPTION_KEYS` (vorher Better Auth mit `AUTH_SECRET`, F-03) |
| K3     | `api_keys.hash`, `team_invitations.token_hash`, `subscription_portal_tokens/sessions.token_hash`, Review-Token, Vorschau-Token  | SHA-256 ✓                                                                            |
| K3     | `oauth_access_token/refresh_token.token`                                                                                        | SHA-256 (`storeTokens`) ✓                                                            |
| K3     | `verification` (Magic Link)                                                                                                     | `storeToken: "hashed"` ✓; E-Mail-Bestätigung als signiertes JWT                      |
| K3     | `session.token`                                                                                                                 | Klartext (Better-Auth-Standard, Cookie signiert, F-06)                               |
| K3     | `account.access_token/refresh_token/id_token`                                                                                   | ungenutzt (kein Social Login)                                                        |
| K3     | Env: `AUTH_SECRET`, `PAYMENT_SECRET`, DB-Passwörter, `SMTP_PASSWORD`, PayPal/Mollie/DHL/Billbee/mittwald-Zugänge                | nur `deploy/.env` / mittwald-Stack ✓                                                 |
| K2     | `user` (Name, E-Mail), `customers` (Name, Adresse, Telefon), `orders` (Adressen, Positionen), Abos, Bewertungen, Einwilligungen | Klartext (Suche, Rechnungen), RLS je Firma (F-07)                                    |
| K2     | Rechnungs-PDFs, Import-Dateien, Bewertungsfotos im Volume `storage`                                                             | außerhalb des Webroots, Auslieferung nur geprüft bzw. öffentlich                     |
| K2     | `orders.status_token`, `chatgpt_ads_settings.feed_token`                                                                        | Klartext (F-05)                                                                      |
| K2     | `tenants.iban/bic` (Bankverbindung des Händlers für seine Rechnungen)                                                           | Klartext, steht ohnehin auf jeder Rechnung                                           |
| K1     | Jobs, Betreiber-Protokoll, Logs (`console.*` meist nur Fehlermeldung)                                                           | –                                                                                    |
| K0     | Website, öffentliche Shopseiten, Produktbilder                                                                                  | –                                                                                    |

**Wo liegen Secrets:** Produktion nur als Umgebungsvariablen im mittwald-Stack (`deploy/compose.mittwald.yml`
mit `${…}`-Platzhaltern, Werte in `deploy/.env`, gitignored). `env.ts` verlangt in Produktion `AUTH_SECRET`
und `PAYMENT_SECRET` (≥ 32 Zeichen) sowie `ENCRYPTION_KEYS` (Admin und Storefront), lokal gibt es einen erkennbaren Platzhalter (in `.gitleaks.toml`
erlaubt). `.env.example` nur mit leeren Werten. Die Storefront bekommt `AUTH_SECRET` nicht.

---

## Findings

| ID   | Schwere | Phase | Datei:Zeile                                                                                                                          | Problem                                                                                                                                                                                                                                                                                                                                                           | Fix                                                                                                                                                                                               | Aufwand |
| ---- | ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| F-01 | Mittel  | 2/5   | `packages/db/src/secret-box.ts:10-31` (vor dem Fix)                                                                                  | AES-256-GCM ohne Associated Data: ein verschlüsselter Mollie-Schlüssel ließ sich per DB-Schreibzugriff in eine andere Firma oder Spalte kopieren und wurde dort entschlüsselt. Schlüssel = SHA-256(Präfix ‖ Secret) statt HKDF, kein `keyId`, Format `v1.<iv>.<tag>.<daten>` statt Standard.                                                                      | Format `v1:<keyId>:<base64url(nonce‖ct‖tag)>`, HKDF-SHA256, AAD `tabelle.spalte:tenantId`; Altformat weiter lesen; Migrationsskript `upgrade-secrets.js` mit `--dry-run`; rekey.ts nutzt `keyId`. | M       |
| F-02 | Mittel  | 3     | `apps/admin/src/lib/auth.ts:52-59`                                                                                                   | Better Auth hasht standardmäßig mit scrypt N = 2^14, r = 16, p = 1 (32 MiB). OWASP verlangt Argon2id (≥ 19 MiB, t = 2) bzw. scrypt ≥ 2^17 bei r = 8; der Standard dieses Audits Argon2id.                                                                                                                                                                         | `emailAndPassword.password.{hash,verify}` mit Argon2id m = 64 MiB, t = 3, p = 1 (`node:crypto`), scrypt-Altbestand prüfen, nach Login ersetzen.                                                   | M       |
| F-03 | Niedrig | 5     | `apps/admin/src/lib/auth.ts` (`secret: env.AUTH_SECRET`, `oauthProvider` mit `disableJwtPlugin`), `apps/admin/src/lib/secret-box.ts` | `AUTH_SECRET` trägt Better-Auth-Sitzungen, die von Better Auth verschlüsselten `oauth_client.client_secret` **und** die Feldverschlüsselung. Kryptografisch jetzt per HKDF getrennt, aber ein Wechsel meldet alle ab, und `oauth_client.client_secret` deckt `rekey.ts` nicht ab (vertrauliche OAuth-Clients wären danach kaputt; Claude nutzt PKCE ohne Secret). | Eigenes `ENCRYPTION_KEY` (bzw. Schlüsselliste mit `keyId`) nur für secret-box einführen; Better Auths `secrets`-Rotation prüfen. Braucht eine neue Produktionsvariable → Len.                     | M       |
| F-04 | Mittel  | 1     | `apps/admin/next.config.ts:58-66`, `apps/storefront/next.config.ts:24-30`, `apps/web/next.config.ts:42-49`                           | Kein `Strict-Transport-Security`. Ohne HSTS kann der erste Aufruf über HTTP abgefangen werden (SSL-Stripping), auch wenn mittwald umleitet.                                                                                                                                                                                                                       | HSTS `max-age=31536000`; `includeSubDomains` nur auf `app.wawisys.com` – auf `wawisys.com` gälte es für alle Shop-Subdomains, auf Händler-Domains für deren ganze Domain.                         | S       |
| F-05 | Niedrig | 4     | `packages/db/src/queries/orders.ts:289`, `packages/db/src/queries/chatgpt-ads.ts:36`                                                 | `orders.status_token` (192 Bit) und das Feed-Token liegen im Klartext. Das Feed-Token hatte nur 16 Zeichen a–z0–9 (≈ 80 Bit, unter 128 Bit).                                                                                                                                                                                                                      | Status-Token: akzeptiert – wer den Dump hat, hat die Bestelldaten ohnehin; Links in alten Mails müssen gültig bleiben. Feed-Token auf 32 Zeichen (≈ 160 Bit).                                     | S       |
| F-06 | Niedrig | 4     | Better Auth `session.token`                                                                                                          | Sitzungs-Token im Klartext in der DB (Better-Auth-Standard).                                                                                                                                                                                                                                                                                                      | Akzeptiert: das Cookie trägt zusätzlich eine HMAC-Signatur mit `AUTH_SECRET`, ein Dump allein reicht nicht.                                                                                       | –       |
| F-07 | Mittel  | 2     | `customers`, `orders`, Abo- und Bewertungstabellen; `deploy/compose.mittwald.yml` (Dienst `backup`)                                  | K2-Daten der Endkunden im Klartext, `pg_dump` unverschlüsselt im Volume `backups`. Feldverschlüsselung würde Suche, Sortierung, Rechnungen und Exporte brechen.                                                                                                                                                                                                   | Akzeptiert und begründet (RLS, Rollen, deutsches RZ). Sobald es Kopien außerhalb von mittwald gibt: nur mit `age`/`restic` verschlüsselt, Schlüssel getrennt.                                     | M       |
| F-08 | Niedrig | 4     | `apps/admin/src/lib/sendcloud.ts:290`, `apps/admin/src/app/api/sendcloud/webhook/[tenantId]/route.ts`                                | Sendcloud-Webhook: HMAC über den Raw Body, timing-safe ✓, aber ohne Replay-Schutz (Sendcloud signiert keinen Zeitstempel).                                                                                                                                                                                                                                        | Akzeptiert: Statusmeldungen sind idempotent, ältere überschreiben keine neueren (ENTSCHEIDUNGEN 96).                                                                                              | –       |
| F-09 | Niedrig | 2     | `apps/admin/src/app/betrieb/actions.ts:65`; `apps/admin/src/lib/jobs/worker.ts:137`                                                  | Das ganze nodemailer-Fehlerobjekt (mit Empfängeradresse) landete im Log. Der Job-Worker loggt Fehlermeldungen von Jobs – SMTP-Absagen können eine Adresse enthalten.                                                                                                                                                                                              | Sperr-Mail: nur Fehlerart + SMTP-Code. Worker: Prüfen, ob Meldungen gekürzt werden sollen (sie stehen auch in `jobs.error` für die Oberfläche).                                                   | S       |
| F-10 | Niedrig | 5     | `.gitignore`                                                                                                                         | Nur `.env`, `.env.local`, `deploy/.env` ignoriert; `.env.production` o. Ä. wäre committbar gewesen (Repo ist öffentlich).                                                                                                                                                                                                                                         | `.env.*` ignorieren, `.env.example` ausgenommen.                                                                                                                                                  | S       |
| F-11 | Niedrig | 8     | `pnpm audit --prod`: esbuild ≤ 0.24.2 über `better-auth > drizzle-kit > @esbuild-kit/*`                                              | GHSA-67mh-4wv8-2f99 (moderat): betrifft nur den esbuild-Entwicklungsserver, der im Produktionsimage nicht läuft.                                                                                                                                                                                                                                                  | Offen: kommt mit einem Update von better-auth/drizzle-kit (Dependabot). Ein Override auf esbuild ≥ 0.25 könnte den alten Loader brechen.                                                          | S       |
| F-12 | Prüfen  | 1     | mittwald-Ingress; `deploy/compose.mittwald.yml` (`db:5432`)                                                                          | HTTP→HTTPS-Umleitung macht mittwald (aus dem Repo nicht prüfbar). Die DB-Verbindung läuft ohne TLS im internen Stack-Netz.                                                                                                                                                                                                                                        | `curl -I http://app.wawisys.com` → 301/308 auf https prüfen. DB ohne TLS im Projektnetz akzeptiert; Port 5432 von außen geschlossen halten.                                                       | S       |
| F-13 | Prüfen  | 3/4   | Anmeldung Verwaltung                                                                                                                 | Keine Zwei-Faktor-Anmeldung. Inhaber und Admins verwalten Zahlungs- und Versandzugänge und API-Schlüssel.                                                                                                                                                                                                                                                         | Als Funktion in den Sprintplan (TOTP wie in emuchat, mind. für Inhaber); bis dahin Passwort ≥ 10 Zeichen + Magic Link + Limits.                                                                   | L       |
| F-14 | Prüfen  | 5/8   | mStudio, GitHub                                                                                                                      | Aus dem Repo nicht prüfbar: 2FA für mStudio- und GitHub-Zugänge, SSH nur per Key, Sicherung von `AUTH_SECRET`/`PAYMENT_SECRET` im Passwortmanager, eigener DB-User je Projekt.                                                                                                                                                                                    | Im mStudio prüfen; Notfall-Abschnitt in `docs/DEPLOYMENT.md` (wo liegen die Geheimnisse, wer hat Zugriff).                                                                                        | S       |
| F-15 | Niedrig | 8     | `apps/*/next.config.ts`, `apps/storefront/src/lib/csp.ts`                                                                            | CSP mit `script-src 'unsafe-inline'` (Next.js schreibt RSC-Daten inline). Die Policy begrenzt vor allem, wohin Daten abfließen können.                                                                                                                                                                                                                            | Akzeptiert und im Code begründet; später Nonce-basierte CSP über `proxy.ts` prüfen.                                                                                                               | M       |

### Bestätigte Positiva (keine Aktion)

- Zufall nur aus `randomBytes`/`randomUUID`; `Math.random` nur als Fallback für UI-IDs (`menu-editor.tsx`,
  `consent/runtime.ts`) und im Lasttest.
- API-Schlüssel 256 Bit mit Präfix `wws_`, nur SHA-256 + Präfix gespeichert, Klartext einmal angezeigt.
- Einladungen, Portal-Anmeldelinks (30 Min., einmalig) und Portal-Sitzungen 256 Bit, nur SHA-256.
- OAuth (Claude): PKCE, Tokens nur als SHA-256, gültig nur für `/mcp`; Client-Secrets verschlüsselt.
- Magic Link 15 Min., `storeToken: "hashed"`, `disableSignUp`; E-Mail-Bestätigung erst vor Tenant-Anlage.
- Ausgehende Webhooks: `HMAC-SHA256(secret, "<ts>.<body>")`, `whsec_` mit 192 Bit; Download-Links HMAC mit
  eigenem abgeleiteten Schlüssel und Ablauf; alle Vergleiche `timingSafeEqual` mit Längenprüfung.
- Mollie Connect: `state` 192 Bit im httpOnly-Cookie, an die Firma gebunden, timing-safe geprüft.
- Eingehende Webhooks: PayPal und Mollie nur als Auslöser für einen Abgleich beim Anbieter, Sendcloud mit HMAC.
- SMTP: Port 465 implizit TLS, sonst `requireTLS` außer lokal; nirgends `rejectUnauthorized: false`.
- Rate-Limits: Anmeldung, Magic Link, Registrierung je Adresse und IP (`auth-limit.ts`), Kundenportal-Link
  je Adresse und IP, Kasse, API, MCP.
- Cookies: Better Auth mit `__Secure-`-Präfix über HTTPS, eigene Cookies `httpOnly`, `SameSite=Lax`,
  `Secure` in Produktion. `/update-user` gesperrt; Sitzungen beim Sperren gelöscht.
- Uploads am Inhalt geprüft (sharp), `/media` liefert nur Bildformate mit `default-src 'none'` und `nosniff`.
- gitleaks über die ganze Historie (159 Commits, alle Branches): keine Funde; CI-Job `sicherheit` scannt jeden Push.

---

## Priorisierte Fix-Reihenfolge

1. **F-04** HSTS ⚡ Quick Win
2. **F-10** `.gitignore` ⚡ Quick Win
3. **F-09** Adresse aus dem Log ⚡ Quick Win
4. **F-05** Feed-Token verlängern ⚡ Quick Win
5. **F-01** secret-box im Standardformat mit AAD/HKDF/`keyId`, Migrationsskript (nach Deploy ausführen)
6. **F-02** Argon2id mit Rehash beim Login
7. **F-03** eigenes `ENCRYPTION_KEYS` für secret-box und OAuth-Client-Secrets, beim Ausrollen erzeugt
8. **F-12/F-14** Prüfungen außerhalb des Codes; **F-13** 2FA in den Sprintplan
9. **F-07, F-11, F-15** beobachten bzw. bei Gelegenheit

---

## TOM-Textbaustein „Technische Maßnahmen Verschlüsselung“ (Art. 32 DSGVO)

> Stand nach Umsetzung (06.11.2026, nach dem Ausrollen des Branches). Technische Beschreibung, keine Rechtsberatung.

**Transport.** Alle Verbindungen zur Verwaltung, zu den Shops und zur Website laufen ausschließlich über
HTTPS mit TLS; HTTP Strict Transport Security (1 Jahr) ist aktiv. Sitzungs-Cookies sind nur über HTTPS
übertragbar, für Skripte nicht lesbar und gegen seitenübergreifende Anfragen geschützt. E-Mails versendet
wawisys nur über TLS-verschlüsselte SMTP-Verbindungen. Verbindungen zu Zahlungs-, Versand- und anderen
Diensten erfolgen über HTTPS mit Zertifikatsprüfung; ausgehende Webhooks werden signiert.

**Speicherung.** Die Daten liegen in Rechenzentren in Deutschland (mittwald). Zugangsdaten der Händler zu
Zahlungs-, Versand- und Importdiensten sowie Signaturschlüssel werden auf Anwendungsebene mit AES-256-GCM
verschlüsselt, mit abgeleitetem Schlüssel je Zweck und Bindung an Feld und Firma. Zugangs-Tokens
(API-Schlüssel, Einladungen, Anmeldelinks, Kundenportal-Sitzungen, OAuth-Tokens) werden nur als
kryptografischer Hash gespeichert. Kunden- und Bestelldaten werden für Suche, Rechnungen und Exporte
unverschlüsselt in der Datenbank gespeichert und durch Mandantentrennung auf Datenbankebene
(Row-Level-Security), Rollen- und Rechteprüfung sowie die Sicherheitsmaßnahmen des Rechenzentrums
geschützt. Datensicherungen liegen im deutschen Rechenzentrum des Hosters mit Zugriffsschutz.

**Passwörter.** Passwörter werden ausschließlich mit der speicherharten Hashfunktion Argon2id und
individuellem Salt gespeichert, nie im Klartext oder umkehrbar; ältere Hashes werden bei der nächsten
Anmeldung umgestellt. Anmeldeversuche und Anmeldelinks sind je Adresse und je IP begrenzt.

**Schlüsselverwaltung.** Schlüssel und Zugangsdaten liegen nicht im Quellcode, sondern nur als geschützte
Umgebungsvariablen der Produktionsumgebung. Sie werden mit einem kryptografisch sicheren Zufallsgenerator
erzeugt, sind je Umgebung und Projekt getrennt und können ohne Datenverlust gewechselt werden (verschlüsselte
Werte tragen eine Schlüsselkennung). Eine Sicherung der Schlüssel liegt getrennt von den Datensicherungen in
einem Passwortmanager mit beschränktem Zugriff.

---

## Umsetzung (06.11.2026, Branch `security/krypto-audit`)

| ID   | Status        | Commit / Begründung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-01 | ✅ gefixt     | `3581c33` – `secret-box.ts` im Format `v1:<keyId>:…`, HKDF, AAD `tabelle.spalte:tenantId`, Altformat lesbar; `upgrade-secrets.js` (`--dry-run`, idempotent) **nicht ausgeführt**; Tests: Roundtrip, Manipulation, falscher Kontext, Nonces, Rotation, Altformat                                                                                                                                                                                                                                    |
| F-02 | ✅ gefixt     | `d6a06fb` – Argon2id (m=64 MiB, t=3, p=1) über `node:crypto`, scrypt-Altbestand wird geprüft und nach dem nächsten Login ersetzt (Hook `/sign-in/email`)                                                                                                                                                                                                                                                                                                                                           |
| F-03 | ✅ gefixt     | `e690549` – `ENCRYPTION_KEYS` (`k1:<base64 32 Byte>[,k0:…]`, erster aktiv) für alle Felder und `oauth_client.client_secret` (Better Auth `storeClientSecret`, Kontext = Spalte, weil Better Auth die Client-ID nicht durchreicht); Altwerte lesbar; `upgrade-secrets.js` stellt um, ein Hash bliebe stehen (gezählt) – hier gibt es keine, weil `disableJwtPlugin` Hashes verbietet. `6e1dcbe` – `deploy/ensure-secrets.mjs` erzeugt den Schlüssel einmal, Stack-Variable für Admin und Storefront |
| F-04 | ✅ gefixt     | `232ea97` – HSTS 1 Jahr; `includeSubDomains` nur Admin. Für `wawisys.com` entscheidet Len, ob alle Subdomains HTTPS-fest sind                                                                                                                                                                                                                                                                                                                                                                      |
| F-05 | ✅ gefixt     | `6987ee1` – Feed-Token 32 Zeichen; Status-Token akzeptiert                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| F-06 | ⚪ akzeptiert | Cookie zusätzlich signiert                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| F-07 | ⚪ akzeptiert | Suche/Rechnungen brauchen Klartext; Offsite-Kopien nur verschlüsselt                                                                                                                                                                                                                                                                                                                                                                                                                               |
| F-08 | ⚪ akzeptiert | Statusmeldungen idempotent                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| F-09 | ✅ gefixt     | `12b6c24` – Sperr-Mail loggt nur Fehlerart und SMTP-Code; Worker-Log: Prüfen                                                                                                                                                                                                                                                                                                                                                                                                                       |
| F-10 | ✅ gefixt     | `b1b0f98` – `.env.*` ignoriert                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| F-11 | ⏳ offen      | Nur Dev-Server; Update über Dependabot                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| F-12 | ⏳ Len        | Redirect mit `curl -I` prüfen                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F-13 | ⏳ Len        | 2FA in den Sprintplan                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| F-14 | ⏳ Len        | mStudio/GitHub-2FA, Geheimnisse im Passwortmanager                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| F-15 | ⚪ akzeptiert | Im Code begründet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**Prüfungen lokal (Windows, Postgres 18 aus `docker compose`):** `pnpm lint` ✓ (nur bekannte Warnungen),
`pnpm typecheck` ✓, `pnpm test` ✓ bis auf `apps/admin/src/server-actions.test.ts` (2 Fehler, nur unter Windows:
der Test vergleicht Pfade mit `/`, Windows liefert `\` – unabhängig von diesem Branch, in CI unter Linux grün),
`test:db` ✓ (`@wawisys/db` 468 Tests, `@wawisys/import` 79 Tests; `apps.db.test.ts` einmal zeitbedingt rot, einzeln grün), Prettier auf den geänderten Dateien ✓.

**Vor und nach dem Ausrollen (Len):**

1. Vor `mw stack deploy`: `pnpm deploy:secrets` (ergänzt `ENCRYPTION_KEYS` in `deploy/.env`, gibt ihn nicht
   aus), den Wert aus `deploy/.env` in den Passwortmanager kopieren. Ohne ihn starten Admin und Storefront
   in Produktion nicht. Admin **und** Storefront mit `--pull` neu erstellen.
2. Backup ziehen, dann im Admin-Container `node /migrate/dist/upgrade-secrets.js --dry-run`, danach ohne
   `--dry-run`. Erwartet: „0 unlesbar“. Ist noch `AUTH_SECRET_PREVIOUS`/`PAYMENT_SECRET_PREVIOUS` gesetzt,
   stellt schon der Admin-Start die Felder um (nicht die OAuth-Client-Secrets).
3. Danach hängen keine gespeicherten Werte mehr an `AUTH_SECRET`/`PAYMENT_SECRET`.
