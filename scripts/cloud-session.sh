#!/bin/bash
# Arbeitsumgebung für Claude Code im Browser (claude.ai/code), wo es kein Docker gibt.
# Ersetzt dort `docker compose up -d`: Node 24, Abhängigkeiten, PostgreSQL mit den Rollen aus
# docker/postgres/init-roles.sh auf Port 5462 (wie docker-compose.yml) und eine .env.
# Mehrfach aufrufbar; was schon läuft, bleibt. Lokal mit Docker nicht nötig.
#
#   bash scripts/cloud-session.sh
#   export PATH=/var/tmp/node24/bin:$PATH; set -a; . ./.env; set +a
set -euo pipefail
cd "$(dirname "$0")/.."

NODE_DIR=/var/tmp/node24
PG_DIR=/var/tmp/wawipg
PG_PORT=5462

# 1. Node 24 (package.json verlangt >= 24), Download mit Prüfsumme
if ! "$NODE_DIR/bin/node" -v 2>/dev/null | grep -q '^v24\.'; then
  echo "→ Node 24 laden"
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/SHASUMS256.txt" https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt
  file=$(grep -o 'node-v24[0-9.]*-linux-x64\.tar\.xz' "$tmp/SHASUMS256.txt" | head -1)
  curl -fsSL -o "$tmp/$file" "https://nodejs.org/dist/latest-v24.x/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c --quiet)
  rm -rf "$NODE_DIR" && mkdir -p "$NODE_DIR"
  tar -xJf "$tmp/$file" -C "$NODE_DIR" --strip-components=1
  rm -rf "$tmp"
fi
export PATH="$NODE_DIR/bin:$PATH"
echo "→ Node $(node -v)"

# 2. Abhängigkeiten
corepack enable >/dev/null 2>&1 || true
pnpm install --frozen-lockfile >/dev/null
echo "→ pnpm install fertig"

# 3. PostgreSQL (Version aus dem Container; Produktion nutzt 18)
PG_BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
if [ -z "$PG_BIN" ]; then
  echo "PostgreSQL ist im Container nicht installiert – Datenbanktests gehen nicht." >&2
  exit 1
fi
if ! pg_isready -h localhost -p "$PG_PORT" >/dev/null 2>&1; then
  if [ ! -f "$PG_DIR/data/PG_VERSION" ]; then
    echo "→ Datenbank anlegen"
    rm -rf "$PG_DIR" && mkdir -p "$PG_DIR" && chown postgres "$PG_DIR"
    su postgres -c "$PG_BIN/initdb -D $PG_DIR/data -U postgres --auth=trust" >/dev/null
    fresh=1
  fi
  su postgres -c "$PG_BIN/pg_ctl -D $PG_DIR/data -l $PG_DIR/log -o '-p $PG_PORT -k /tmp -h localhost' -w start" >/dev/null
  if [ "${fresh:-0}" = 1 ]; then
    POSTGRES_USER=postgres PGHOST=/tmp PGPORT=$PG_PORT WAWISYS_EXTRA_DATABASES=wawisys_test \
      sh docker/postgres/init-roles.sh >/dev/null
  fi
fi
echo "→ PostgreSQL läuft auf localhost:$PG_PORT ($("$PG_BIN/postgres" --version | awk '{print $3}'))"

# 4. .env für die Entwicklung (nie mit echten Geheimnissen)
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s/^AUTH_SECRET=.*/AUTH_SECRET=$(openssl rand -hex 32)/" .env
  echo "→ .env aus .env.example angelegt"
fi

echo
echo "Fertig. Für diese Shell:"
echo "  export PATH=$NODE_DIR/bin:\$PATH; set -a; . ./.env; set +a"
echo "Dann: pnpm db:migrate · pnpm lint && pnpm typecheck && pnpm test && pnpm test:db"
