#!/usr/bin/env bash
# Setup for a SHARED server: other projects already run there and an existing Caddy
# owns ports 80/443 (e.g. your Hostinger VPS with "ai" and "mutual-fund").
# Run as root from the project folder:   sudo bash deploy/setup-shared.sh
#
# What it does (safe to run again):
#   1. finds the existing Caddy and its network
#   2. adds 4 GB swap if there is none
#   3. restores your data (if umbrella-data.tgz is next to this script)
#   4. downloads the app from GitHub (UMBRELLA_IMAGE) or builds it, and starts it
#   5. only if AI_PROVIDERS includes "gemma": starts the local AI backup and downloads Gemma
#   6. adds this app's domain to the existing Caddyfile (backup + validation first,
#      automatically put back if anything is wrong), then reloads Caddy without downtime
#   7. nightly backup
# It does NOT touch your other projects' containers, and does NOT change the firewall.
set -euo pipefail

cd "$(dirname "$0")"
DEPLOY_DIR="$(pwd)"
COMPOSE_FILE_NAME=docker-compose.shared.yml
say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mSTOPPED: %s\033[0m\n' "$*"; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Please run with sudo:  sudo bash deploy/setup-shared.sh"
[ -f .env ] || die "Missing deploy/.env. Copy deploy/.env.example to deploy/.env and fill it in first."
set -a; . ./.env; set +a
[ -n "${DOMAIN:-}" ] && [ "$DOMAIN" != "app.yourschool.in" ] || die "Set DOMAIN in deploy/.env"
command -v docker >/dev/null || die "Docker is not installed on this server."

set_env() { # set_env KEY VALUE  (add or replace a line in deploy/.env)
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}

say "1/7 Finding the existing Caddy (the container that owns port 443)"
CADDY=$(docker ps --filter "publish=443" --format '{{.Names}}' | head -n1)
[ -n "$CADDY" ] || die "No running container publishes port 443. Use deploy/setup.sh instead (it brings its own Caddy)."
docker exec "$CADDY" caddy version >/dev/null 2>&1 || die "Container '$CADDY' owns port 443 but is not Caddy. Ask for help before continuing."
PROXY_NETWORK=$(docker inspect "$CADDY" --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' | grep -v '^$' | head -n1)
[ -n "$PROXY_NETWORK" ] || die "Could not find the network of '$CADDY'."
CADDYFILE=$(docker inspect "$CADDY" --format '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}')
if [ -z "$CADDYFILE" ]; then
  DIR=$(docker inspect "$CADDY" --format '{{range .Mounts}}{{if eq .Destination "/etc/caddy"}}{{.Source}}{{end}}{{end}}')
  [ -n "$DIR" ] && CADDYFILE="$DIR/Caddyfile"
fi
[ -n "$CADDYFILE" ] && [ -f "$CADDYFILE" ] || die "Could not find the Caddyfile of '$CADDY' on this server (it may be built into its image). Ask for help to add the site by hand."
echo "Caddy container: $CADDY"
echo "Caddy network:   $PROXY_NETWORK"
echo "Caddyfile:       $CADDYFILE"
set_env PROXY_NETWORK "$PROXY_NETWORK"
set_env UMBRELLA_COMPOSE "$COMPOSE_FILE_NAME"
# local Gemma backup only when asked for (it needs ~5 GB RAM)
if echo ",${AI_PROVIDERS:-gemini,gemma}," | grep -q ',gemma,'; then USE_GEMMA=1; set_env COMPOSE_PROFILES gemma; else USE_GEMMA=0; set_env COMPOSE_PROFILES ""; fi
export COMPOSE_PROFILES=$([ "$USE_GEMMA" = 1 ] && echo gemma || true)
echo "Local Gemma backup: $([ "$USE_GEMMA" = 1 ] && echo ON || echo 'OFF (Gemini only)')"

say "2/7 Swap memory (lets short memory peaks pass safely)"
if ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "4 GB swap added"
else
  swapon --show
fi
free -h

COMPOSE="docker compose -f $DEPLOY_DIR/$COMPOSE_FILE_NAME --env-file $DEPLOY_DIR/.env"

say "3/7 Restoring your existing data (if provided)"
if [ -f "$DEPLOY_DIR/umbrella-data.tgz" ] && [ ! -f "$DEPLOY_DIR/.data-restored" ]; then
  bash "$DEPLOY_DIR/restore-data.sh" "$DEPLOY_DIR/umbrella-data.tgz"
  touch "$DEPLOY_DIR/.data-restored"
else
  echo "nothing to restore (fresh start, or already restored)"
fi

if [ -n "${UMBRELLA_IMAGE:-}" ]; then
  say "4/7 Downloading the app from GitHub ($UMBRELLA_IMAGE) and starting it"
  $COMPOSE config -q || die "The settings file (deploy/.env or docker-compose.shared.yml) has a mistake: see the message above."
  $COMPOSE pull umbrella || die "Could not download $UMBRELLA_IMAGE. Check the name in deploy/.env (all lowercase). If the image is private, run:  docker login ghcr.io  then run this again."
  $COMPOSE up -d --no-build
else
  say "4/7 Building and starting The Learning Umbrella on this server"
  $COMPOSE up -d --build
fi

if [ "$USE_GEMMA" = 1 ]; then
  say "5/7 Downloading the backup AI model (${OLLAMA_MODEL:-gemma4:e2b}, about 4.3 GB, first time only)"
  for i in $(seq 1 30); do $COMPOSE exec -T ollama ollama list >/dev/null 2>&1 && break; sleep 2; done
  $COMPOSE exec -T ollama ollama pull "${OLLAMA_MODEL:-gemma4:e2b}"
else
  say "5/7 Local Gemma backup is off (AI_PROVIDERS=${AI_PROVIDERS:-}): nothing to download"
fi

say "6/7 Adding https://$DOMAIN to the existing Caddy"
BEGIN="# >>> learning-umbrella (added by setup-shared.sh)"
END="# <<< learning-umbrella"
if grep -qF "$BEGIN" "$CADDYFILE"; then
  echo "already in the Caddyfile"
else
  BACKUP="$CADDYFILE.before-umbrella.$(date +%F_%H%M%S)"
  cp -p "$CADDYFILE" "$BACKUP"
  echo "backup of the Caddyfile: $BACKUP"
  # write into the same file (keeps the file Caddy has mounted)
  cat >> "$CADDYFILE" <<EOF

$BEGIN
$DOMAIN {
	encode zstd gzip
	request_body {
		max_size 2100MB
	}
	reverse_proxy learning-umbrella:4000 {
		flush_interval -1
	}
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		-Server
	}
}
$END
EOF
  if ! docker exec "$CADDY" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/tmp/caddy-validate.log 2>&1; then
    cat "$BACKUP" > "$CADDYFILE"
    cat /tmp/caddy-validate.log
    die "The new Caddyfile did not validate, so the original was put back. Your other sites are unchanged."
  fi
fi
if ! docker exec "$CADDY" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
  [ -n "${BACKUP:-}" ] && cat "$BACKUP" > "$CADDYFILE" && docker exec "$CADDY" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || true
  die "Caddy could not reload, so the original Caddyfile was put back. Your other sites are unchanged."
fi
echo "Caddy reloaded (no downtime for your other sites)"

say "7/7 Daily backup at 2:30 am (keeps 14 days)"
chmod +x "$DEPLOY_DIR"/*.sh
( crontab -l 2>/dev/null | grep -v 'umbrella-backup' ; echo "30 2 * * * $DEPLOY_DIR/backup.sh >> /var/log/umbrella-backup.log 2>&1 # umbrella-backup" ) | crontab -

say "Checking"
for i in $(seq 1 30); do
  if $COMPOSE exec -T umbrella wget -qO- http://127.0.0.1:4000/api/health >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
[ "${ok:-0}" = 1 ] && echo "App is running." || echo "App did not answer yet. Check: $COMPOSE logs umbrella"
docker exec "$CADDY" wget -qO- http://learning-umbrella:4000/api/health >/dev/null 2>&1 \
  && echo "Caddy can reach the app." || echo "Caddy cannot reach the app yet (check: docker network inspect $PROXY_NETWORK)"
free -h | head -2

cat <<EOF

All done!  Open:  https://$DOMAIN
(The HTTPS certificate is issued on the first visit once the domain's DNS points here; it can take a minute.)

Useful commands (run in $DEPLOY_DIR):
  App log:    docker compose -f $COMPOSE_FILE_NAME logs -f umbrella
  AI log:     docker compose -f $COMPOSE_FILE_NAME logs -f ollama
  Memory:     free -h   and   docker stats --no-stream
  Update:     bash update.sh
  Undo Caddy: the backup is next to the Caddyfile (*.before-umbrella.*)
EOF
