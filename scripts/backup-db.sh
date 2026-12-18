#!/usr/bin/env sh
set -eu

[ -f .env ] && . ./.env

DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-transcendence}"
CONTAINER="${DB_CONTAINER:-database-sql}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-7}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/${DB_NAME}_${STAMP}.sql.gz"

docker exec "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists | gzip > "$FILE"
find "$BACKUP_DIR" -name "${DB_NAME}_*.sql.gz" -mtime +"$KEEP_DAYS" -delete

echo "Backup OK: $FILE"