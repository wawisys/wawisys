#!/bin/sh
# Läuft einmal beim ersten Start mit leerem Volume (docker-entrypoint-initdb.d), als Superuser.
#
# Zwei Rollen, damit Row-Level-Security greift:
#   wawisys_owner  besitzt Schema und Tabellen, führt Migrationen aus (MIGRATION_DATABASE_URL)
#   wawisys_app    nur Lesen/Schreiben, nicht Besitzer, kein BYPASSRLS (DATABASE_URL der Apps)
# Tabellenbesitzer umgehen RLS – deshalb darf die App nie als wawisys_owner verbinden.
# Passwörter aus der Umgebung; die Vorgaben gelten nur lokal (docker-compose.yml).
set -eu

OWNER_PASSWORD="${WAWISYS_OWNER_PASSWORD:-wawisys_owner}"
APP_PASSWORD="${WAWISYS_APP_PASSWORD:-wawisys_app}"
# Lokal zusätzlich eine Testdatenbank für pnpm test:db
DATABASES="wawisys ${WAWISYS_EXTRA_DATABASES:-}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$OWNER_PASSWORD" -v app_pw="$APP_PASSWORD" <<'SQL'
CREATE ROLE wawisys_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE wawisys_app LOGIN PASSWORD :'app_pw' NOSUPERUSER NOBYPASSRLS;
SQL

for db in $DATABASES; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
    -c "CREATE DATABASE \"$db\" OWNER wawisys_owner"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" <<'SQL'
GRANT USAGE ON SCHEMA public TO wawisys_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wawisys_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wawisys_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wawisys_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO wawisys_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wawisys_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO wawisys_app;
SQL
done
