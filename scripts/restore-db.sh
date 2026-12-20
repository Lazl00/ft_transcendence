#!/usr/bin/env sh
set -eu

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <fichier.sql.gz|fichier.sql>" >&2
  exit 1
fi

[ -f .env ] && . ./.env

DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-transcendence}"
CONTAINER="${DB_CONTAINER:-database-sql}"
ARCHIVE="$1"

case "$ARCHIVE" in
  *.gz)
    gunzip -c "$ARCHIVE" | docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME"
    ;;
  *)
    docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" < "$ARCHIVE"
    ;;
esac

echo "Restore OK depuis: $ARCHIVE"