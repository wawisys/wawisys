# wawisys übernehmen, aktuell halten und weiterentwickeln

wawisys entwickelt sich unter [github.com/wawisys/wawisys](https://github.com/wawisys/wawisys)
weiter. Diese Seite beschreibt, wie ein Unternehmen wawisys auf den eigenen Server holt, neue
Versionen übernimmt und – wenn es will – eigene Änderungen macht. Den Betrieb selbst (Server,
DNS, `.env`, Backup) beschreibt [SELBST-HOSTEN.md](SELBST-HOSTEN.md).

**Lizenz (AGPL-3.0):** Ändern ist erlaubt. Wer eine geänderte Version anderen übers Netz anbietet
(z. B. Shop-Besuchern), muss ihnen den geänderten Quellcode zugänglich machen. Dafür zeigen
Verwaltung und Shops den Link „Quellcode“; `SOURCE_URL` in `.env` gehört dann auf den eigenen
Code (ein öffentliches Repo oder ein herunterladbares Archiv).

## Welcher Weg passt?

| Weg                                                                        | Eigene Änderungen | Konto nötig     | Images kommen von                       |
| -------------------------------------------------------------------------- | ----------------- | --------------- | --------------------------------------- |
| [A – Unverändert betreiben](#a--unverändert-betreiben)                     | nein              | keins           | `ghcr.io/wawisys` (fertig gebaut)       |
| [B – Eigenes Repo auf GitHub](#b--eigenes-repo-auf-github)                 | ja                | GitHub          | eigene GitHub-CI, automatisch           |
| [C – Anderes Git-Hosting](#c--anderes-git-hosting-gitlab-bitbucket-gitea-) | ja                | GitLab, Gitea … | eigene Pipeline oder von Hand           |
| [D – Ohne Git-Hosting](#d--ohne-git-hosting)                               | ja                | keins           | [von Hand gebaut](#images-selbst-bauen) |

Für A bis D gilt: **Ein GitHub-Konto braucht niemand, um wawisys zu holen.** Repo und Images sind
öffentlich – `git clone`, `git fetch` und `docker pull` funktionieren anonym.

## Von neuen Versionen erfahren

- Releases mit Notizen: <https://github.com/wawisys/wawisys/releases> – „Breaking Changes“
  stehen oben.
- Ohne Konto als Feed (z. B. im Mailprogramm oder Feedreader):
  <https://github.com/wawisys/wawisys/releases.atom>
- Mit GitHub-Konto: im Repo **Watch → Custom → Releases**.

Zu jedem Release gibt es Images mit der Versionsnummer (`IMAGE_TAG=v0.1.2`) und den Quellcode als
Archiv (Release-Seite → „Source code (tar.gz)“).

---

## A – Unverändert betreiben

Der einfachste Weg: Die fertigen Images aus `ghcr.io/wawisys` nutzen, wie in
[SELBST-HOSTEN.md](SELBST-HOSTEN.md) beschrieben. Kein eigener Code, kein Build.

Update auf eine neue Version:

```sh
cd wawisys && git pull                 # neue Vorlagen (compose.yml, Caddyfile)
cd deploy/selbst-hosten
nano .env                               # IMAGE_TAG=v<neue Version>
docker compose pull && docker compose up -d
```

## B – Eigenes Repo auf GitHub

Der Kunde (im Beispiel GitHub-Organisation `kunde-gmbh`) hat ein eigenes Repo, seine GitHub-CI
baut daraus automatisch Images, ein Server betreibt sie, entwickelt wird an einem anderen
Rechner.

```
github.com/wawisys/wawisys ──(einmal holen, später Updates)──▶ github.com/kunde-gmbh/wawisys
                                                                   │  CI baut Images
                                                                   ▼
   Entwickler-Rechner ◀──── git clone/push ────▶          ghcr.io/kunde-gmbh/wawisys-*
                                                                   │  docker compose pull
                                                                   ▼
                                                             Server des Kunden
```

### 1. Leeres Repo anlegen

Auf github.com mit dem Konto des Kunden: **+** → **New repository** → Owner `kunde-gmbh`, Name
`wawisys`, Public (empfohlen, siehe Lizenz) oder Private. **Kein** README, keine .gitignore, keine
Lizenz anhaken – das Repo muss leer sein.

Bewusst kein Fork: Ein Fork bleibt an `wawisys/wawisys` gekoppelt und ist immer öffentlich.
Organisationsnamen am besten klein schreiben – Image-Adressen bei ghcr.io sind klein.

### 2. wawisys holen und hochladen

```sh
git clone --origin upstream https://github.com/wawisys/wawisys.git
cd wawisys
git remote add origin https://github.com/kunde-gmbh/wawisys.git
git push -u origin main
```

`upstream` ist das offizielle wawisys (nur zum Holen), `origin` das Repo des Kunden. Die Tags
`wawisys/v…` nicht mit hochladen, sonst baut die CI sofort alle alten Versionen.

### 3. CI und Images prüfen

Der Push startet die CI im Kunden-Repo (`.github/workflows/ci.yml`; sie braucht keine eigenen
Secrets). Unter **Actions** ggf. Workflows einmal freigeben und warten, bis `check`, `sicherheit`
und viermal `docker` grün sind. Danach stehen in der Organisation unter **Packages**
`wawisys-admin`, `wawisys-storefront`, `wawisys-web` und `wawisys-db`.

Neue Pakete sind privat. Entweder je Paket **Package settings → Change visibility → Public**, oder
der Server meldet sich mit einem Token an (Schritt 5).

Die CI vergibt `latest` (neuester Stand von `main`) und `sha-<7 Zeichen des Commits>`. Für den
Server den festen `sha-`-Namen nehmen.

### 4. Server anlegen

Linux-Server mit Docker, Ports 80 und 443 offen, DNS-Einträge – siehe
[SELBST-HOSTEN.md](SELBST-HOSTEN.md), Voraussetzungen und Abschnitt 1. Bei Google Cloud z. B.
eine VM `e2-medium` mit Debian 12, fester externer IP und den Firewall-Häkchen für HTTP und HTTPS;
Docker per `curl -fsSL https://get.docker.com | sudo sh`.

### 5. Kunden-Repo auf dem Server einrichten

```sh
git clone https://github.com/kunde-gmbh/wawisys.git
cd wawisys/deploy/selbst-hosten
cp .env.example .env && chmod 600 .env
```

Bei einem privaten Repo fragt git nach einem Passwort: einen Fine-grained Token nehmen (nur dieses
Repo, „Contents: Read-only“).

`.env` wie in [SELBST-HOSTEN.md](SELBST-HOSTEN.md) ausfüllen, dazu:

| Zeile              | Wert                                    | Wofür                                   |
| ------------------ | --------------------------------------- | --------------------------------------- |
| `WAWISYS_REGISTRY` | `ghcr.io/kunde-gmbh`                    | Images des Kunden statt der offiziellen |
| `IMAGE_TAG`        | `sha-abc1234`                           | fester, bekannter Stand                 |
| `SOURCE_URL`       | `https://github.com/kunde-gmbh/wawisys` | Link „Quellcode“ (AGPL)                 |

Private Pakete: einmal `docker login ghcr.io -u <github-benutzer>` mit einem Token, der nur
`read:packages` darf.

### 6. Starten und prüfen

`docker compose up -d`, dann wie in [SELBST-HOSTEN.md](SELBST-HOSTEN.md), Abschnitt 3. Der Link
„Quellcode“ unter Mehr führt jetzt auf das Kunden-Repo.

### 7. Entwickler-Rechner einrichten

Node 24, pnpm 10 (`corepack enable`), Docker Desktop und git installieren, dann:

```sh
git clone https://github.com/kunde-gmbh/wawisys.git
cd wawisys
git remote add upstream https://github.com/wawisys/wawisys.git
pnpm install
docker compose up -d     # lokale Datenbank und Mailpit
pnpm db:migrate
pnpm db:seed             # Demo-Zugang: demo@wawisys.test / demo-passwort-123
pnpm dev                 # Verwaltung http://localhost:3100, Shop http://localhost:3101
```

Mails landen lokal in Mailpit (`http://localhost:8027`). Die lokale Datenbank hat mit dem Server
nichts zu tun.

### 8. Weiterentwickeln

```sh
git switch -c meine-aenderung
# … ändern, im Browser prüfen …
pnpm lint && pnpm typecheck && pnpm test && pnpm test:db
git commit -am "Was geändert wurde"
git push -u origin meine-aenderung
```

Auf GitHub einen Pull Request öffnen, CI abwarten, **Squash and merge**. Nach dem Merge baut die
CI neue Images. Regeln für den Code: [CLAUDE.md](../CLAUDE.md) und
[ENTWICKLERREGELN.md](ENTWICKLERREGELN.md).

### 9. Ausrollen und Updates von wawisys übernehmen

Eigene Änderung ausrollen, sobald die CI auf `main` grün ist:

```sh
cd ~/wawisys && git pull && cd deploy/selbst-hosten
nano .env          # IMAGE_TAG=sha-<neuer Commit>
docker compose pull && docker compose up -d
```

Neue Version des offiziellen wawisys übernehmen – siehe
[Updates übernehmen](#updates-übernehmen-wenn-eigener-code-geändert-ist).

---

## C – Anderes Git-Hosting (GitLab, Bitbucket, Gitea …)

Wie B, nur liegt das Repo des Kunden woanders:

```sh
git clone --origin upstream https://github.com/wawisys/wawisys.git
cd wawisys
git remote add origin https://gitlab.example.com/kunde/wawisys.git
git push -u origin main
```

Unterschied: Die mitgelieferte CI (`.github/workflows/`) läuft nur auf GitHub. Entweder baut eine
eigene Pipeline des Hosters die Images mit denselben Befehlen wie unter
[Images selbst bauen](#images-selbst-bauen) und schiebt sie in dessen Registry, oder man baut von
Hand. `WAWISYS_REGISTRY` zeigt dann auf diese Registry (z. B. `registry.gitlab.example.com/kunde`).

Manche Hoster spiegeln ein fremdes Repo selbstständig (z. B. „Pull mirroring“ bei GitLab). Den
Spiegel dann in einen eigenen Branch `upstream` laufen lassen, nicht in `main`, damit eigene
Änderungen nicht überschrieben werden.

## D – Ohne Git-Hosting

Auch ohne Konto bei irgendeinem Hoster lässt sich wawisys ändern und aktuell halten. Zwei Wege:

**Mit git, nur lokal (empfohlen).** git braucht keinen Server: Das Repo liegt auf dem
Entwickler-Rechner (und in dessen Backup), Updates kommen anonym von GitHub:

```sh
git clone --origin upstream https://github.com/wawisys/wawisys.git
cd wawisys
git switch -c kunde        # eigene Änderungen auf diesem Branch
```

Updates wie unter [Updates übernehmen](#updates-übernehmen-wenn-eigener-code-geändert-ist), Images
wie unter [Images selbst bauen](#images-selbst-bauen).

**Nur Archive, ohne Internetzugang zu GitHub auf dem Entwickler-Rechner.** Zu jedem Release gibt es
„Source code (tar.gz)“ auf der Release-Seite (direkt:
`https://github.com/wawisys/wawisys/archive/refs/tags/wawisys/v0.1.2.tar.gz`). Damit eigene
Änderungen beim nächsten Update nicht verloren gehen, die Archive trotzdem in ein lokales
git-Repo legen – je Version ein Commit auf einem Branch `upstream`:

```sh
# einmalig
mkdir wawisys && cd wawisys && git init -b kunde
tar xzf ../wawisys-v0.1.2.tar.gz --strip-components=1
git add -A && git commit -m "wawisys v0.1.2"
git branch upstream
# … eigene Änderungen auf „kunde“ committen …

# bei jeder neuen Version
git switch upstream
git rm -rq . && tar xzf ../wawisys-v0.1.3.tar.gz --strip-components=1
git add -A && git commit -m "wawisys v0.1.3"
git switch kunde && git merge upstream
```

Ohne git (Archiv entpacken, ändern, beim nächsten Release wieder von vorn) geht es auch – dann
müssen alle eigenen Änderungen bei jedem Update von Hand neu gemacht werden.

`SOURCE_URL` zeigt bei D auf einen Ort, an dem der geänderte Code für Nutzer herunterladbar ist
(z. B. ein Archiv auf der eigenen Website).

---

## Images selbst bauen

Für C und D (und B ohne GitHub-CI). Im Repo-Root, mit Docker 23 oder neuer:

```sh
TAG=kunde-$(git rev-parse --short HEAD)
for app in admin storefront web; do
  docker build --platform linux/amd64 -f apps/$app/Dockerfile \
    --build-arg GIT_SHA=$(git rev-parse HEAD) -t lokal/wawisys-$app:$TAG .
done
docker build --platform linux/amd64 -f docker/postgres/Dockerfile \
  --build-context lizenztexte=scripts/lizenztexte -t lokal/wawisys-db:$TAG docker/postgres
```

- `--platform linux/amd64` ist nötig, wenn auf einem Mac mit Apple-Chip für einen üblichen
  x86-Server gebaut wird.
- Der Build braucht spürbar Speicher; auf einem Server mit 4 GB RAM lieber nicht, sondern am
  Entwickler-Rechner oder in einer Pipeline bauen.

Auf den Server bringen – über eine Registry (`docker push`, dann `WAWISYS_REGISTRY` auf diese
Registry) oder direkt ohne Registry:

```sh
docker save lokal/wawisys-admin:$TAG lokal/wawisys-storefront:$TAG lokal/wawisys-web:$TAG \
  lokal/wawisys-db:$TAG | gzip | ssh server 'gunzip | docker load'
```

Dann auf dem Server in `.env` `WAWISYS_REGISTRY=lokal` und `IMAGE_TAG=<Wert von $TAG>` setzen und
nur `docker compose up -d` ausführen (ohne `pull` – die Images sind schon da).

## Updates übernehmen, wenn eigener Code geändert ist

### Was dabei passiert

Ein Update von wawisys **überschreibt den eigenen Stand nicht.** Niemand außer dem Unternehmen
selbst schreibt in sein Repo; es holt unsere Änderungen und führt sie mit `git merge` mit den
eigenen zusammen. Beide bleiben erhalten:

```
wawisys:          A ── B ── C ── D             (D = neues Update)
                        \         \
eigener Stand:           K1 ── K2 ── M         (M = Merge: K1, K2 und C, D zusammen)
```

Die Daten auf dem Server berührt ein Code-Update ohnehin nicht – Migrationen ergänzen oder ändern
nur das Schema.

### So geht es

Am Entwickler-Rechner, eigener Stand auf `main` (B, C) bzw. `kunde` (D):

```sh
git switch main && git pull                  # bei D: git switch kunde
git fetch upstream --no-tags
git switch -c update-wawisys
git merge upstream/main
# Konflikte lösen (siehe unten), dann:
pnpm install && pnpm db:migrate && pnpm test && pnpm test:db
```

Danach wie gewohnt übernehmen (B: Pull Request, C: Merge Request, D: in `kunde` mergen) und
ausrollen. Je weniger eigene Änderungen an denselben Stellen wie bei uns liegen, desto seltener
gibt es Konflikte – eigene Funktionen am besten in eigenen Dateien bzw. als
[App](../packages/apps/) bauen.

### Konflikte lösen

Haben beide dieselben Zeilen geändert, hält git an und meldet einen Konflikt – nichts wird
stillschweigend ersetzt.

1. `git status` listet die betroffenen Dateien („both modified“).
2. In jeder Datei stehen beide Fassungen zwischen `<<<<<<<`, `=======` und `>>>>>>>`. Die richtige
   Fassung herstellen – oft beide Änderungen kombiniert – und die Markierungen löschen. VS Code
   zeigt dafür einen Merge-Editor mit „Accept Current“, „Accept Incoming“ und „Accept Both“
   (Current = eigener Stand, Incoming = wawisys).
3. `git add <datei>` je gelöster Datei, zum Schluss `git commit`.

Wer mittendrin abbrechen will: `git merge --abort` stellt den Stand vor dem Merge wieder her.

### Was den eigenen Stand doch überschreibt – nicht tun

- `git reset --hard upstream/main` oder `git push --force` mit dem Stand von wawisys
- bei einem GitHub-Fork der Knopf **Sync fork → Discard commits**
- ein automatischer Spiegel (z. B. GitLab „Pull mirroring“), der direkt in den eigenen
  Hauptbranch schreibt – immer in einen eigenen Branch `upstream` spiegeln
- auf dem Server `WAWISYS_REGISTRY` auf `ghcr.io/wawisys` stellen: Dann laufen unsere Images
  ohne die eigenen Änderungen (der eigene Code ist nicht weg, er läuft nur nicht)

### Eigene Datenbank-Migrationen

Wer eigene Tabellen oder Spalten braucht, legt sie wie wir mit `pnpm db:generate` an
(`packages/db/drizzle/`). Beim nächsten Update kommen zwei Dinge zusammen:

**Reihenfolge.** Jede Migration ist in der Datenbank an ihrem Zeitstempel (`when` im Journal)
erkannt. Bringt ein Update eine Migration mit, die älter ist als die zuletzt ausgeführte eigene,
holt die Verwaltung sie beim Start nach und meldet das im Log („Migration … nachgeholt“). Das gilt
seit v0.1.3; ältere Stände haben solche Migrationen still übersprungen (Entscheidung 106).

**Konflikt im Journal und in den Snapshots.** Beide Seiten haben die nächste Nummer vergeben, git
meldet Konflikte in `packages/db/drizzle/meta/`. So lösen:

1. **`_journal.json`:** die Fassung von wawisys nehmen
   (`git checkout --theirs packages/db/drizzle/meta/_journal.json`) und die eigenen Einträge
   dahinter wieder anhängen – mit fortlaufendem `idx` und passendem `tag`, **`when` unverändert**
   (daran erkennt die Datenbank, dass die Migration schon lief). Die eigenen `.sql`-Dateien auf
   den neuen `tag` umbenennen.
2. **Snapshots:** für Nummern, die beide vergeben haben, die Fassung von wawisys nehmen
   (`git checkout --theirs …/meta/<nr>_snapshot.json`); die eigenen Snapshot-Dateien löschen.
3. **Snapshot auf den gemeinsamen Stand bringen:** `pnpm db:generate --name nach-update`. Das
   erzeugt eine Migration mit den eigenen Änderungen, die in der Datenbank schon stehen – deren
   `.sql`-Datei **leeren** (die Datei bleibt, der Snapshot dazu zeigt das gemeinsame Schema).
4. Prüfen: Ein weiteres `pnpm db:generate` meldet „No schema changes“,
   `pnpm --filter @wawisys/db exec drizzle-kit check` meldet keinen Fehler.
5. Mit einer Kopie der echten Datenbank testen (Dump aus dem Backup einspielen,
   `pnpm db:migrate`), bevor es auf den Server geht.

Unsere Migrationen nie ändern oder löschen – auch nicht, um einen Konflikt zu lösen. Am wenigsten
Arbeit machen eigene Erweiterungen in **eigenen Tabellen**, die unsere Tabellen nicht verändern.
Für neue Tabellen mit `tenant_id` gilt dieselbe Regel wie bei uns: Row-Level-Security-Policy in
der Migration ([DATENBANK.md](DATENBANK.md)).

### Beim Aktualisieren gilt

- **Versionen dürfen übersprungen werden.** Die Verwaltung wendet beim Start alle offenen
  Datenbank-Migrationen an.
- **Vorher ein Backup** ziehen ([SELBST-HOSTEN.md](SELBST-HOSTEN.md), Abschnitt Backup) und die
  Release-Notes aller übersprungenen Versionen lesen.
- **Zurück** geht es mit dem alten `IMAGE_TAG` – solange keine Migration gelaufen ist, die das
  ausschließt (steht dann in den Release-Notes).
- **Nicht zu lange warten:** Sicherheitsupdates (Next.js, Better Auth, Node) kommen nur mit neuen
  Versionen. Wer selten aktualisiert, sollte die Release-Notes trotzdem verfolgen.
