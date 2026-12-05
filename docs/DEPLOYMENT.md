# Deployment auf mittwald (wawisys Cloud)

So betreiben wir die gehostete Version unter wawisys.com. Wer wawisys auf einem eigenen Server
betreiben will: [SELBST-HOSTEN.md](SELBST-HOSTEN.md).

GitHub Actions (Repo `wawisys/wawisys`) baut bei jedem Push auf `main` die Images, mittwald
betreibt sie als Container-Stack in einem Projekt mit freigeschaltetem Container-Hosting. Projekt-
und Container-Kennungen stehen in `deploy/.env` (nicht eingecheckt); unten steht dafür `<projekt>`,
`<admin>` und `<storefront>`. Die Pakete unter `ghcr.io/wawisys` müssen öffentlich sein
(Organisation → Packages → Package settings → Change visibility), sonst können mittwald und alle,
die selbst hosten, sie nicht ohne Anmeldung laden.

| Image                                | Port          | Domains                                                   |
| ------------------------------------ | ------------- | --------------------------------------------------------- |
| `ghcr.io/wawisys/wawisys-admin`      | 3000          | `app.wawisys.com`                                         |
| `ghcr.io/wawisys/wawisys-storefront` | 3000          | `<slug>.wawisys.com`, `demo.wawisys.com`, Händler-Domains |
| `ghcr.io/wawisys/wawisys-db`         | 5432 (intern) | –                                                         |

Tags: `latest` (Stand von `main`) und `sha-<kurz>` (fester Stand für Rollbacks, `IMAGE_TAG`).
`wawisys-db` ist `postgres:18-alpine` plus [init-roles.sh](../docker/postgres/init-roles.sh)
(Rollen `wawisys_owner` und `wawisys_app`, siehe [DATENBANK.md](DATENBANK.md)).
Der Admin-Container wendet beim Start die Migrationen an (als Besitzer-Rolle) und wartet dafür bis
zu 90 s auf die Datenbank – im Stack gibt es keine Startreihenfolge. Er führt außerdem die
Hintergrund-Jobs aus (Importe, Webhook-Zustellung; Worker in `apps/admin/src/lib/jobs/worker.ts`). Wird er während eines
Imports neu erzeugt, nimmt der Worker den Import nach 15 Minuten erneut auf.

Lokal geprüft am 25.10.: Stack aus `deploy/compose.mittwald.yml` mit frischem Volume – Rollen
angelegt, Migrationen angewendet, `/health` beider Apps `ok`, unbekannte Shops 404.

---

## Einmalig im mStudio (Len)

Diese Schritte gehen nicht per CLI oder brauchen deine Zustimmung:

1. **Stack anlegen.** Projekt WAWIWU → Container → Stacks → „Anlegen“, leer, ohne Vorlage.
   (Ein Projekt ohne Stack beantwortet `mw stack deploy` mit `403 access denied`.)
2. ~~Images freigeben~~ – nicht nötig: Die Pakete übernehmen die Sichtbarkeit des öffentlichen
   Repos und sind seit dem ersten CI-Lauf (25.10.) öffentlich. mittwald braucht keine Zugangsdaten.
3. **Postfach `no-reply@wawisys.com`** anlegen (Projekt → E-Mail). Das Passwort kommt in
   `deploy/.env` als `SMTP_PASSWORD`.
4. **Shop-Subdomains.** Shops liegen unter `<slug>.wawisys.com`. Eine Wildcard `*.wawisys.com` lehnt
   das mStudio ab („keine gültige Subdomain“, 25.10.). Stattdessen legt die Admin-App für jeden Shop
   einen Ingress über die mittwald-API an (`apps/admin/src/lib/shop-domains.ts`, beim Start, nach
   jeder Shop-Anlage und alle 10 Minuten). Dafür ein API-Token anlegen (mStudio → Profil →
   API-Token, mit Ablaufdatum, **mit Schreibrecht** – ein Token nur zum Lesen bekommt beim Anlegen 403)
   und als `MITTWALD_API_TOKEN` in `deploy/.env` eintragen. Ohne Token
   werden keine Subdomains angelegt. Reservierte Namen stehen in `packages/db/src/slug.ts`.
5. **Postfächer:** `no-reply@wawisys.com` versendet die Mails der App (SMTP in `deploy/.env`),
   `hello@wawisys.com` ist die Adresse für Marketing- und Support-Anfragen.
6. **Marketing-Seite `wawisys.com` (Container `web`).** Nach dem ersten `mw stack deploy` mit dem
   `web`-Dienst: Projekt WAWIWU → Domains → `wawisys.com` und `www.wawisys.com` auf den
   web-Container, Port 3000 (heute zeigen beide noch auf die alte Seite). Die App leitet
   `www` selbst per 308 auf `wawisys.com` um. Impressum und Datenschutz sind ausgefüllt
   (Betreiber wie in den anderen Projekten, `apps/web/src/lib/site.ts`). Zugriffsprotokolle hält
   mittwald 60 Tage mit gekürzter IP (Auskunft 26.10., steht in der Datenschutzerklärung).
   **Stand 26.10.:** `wawisys.com` und `www` zeigen auf `web` (`c-k4b3cg`).

**Stand 25.10.:** Stack „wawi“ (`8a56b979-39cb-4793-abf7-1b18a221cdd0`), Container admin `<admin>`,
db `c-ij8gft`, storefront `<storefront>`. `app.wawisys.com` → admin, Let's-Encrypt-Zertifikat aktiv.

## Ausrollen (CLI)

1. `deploy/.env` aus [deploy/.env.example](../deploy/.env.example) anlegen (nicht einchecken).
   Passwörter mit `openssl rand -hex 24`, `AUTH_SECRET` und `PAYMENT_SECRET` mit `openssl rand -hex 32` – hex, weil die
   Passwörter in Datenbank-URLs stehen. Die drei DB-Passwörter gelten nur beim allerersten Start.
   `PAYMENT_SECRET` verschlüsselt die Mollie-Schlüssel der Händler und bekommen Admin und
   Storefront (dazu Download-Signaturen).
   `ENCRYPTION_KEYS` (Feldverschlüsselung, Admin und Storefront) leer lassen – das nächste Kommando
   erzeugt sie einmal mit `randomBytes` und gibt sie nicht aus; danach aus `deploy/.env` in den
   Passwortmanager kopieren. Ohne sie starten Admin und Storefront in Produktion nicht.
2. Stack-ID holen und ausrollen:
   ```bash
   pnpm deploy:secrets        # = node deploy/ensure-secrets.mjs, vor jedem stack deploy
   mw stack list -p <projekt>
   mw stack deploy -s <stack-id> -c deploy/compose.mittwald.yml --env-file deploy/.env
   mw stack ps -s <stack-id>
   ```
3. Domains (vollständige Container-IDs aus `mw container list -p <projekt> -o json`):
   ```bash
   mw domain virtualhost create -p <projekt> --hostname app.wawisys.com \
     --path-to-container /:<admin-id>:3000/tcp
   mw domain virtualhost create -p <projekt> --hostname demo.wawisys.com \
     --path-to-container /:<storefront-id>:3000/tcp
   ```
   Neue Images und geänderte Werte in `deploy/.env` übernimmt ein Container erst nach
   `mw container recreate <id> -p <projekt> --pull` – `stack deploy` allein startet ihn nicht neu,
   und ohne `--pull` bleibt das alte Image.
   `wawisys.com` und `www.wawisys.com` bleiben vorerst, wie sie sind (Marketing-Seite folgt).
4. Prüfen:
   ```bash
   curl -s https://app.wawisys.com/health    # {"status":"ok","service":"admin"}
   ```

Neuer Stand: Push auf `main` → CI baut `latest` → `pnpm deploy:secrets` und `mw stack deploy` wie oben, dann
`mw container recreate <id> -p <projekt> --pull` für admin (`<admin>`), storefront (`<storefront>`)
und web (ID nach dem ersten Deploy aus `mw container list -p <projekt>`).
Rollback: `IMAGE_TAG=sha-<kurz>` in `deploy/.env`, erneut ausrollen.

## PayPal (Abrechnung der Tarife)

Einmal je Umgebung (ENTSCHEIDUNGEN.md, Punkte 33/34). Live erst nach Lens Freigabe:

```bash
cd apps/admin
node scripts/paypal-einrichten.ts --env ../../deploy/.env --live --webhook https://app.wawisys.com/api/paypal/webhook
```

Die ausgegebenen `PAYPAL_PLAN_MONTHLY`, `PAYPAL_PLAN_YEARLY` und `PAYPAL_WEBHOOK_ID` in
`deploy/.env` eintragen, dann `mw stack deploy` und Admin mit `--pull` neu erstellen. Ohne Pläne
bleibt Einstellungen → Tarif geschlossen. Die Sandbox (lokal) steht in `.env.local`.

## Befehle im Container

SSH-Schlüssel `~/.ssh/mittwald_2026-11_ed25519` (im mittwald-Konto als `len-mittwald-2026-11-07`,
seit 07.11.2026; der alte `wawisys_mittwald_ed25519` wurde am 05.11. von mittwald gelöscht):

```bash
export MITTWALD_SSH_IDENTITY_FILE=~/.ssh/mittwald_2026-11_ed25519
mw container exec <admin> -p <projekt> "<befehl>" < /dev/null
```

Demo-Shop für ein bestätigtes Konto anlegen (`demo` ist reserviert, nur so zu vergeben):

```bash
mw container exec <admin> -p <projekt> 'node /migrate/dist/create-shop.js <email> demo "nordfaden"' < /dev/null
```

## Geheimnisse wechseln (nach einem Vorfall)

Anlass 05.11.2026: Sicherheitsleck über MCP bei mittwald; mittwald hat alle SSH-Schlüssel und
API-Tokens gelöscht. Wer einen API-Token hat, kann die Umgebung der Container im Klartext lesen –
nach so einem Vorfall gelten alle dortigen Geheimnisse als bekannt.

`mw container update -e` ersetzt die **ganze** Umgebung: immer alle Variablen mitschicken
(vorher lesen, eine ändern, alle zurückschreiben, danach vergleichen).

**Stand 07.11.2026:** Schritte 1–4 für wawisys erledigt (neuer Token und Schlüssel, nichts Fremdes,
DB-Rollen, `ENCRYPTION_KEYS`, `AUTH_SECRET`, `PAYMENT_SECRET`); Schritt 5 steht aus.
`deploy/.env` wird von Compose roh gelesen – Werte mit Leerzeichen nicht per `source` laden.

1. Neuer API-Token im mStudio (Len) → `mw login token`; als `MITTWALD_API_TOKEN` in den Admin.
   Neuer SSH-Schlüssel (`ssh-keygen -t ed25519 -f ~/.ssh/wawisys_mittwald_ed25519`), öffentlichen
   Teil im mStudio hinterlegen.
2. Container, Images, Ingresses, Cronjobs und SSH-Nutzer auf Fremdes prüfen; in der Datenbank
   Rollen (`\du`), `operator_log` und `api_keys` der letzten Tage ansehen.
3. **Datenbank:** neue Passwörter für `wawisys_owner` und `wawisys_app` per
   `ALTER ROLE … PASSWORD '…'` im Container `db`, dann `DATABASE_URL`/`MIGRATION_DATABASE_URL`
   in Admin und Shop (und im Backup-Container) anpassen.
4. **`ENCRYPTION_KEYS`** (Feldverschlüsselung, Format `v1:<keyId>:<payload>`, SECURITY.md): neuen
   Schlüssel vorne eintragen, alten dahinter (`k2:<neu>,k1:<alt>`, neuer Wert mit
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`), in Admin **und** Shop
   ausrollen, Backup ziehen, im Admin-Container `node /migrate/dist/upgrade-secrets.js --dry-run`,
   dann ohne `--dry-run`. Steht „0 umgestellt, 0 unlesbar“, den alten Schlüssel entfernen.
   **`PAYMENT_SECRET` und `AUTH_SECRET`:** neue Werte (`openssl rand -base64 48`). Solange noch
   Werte im Altformat liegen (vor `upgrade-secrets.js`), das alte jeweils als
   `PAYMENT_SECRET_PREVIOUS` bzw. `AUTH_SECRET_PREVIOUS` in den Admin setzen – beim Start stellt der
   Admin dann alles auf `ENCRYPTION_KEYS` um (`packages/db/src/rekey.ts`, Log „Geheimnisse: n neu
   verschlüsselt, m schon aktuell, k unlesbar“); danach `_PREVIOUS` entfernen. Nach
   `upgrade-secrets.js` hängt keine gespeicherte Verschlüsselung mehr an diesen beiden.
   Folgen: neues `AUTH_SECRET` meldet alle ab; Download-Links in alten Mails (Signatur mit
   `PAYMENT_SECRET`) gelten nicht mehr – im Kundenkonto bzw. auf der Bestellseite neu erzeugt.
5. **Zugänge bei Dritten** neu erzeugen und eintragen: SMTP-Passwort, PayPal (Client-Secret,
   Webhook), Mollie Connect (Client-Secret), Billbee, DHL (falls schon gesetzt).

## Händler-Domains

Eigene Domains der Händler zeigen per A-Record auf die Ingress-IP von mittwald (`SHOP_INGRESS_IP`,
Standard `45.144.186.31`, für alle Ingresses des Projekts gleich). Ändert mittwald die IP, muss sie
in der Admin-Umgebung angepasst werden, und die Händler müssen ihren A-Record nachziehen. Ingresses
legt der Admin selbst an und löscht sie wieder (Einstellungen → Domains); dafür braucht `MITTWALD_API_TOKEN`
Schreibrechte.

## Überwachung

- **Cronjob „wawisys – Erreichbarkeit Admin und Demo-Shop“**, alle 5 Minuten. Er läuft auf einem
  anderen Server im selben mittwald-Konto, weil es im wawisys-Projekt keine App für Cronjobs gibt;
  außerdem meldet so nicht wawisys seinen eigenen Ausfall (Entscheidung Len, 25.10.).
- Geprüft werden `https://app.wawisys.com/health` (Admin und Datenbank),
  `https://demo.wawisys.com/health` (Storefront und Datenbank) und `https://demo.wawisys.com/`
  (Shop-Seite rendert).
- **Skripte:** `deploy/erreichbarkeit.sh` liegt auf dem Server als
  `~/html/wawisys-erreichbarkeit.sh`. `deploy/erreichbarkeit-cron.sh` liegt dort als
  `~/html/wawisys-erreichbarkeit-cron.sh` und enthält die Adressen, weil mittwald-Cronjobs keine
  Argumente kennen. Nach Änderungen beide per `ssh … 'cat > ~/html/…' < deploy/…` neu hochladen.
- **Meldung:** Ein Fehler zählt erst, wenn er nach 30 s noch besteht. Dann mailt mittwald die
  Ausgabe an die im mStudio hinterlegte Adresse, danach höchstens stündlich. Verlauf in
  `~/wawisys-erreichbarkeit.log` auf dem Server.
- **Nicht erkannt:** Ein Ausfall des Überwachungs-Servers selbst (dann läuft keine Prüfung) und ein
  Ausfall von ganz mittwald. Dafür bräuchte es einen Dienst außerhalb, z. B. UptimeRobot.

## Backup

- **Projekt-Backup von mittwald:** jede Nacht um 00:15 Uhr, 30 Tage aufbewahrt (`mw backup schedule
list -p <projekt>`). Es enthält alle Volumes: `pgdata`, `storage` (Logos, Produktbilder, Rechnungen
  unter `invoices/`) und `backups`.
- **Datenbank-Dump:** Eine Dateikopie der laufenden Datenbank ist nicht sicher konsistent. Deshalb
  schreibt der Dienst `backup` (Image `wawisys-db`, Skript `docker/postgres/backup.sh`) täglich um
  22:30 UTC einen `pg_dump` nach `/backups` (Volume `backups`). Zusätzlich läuft ein Dump direkt
  beim Start. Aufbewahrt werden 14 Tage. Das Projekt-Backup danach sichert den Dump mit.
- **Prüfen:** `mw container logs <backup-container> -p <projekt>` zeigt je Lauf
  `[backup] … wawisys-<zeit>.dump (Größe)`.
- **Wiederherstellen** (getestet am 25.10. lokal: Dump → leere Datenbank, alle Bestellungen und
  Rechnungen wieder da):
  ```bash
  # im backup-Container; vorher Admin und Storefront stoppen
  pg_restore -h db -U postgres -d wawisys --clean --if-exists /backups/wawisys-<zeit>.dump
  ```
  Einzelne Dateien aus `storage` stellt das mStudio wieder her: Projekt → Backups.
