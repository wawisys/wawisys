# wawisys selbst hosten

wawisys gibt es auf zwei Wegen:

- **wawisys Cloud:** Konto auf [app.wawisys.com](https://app.wawisys.com) anlegen, Tarif buchen,
  eigene Domain per DNS eintragen. Server, Updates und Backups übernehmen wir
  ([DEPLOYMENT.md](DEPLOYMENT.md)).
- **Selbst hosten:** Ein Unternehmen mit eigener IT betreibt wawisys auf dem eigenen Server. Das
  beschreibt diese Seite. Es gilt die [AGPL-3.0](../LICENSE): Wer wawisys verändert und anderen
  übers Netz anbietet, muss den geänderten Quellcode zugänglich machen.
  Verwaltung und Shops zeigen dafür einen Link „Quellcode“; wer verändert, setzt `SOURCE_URL` in
  `.env` auf sein eigenes Repo.

Als Video in gut 80 Sekunden: [Warenwirtschaft selbst hosten: wawisys mit Docker installieren](https://www.youtube.com/watch?v=lz6SO40V7nE).

## Was sich beim Selbsthosten ändert

Der Schalter `SELF_HOSTED=true` (in `deploy/selbst-hosten/compose.yml` gesetzt) macht aus der
Cloud-Version eine eigene Installation:

| Thema                      | wawisys Cloud                                | Selbst gehostet                                                   |
| -------------------------- | -------------------------------------------- | ----------------------------------------------------------------- |
| Tarife und Grenzen         | Abo über PayPal, Grenzen je Tarif            | keine – jede Firma ist frei und unbegrenzt                        |
| AGB und AVV des Betreibers | bei der Registrierung bestätigen             | entfallen (Menüpunkte „Abo-Tarif“ und „Rechtliches“ ausgeblendet) |
| Registrierung              | offen                                        | `SIGNUP_ENABLED=false` nach dem ersten Konto, danach Einladungen  |
| Shop-Adressen              | `<name>.wawisys.com`                         | `<name>.<SHOPS_BASE_DOMAIN>`                                      |
| Händler-Domains, HTTPS     | Ingress und Zertifikat über die mittwald-API | Caddy holt Zertifikate selbst (on demand)                         |

Die Rechtstexte der Shops (Impressum, AGB, Widerruf, Datenschutz) pflegt jede Firma wie gewohnt
im Admin unter Einstellungen → Rechtstexte.

## Voraussetzungen

- Linux-Server mit Docker und Docker Compose, öffentlich erreichbar auf Port 80 und 443
- Mindestens 2 CPU-Kerne, 4 GB RAM, 20 GB Speicher (mehr bei vielen Produktbildern)
- Eine Domain, bei der du DNS-Einträge setzen kannst
- Ein Postfach zum Versenden (SMTP) – ohne Mail keine Bestätigung der Registrierung

## 1. DNS

Beispiel mit der Domain `firma.de` und der Server-IP `203.0.113.5`:

| Eintrag            | Typ | Wert          | Wofür                                   |
| ------------------ | --- | ------------- | --------------------------------------- |
| `app.firma.de`     | A   | `203.0.113.5` | Verwaltung                              |
| `shops.firma.de`   | A   | `203.0.113.5` | Basis der Shop-Adressen                 |
| `*.shops.firma.de` | A   | `203.0.113.5` | Shops, z. B. `nordfaden.shops.firma.de` |

Eigene Domains einzelner Shops (z. B. `www.nordfaden.de`) kommen später über den Admin dazu:
Einstellungen → Domains zeigt die nötigen Einträge (A-Record auf `SHOP_INGRESS_IP` und ein TXT zum
Nachweis).

## 2. Einrichten

```sh
git clone https://github.com/wawisys/wawisys.git
cd wawisys/deploy/selbst-hosten
cp .env.example .env && chmod 600 .env
```

In `.env` mindestens ausfüllen:

- `ADMIN_HOST`, `SHOPS_BASE_DOMAIN`, `SHOP_INGRESS_IP`, `ACME_EMAIL`
- `POSTGRES_PASSWORD`, `WAWISYS_OWNER_PASSWORD`, `WAWISYS_APP_PASSWORD` (je `openssl rand -hex 24`)
- `AUTH_SECRET`, `PAYMENT_SECRET` (je `openssl rand -hex 32`)
- `SMTP_*` und `MAIL_FROM`

Den Schlüssel für die Feldverschlüsselung erzeugt ein Skript (braucht Node 24, gibt den Wert nicht
aus):

```sh
node ../ensure-secrets.mjs .env
```

**Sichere `.env` sofort im Passwortmanager.** Ohne `ENCRYPTION_KEYS` lassen sich gespeicherte
Zugänge (Zahlungsanbieter, Versand, Webhooks) nicht mehr lesen; die Datenbank-Passwörter gelten
nur beim allerersten Start.

## 3. Starten

```sh
docker compose up -d
docker compose ps
```

Der Admin wendet beim Start offene Datenbank-Migrationen an. Danach:

1. `https://<ADMIN_HOST>/registrieren` öffnen, Firma anlegen, Mail bestätigen.
2. In `.env` `SIGNUP_ENABLED=false` setzen und `docker compose up -d` – ab jetzt kommen neue
   Nutzer nur noch per Einladung (Einstellungen → Team) dazu.
3. Optional die eigene Adresse in `OPERATOR_EMAILS` eintragen: Unter `/betrieb` gibt es dann den
   Überblick über alle Firmen der Installation.

## Updates

```sh
cd wawisys && git pull
cd deploy/selbst-hosten && docker compose pull && docker compose up -d
```

Wer einen festen Stand will, setzt `IMAGE_TAG` auf ein Release, z. B. `IMAGE_TAG=v0.1.0` – zu
jedem [Release](https://github.com/wawisys/wawisys/releases) gibt es Images mit dieser Nummer.
Für ein Update dann die Nummer erhöhen und `docker compose pull && docker compose up -d`. Ohne
`IMAGE_TAG` läuft `latest`, also jeder neue Stand von `main`. Vor größeren Updates ein Backup
ziehen (siehe unten) und die [Releases](https://github.com/wawisys/wawisys/releases) lesen –
„Breaking Changes“ stehen dort oben.

## Backup

- Der Dienst `backup` legt jede Nacht einen Dump in das Volume `backups` (14 Tage).
- Zusätzlich gehören die Volumes `storage` (Bilder, Rechnungen) und `backups` auf ein anderes
  System, z. B. per `restic` oder dem Backup des Hosters.
- Wiederherstellen: Dump mit `pg_restore` in eine leere Datenbank einspielen, `storage` zurück
  kopieren, gleiche `.env` verwenden.

## Häufige Fragen

**Kein Zertifikat für eine Shop-Adresse?** Caddy fragt vorher die Storefront (`/tls-check`) und
holt Zertifikate nur für bestehende Shops und verifizierte Domains. Prüfen: DNS zeigt auf
`SHOP_INGRESS_IP`, der Shop existiert, Port 80 und 443 sind offen. Logs: `docker compose logs caddy`.

**Eigene Änderungen, eigene Images, Updates übernehmen?** Eigenes Repo (GitHub, GitLab oder nur
lokal), Images selbst bauen und neue Versionen von wawisys einspielen:
[EIGENE-VERSION.md](EIGENE-VERSION.md).

**Mehrere Firmen auf einer Installation?** Geht – jede Firma ist per Row Level Security von den
anderen getrennt. Weitere Firmen legt man bei offener Registrierung an.
