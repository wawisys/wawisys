# Sicherheit & Krypto-Policy – wawisys

## Sicherheitslücke melden

Bitte nicht als öffentliches GitHub-Issue (das Repo ist öffentlich). Mail an **hello@wawisys.com**
(bzw. an den Betreiber laut Impressum) mit Beschreibung, betroffener Adresse und Schritten zum
Nachstellen. Antwort innerhalb von 3 Werktagen.

## Algorithmen (verbindlich)

| Zweck                        | Baustein                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Symmetrische Verschlüsselung | AES-256-GCM (`node:crypto`), 96-Bit-Nonce aus `randomBytes` je Vorgang, AAD = `tabelle.spalte:<tenantId>` bzw. `oauth_client.client_secret`                    |
| Ciphertext-Format            | `v1:<keyId>:<base64url(nonce ‖ ciphertext ‖ tag)>`, `keyId` aus `ENCRYPTION_KEYS`; Altformate (`v1.<iv>.<tag>.<daten>`, Better Auth) nur lesen, bis umgestellt |
| Schlüsselableitung           | Datenschlüssel `hkdfSync("sha256", master, "wawisys:secret-box", "fields:v1")` je Master-Schlüssel aus `ENCRYPTION_KEYS`                                       |
| Passwörter                   | Argon2id m = 64 MiB, t = 3, p = 1 (`crypto.argon2`, PHC-Format); Altbestand scrypt (Better Auth), Rehash beim Login                                            |
| Tokens                       | ≥ 160 Bit aus `randomBytes`; API-Schlüssel, Einladungen, Portal-Links/-Sitzungen, OAuth-Tokens nur als SHA-256 gespeichert                                     |
| Signaturen                   | HMAC-SHA256 (Webhooks raus mit Zeitstempel, Download-Links mit Ablauf), Vergleich nur mit `timingSafeEqual`                                                    |
| Transport                    | TLS (mittwald); HSTS 1 Jahr (Admin inkl. Subdomains); SMTP nur SMTPS bzw. `requireTLS`; keine `rejectUnauthorized: false`                                      |

Verboten: MD5/SHA-1 für Sicherheit, ECB/CBC ohne MAC, `createCipher`, feste IVs/Nonces,
`Math.random` für Geheimnisse, `crypto-js`, `===` auf Signaturen oder Tokens, deaktivierte
Zertifikatsprüfung, eigene Krypto-Konstruktionen.

Code: `packages/db/src/secret-box.ts` (Verschlüsseln), `packages/db/src/passwords.ts` (Passwörter),
`packages/db/src/rekey.ts` (Umschlüsseln), `packages/db/src/upgrade-secrets.ts` (Skript),
`apps/admin/src/lib/secret-box.ts` bzw. `apps/storefront/src/lib/secret-keys.ts` (Schlüssel aus der Umgebung).
Neue verschlüsselte Spalte: in `SEALED_FIELDS` eintragen, dann deckt sie auch das Umschlüsseln ab.

## Schlüssel & Secrets

- Produktion: nur Umgebungsvariablen im mittwald-Stack (`deploy/compose.mittwald.yml`, Werte in
  `deploy/.env`, nicht eingecheckt). Nie im Repo, auch nicht in der Historie (CI-Job `sicherheit`
  mit gitleaks). `.env*` ist gitignored, `.env.example` enthält nur leere Platzhalter.
- `ENCRYPTION_KEYS` (`k1:<base64 32 Byte>[,k0:…]`, erster aktiv): Feldverschlüsselung aller
  gespeicherten Zugänge (Zahlung, Versand, Import, Webhooks, ChatGPT Ads) und der
  OAuth-Client-Secrets; Admin **und** Storefront. In Produktion Pflicht, erzeugt einmal von
  `deploy/ensure-secrets.mjs` (`pnpm deploy:secrets`), nie ausgegeben. Lokal aus `AUTH_SECRET` abgeleitet.
- `AUTH_SECRET`: Better Auth (Sitzungen, Tokens) – nur Admin. `PAYMENT_SECRET`: Download-Signaturen
  und Einwilligungs-Hashes (Admin und Storefront). Beide verschlüsseln nichts Gespeichertes mehr,
  sobald `upgrade-secrets.js` gelaufen ist.
- Getrennt je Umgebung (lokal/Produktion) und je Projekt; nie zwischen Projekten teilen.
- Sicherung der Geheimnisse: Passwortmanager, getrennt von den Datenbank-Backups; Zugriff nur Betreiber.

## Rotation

1. `ENCRYPTION_KEYS`: neuen Schlüssel vorne eintragen, den alten dahinter (`k2:<neu>,k1:<alt>`), in
   Admin und Storefront ausrollen. Neue Werte nehmen sofort `k2`, alte bleiben lesbar.
2. Backup ziehen, im Admin-Container `node /migrate/dist/upgrade-secrets.js --dry-run`, dann ohne
   `--dry-run` (idempotent, Compare-and-Swap). Steht „0 umgestellt, 0 unlesbar“, den alten Schlüssel
   entfernen.
3. `AUTH_SECRET`/`PAYMENT_SECRET` wechseln: solange Altwerte liegen, das alte als `…_PREVIOUS` in
   den Admin (`docs/DEPLOYMENT.md`); danach meldet ein neues `AUTH_SECRET` nur alle ab.

Bei Verdacht auf ein Leck: sofort rotieren, Zugänge bei Dritten (Mollie, PayPal, DHL, SMTP …) neu
erzeugen, Vorfall dokumentieren und Meldepflicht nach Art. 33 DSGVO prüfen.
