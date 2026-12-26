#!/usr/bin/env bash
# Sovgad chak jou, kenbe 30 jou. Cron: 15 2 * * * /chemen/backend/scripts/backup.sh
# Idantifyan yo soti nan ~/.my.cnf (pa mete modpas nan liy kòmand lan).
set -euo pipefail
umask 077
DIR="${BACKUP_DIR:-$(dirname "$0")/../backups}"
DB="${DB_NAME:-usfah_kwiz}"
mkdir -p "$DIR"
FILE="$DIR/$DB-$(date -u +%Y%m%d-%H%M%S).sql.gz"
mariadb-dump --single-transaction "$DB" | gzip > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
find "$DIR" -name "$DB-*.sql.gz" -mtime +30 -delete
echo "$FILE"
