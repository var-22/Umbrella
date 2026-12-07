#!/usr/bin/env bash
# After uploading new code: rebuild and restart the app. Data is kept.
#   bash update.sh
set -euo pipefail
cd "$(dirname "$0")"
CF=$(grep -s "^UMBRELLA_COMPOSE=" .env | cut -d= -f2); CF=${CF:-docker-compose.prod.yml}   # shared server uses docker-compose.shared.yml
bash backup.sh
export COMPOSE_PROFILES=$(grep -s "^COMPOSE_PROFILES=" .env | cut -d= -f2)
IMG=$(grep -s "^UMBRELLA_IMAGE=" .env | cut -d= -f2)
if [ -n "$IMG" ]; then
  docker compose -f "$CF" --env-file .env pull umbrella   # newest version built by GitHub
  docker compose -f "$CF" --env-file .env up -d --no-build
else
  docker compose -f "$CF" --env-file .env up -d --build
fi
docker image prune -f >/dev/null
echo "Updated. Logs: docker compose -f "$CF" logs -f umbrella"
