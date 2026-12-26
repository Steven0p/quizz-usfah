#!/usr/bin/env bash
# Demare tout sistèm nan an devlopman: MariaDB prive (.devdb/), API (4000), sit la (5173).
# Ctrl+C fèmen tout. Pa sèvi ak sa an pwodiksyon.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
DEV="$ROOT/.devdb"
SOCK="$DEV/db.sock"
mkdir -p -m 700 "$DEV"
chmod 700 "$DEV"

FIRST=0
if [ ! -d "$DEV/data" ]; then
  mariadb-install-db --no-defaults --datadir="$DEV/data" --auth-root-authentication-method=normal >"$DEV/install.log" 2>&1
  FIRST=1
fi

trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
mariadbd --no-defaults --datadir="$DEV/data" --socket="$SOCK" --skip-networking >"$DEV/mariadb.log" 2>&1 &
for _ in $(seq 30); do mariadb --no-defaults -u root -S "$SOCK" -e 'select 1' >/dev/null 2>&1 && break; sleep 1; done
mariadb --no-defaults -u root -S "$SOCK" -e 'create database if not exists usfah_kwiz character set utf8mb4'

export DB_SOCKET="$SOCK" DB_USER=root DB_PASSWORD= DB_NAME=usfah_kwiz NODE_ENV=development
cd "$ROOT/backend"
node scripts/migrate.js
if [ "$FIRST" = 1 ]; then
  node scripts/seed-demo.js
  PASS="$(node -e "console.log(require('crypto').randomBytes(12).toString('base64url'))")"
  MAIL="${ADMIN_EMAIL:-admin@example.com}"
  ADMIN_PASSWORD="$PASS" node scripts/create-admin.js "Admin" "$MAIL"
  printf 'Imèl: %s\nModpas: %s\n' "$MAIL" "$PASS" >"$DEV/admin.txt"
  chmod 600 "$DEV/admin.txt"
fi
node --env-file-if-exists=.env src/server.js > >(tee "$DEV/api.log") 2>&1 &
cd "$ROOT/frontend"
node node_modules/vite/bin/vite.js --port 5173 --strictPort &
wait -n
