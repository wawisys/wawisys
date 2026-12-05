#!/bin/sh
# Eigene Datenbank für den Lasttest (wawisys_last) anlegen und migrieren; mit --weg wieder löschen.
# Rechte wie docker/postgres/init-roles.sh, damit RLS genau wie im Betrieb greift.
set -eu
cd "$(dirname "$0")/../.."
psql_su() { docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql_su -c "drop database if exists wawisys_last"
[ "${1:-}" = "--weg" ] && { echo "wawisys_last gelöscht"; exit 0; }
psql_su -c "create database wawisys_last owner wawisys_owner"
psql_su -d wawisys_last <<'SQL'
GRANT CONNECT ON DATABASE wawisys_last TO wawisys_app;
GRANT USAGE ON SCHEMA public TO wawisys_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wawisys_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wawisys_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wawisys_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO wawisys_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wawisys_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO wawisys_app;
SQL
pnpm --filter @wawisys/db build > /dev/null
MIGRATION_DATABASE_URL=postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_last \
  node packages/db/dist/migrate.js
