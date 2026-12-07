#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 22.04 / 24.04 VPS (Hostinger KVM 2 or bigger).
# Run as root from the project folder:   sudo bash deploy/setup.sh
#
# It installs Docker, opens the firewall for web traffic, adds swap memory,
# restores your data (if umbrella-data.tgz is next to this script), starts the app
# and downloads the AI Writer model. Safe to run again.
set -euo pipefail

cd "$(dirname "$0")"
DEPLOY_DIR="$(pwd)"
say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "Please run with sudo:  sudo bash deploy/setup.sh"; exit 1; }
[ -f .env ] || { echo "Missing deploy/.env. Copy deploy/.env.example to deploy/.env and fill it in first."; exit 1; }
set -a; . ./.env; set +a
[ -n "${DOMAIN:-}" ] && [ "$DOMAIN" != "app.yourschool.in" ] || { echo "Set DOMAIN in deploy/.env"; exit 1; }

say "1/6 Installing Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

say "2/6 Firewall: allow SSH, HTTP, HTTPS only"
if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw --force enable >/dev/null
  ufw status | head -n 12
fi

say "Server protection: block repeated SSH password guessing, install security updates automatically"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq && apt-get install -y -qq fail2ban unattended-upgrades >/dev/null || true
systemctl enable --now fail2ban 2>/dev/null || true
dpkg-reconfigure -f noninteractive unattended-upgrades 2>/dev/null || true

say "3/6 Swap memory (helps the AI Writer on an 8 GB server)"
if ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "4 GB swap added"
else
  echo "swap already present"
fi

COMPOSE="docker compose -f $DEPLOY_DIR/docker-compose.prod.yml --env-file $DEPLOY_DIR/.env"

say "4/6 Restoring your existing data (if provided)"
if [ -f "$DEPLOY_DIR/umbrella-data.tgz" ] && [ ! -f "$DEPLOY_DIR/.data-restored" ]; then
  bash "$DEPLOY_DIR/restore-data.sh" "$DEPLOY_DIR/umbrella-data.tgz"
  touch "$DEPLOY_DIR/.data-restored"
else
  echo "nothing to restore (fresh start, or already restored)"
fi

say "5/6 Building and starting the app"
$COMPOSE up -d --build

say "6/6 Downloading the AI Writer model (${OLLAMA_MODEL:-gemma4:e2b}, about 4.3 GB, first time only)"
for i in $(seq 1 30); do $COMPOSE exec -T ollama ollama list >/dev/null 2>&1 && break; sleep 2; done
$COMPOSE exec -T ollama ollama pull "${OLLAMA_MODEL:-gemma4:e2b}"

say "Daily backup at 2:30 am (keeps 14 days)"
chmod +x "$DEPLOY_DIR/backup.sh"
( crontab -l 2>/dev/null | grep -v 'umbrella-backup' ; echo "30 2 * * * $DEPLOY_DIR/backup.sh >> /var/log/umbrella-backup.log 2>&1 # umbrella-backup" ) | crontab -

say "Checking the app"
for i in $(seq 1 30); do
  if $COMPOSE exec -T umbrella wget -qO- http://127.0.0.1:4000/api/health >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
[ "${ok:-0}" = 1 ] && echo "App is running." || echo "App did not answer yet. Check: $COMPOSE logs umbrella"

cat <<EOF

All done!  Open:  https://$DOMAIN
(The HTTPS certificate is issued on the first visit; it can take up to a minute.)

Useful commands (run in $DEPLOY_DIR):
  Logs:     docker compose -f docker-compose.prod.yml logs -f umbrella
  Update:   bash update.sh
  Backup:   bash backup.sh
EOF
