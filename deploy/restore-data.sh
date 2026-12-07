#!/usr/bin/env bash
# Puts a backup (or the data exported from your computer) into the app's storage.
#   bash restore-data.sh umbrella-data.tgz
# WARNING: replaces the current database on this server. The app is stopped while restoring.
set -euo pipefail
cd "$(dirname "$0")"
CF=$(grep -s "^UMBRELLA_COMPOSE=" .env | cut -d= -f2); CF=${CF:-docker-compose.prod.yml}   # shared server uses docker-compose.shared.yml
FILE="${1:?Usage: bash restore-data.sh <backup.tgz>}"
FILE="$(cd "$(dirname "$FILE")" && pwd)/$(basename "$FILE")"
[ -f "$FILE" ] || { echo "Not found: $FILE"; exit 1; }

docker compose -f "$CF" --env-file .env stop umbrella 2>/dev/null || true
docker volume create umbrella_umbrella-data >/dev/null
docker run --rm -v umbrella_umbrella-data:/data -v "$FILE":/backup.tgz:ro alpine sh -c '
  rm -rf /data/* /data/.[!.]* 2>/dev/null || true
  tar xzf /backup.tgz -C /data
  chown -R 1000:1000 /data   # the app runs as user "node" (uid 1000)
'
echo "Data restored from $FILE"
docker compose -f "$CF" --env-file .env start umbrella 2>/dev/null || true
