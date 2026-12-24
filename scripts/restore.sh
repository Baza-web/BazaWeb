#!/bin/bash
# Restore a Baza ERP backup made by backup.sh.
# Usage: ./scripts/restore.sh <db-YYYY-MM-DD.sql.gz> <uploads-YYYY-MM-DD.tar.gz>
#
# Puts back the database AND the uploaded photos as they were in the backup.
#
# How it stays safe: the backup is loaded into a new, empty database first,
# while the current one is untouched. Only if every line of it loads does the
# app stop and the two databases swap names. The database that was in use is
# kept as "baza_before_restore_<time>" and the photos as
# "uploads-before-restore-<time>.tar.gz" next to the backups, so a restore of
# the wrong day can itself be undone.
#
# Run from the project directory (where docker-compose.yml lives).
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "Usage: $0 <db-backup.sql.gz> <uploads-backup.tar.gz>" >&2
  exit 1
fi

DB_FILE="$1"
UPLOADS_FILE="$2"
BACKUP_DIR="${BACKUP_DIR:-$HOME/baza-backups}"
STAMP="$(date +%Y%m%d_%H%M%S)"
KEPT_DB="baza_before_restore_$STAMP"
KEPT_UPLOADS="$BACKUP_DIR/uploads-before-restore-$STAMP.tar.gz"

# Runs SQL while connected to the "postgres" database: a database can't be
# renamed or dropped by someone connected to it.
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -qAt -U baza -d "$1" -c "$2" < /dev/null; }

echo "Checking the two backup files..."
gunzip -t "$DB_FILE"
tar tzf "$UPLOADS_FILE" > /dev/null

read -r -p "This will REPLACE the current database and photos with the backup. Type 'yes' to continue: " CONFIRM
if [ "$CONFIRM" != "yes" ]; then
  echo "Aborted. Nothing was changed."
  exit 1
fi

echo "Loading the backup into a new database (the current one is still in use)..."
sql postgres "DROP DATABASE IF EXISTS baza_restoring"
sql postgres "CREATE DATABASE baza_restoring"
if ! gunzip -c "$DB_FILE" | docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U baza -d baza_restoring > /dev/null; then
  sql postgres "DROP DATABASE IF EXISTS baza_restoring"
  echo "ERROR: the backup did not load. Nothing was changed; the app is still running on the current data." >&2
  exit 1
fi
if [ "$(sql baza_restoring 'SELECT count(*) > 0 FROM "Staff"')" != "t" ]; then
  sql postgres "DROP DATABASE IF EXISTS baza_restoring"
  echo "ERROR: this backup has no staff accounts in it, so nobody could sign in. Nothing was changed." >&2
  exit 1
fi

echo "Keeping a copy of the current photos in $KEPT_UPLOADS..."
mkdir -p "$BACKUP_DIR"
docker compose run --rm -T --no-deps --entrypoint tar app czf - -C /app/public uploads < /dev/null > "$KEPT_UPLOADS"

echo "Stopping the app and switching over..."
docker compose stop app
# One transaction: either both names change or neither does.
if ! sql postgres "BEGIN; ALTER DATABASE baza RENAME TO $KEPT_DB; ALTER DATABASE baza_restoring RENAME TO baza; COMMIT;"; then
  docker compose up -d app
  sql postgres "DROP DATABASE IF EXISTS baza_restoring" || true
  echo "ERROR: could not switch databases (is something else connected to it?). The app is running on the current data again." >&2
  exit 1
fi

echo "Restoring photos from $UPLOADS_FILE..."
if ! docker compose run --rm -T --no-deps --entrypoint sh app -c \
  "find /app/public/uploads -mindepth 1 -delete && tar xzf - -C /app/public" < "$UPLOADS_FILE"; then
  docker compose up -d app
  echo "ERROR: the database was restored but the photos were not. The photos from before are in $KEPT_UPLOADS." >&2
  exit 1
fi

docker compose up -d app

echo "Restore complete. Sign in and check a record you know."
echo "The data from before the restore is kept: database $KEPT_DB, photos $KEPT_UPLOADS."
echo "Once you are sure you don't need it any more:"
echo "  docker compose exec db dropdb -U baza $KEPT_DB"
