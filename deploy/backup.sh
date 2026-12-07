#!/usr/bin/env bash
# Backs up everything the app stores: database, WhatsApp links, uploaded photos/videos, notification keys.
# Saved to /root/umbrella-backups/umbrella-data-YYYY-MM-DD_HHMM.tgz (keeps the last 14).
# Runs every night from cron (set up by setup.sh); you can also run it by hand: bash backup.sh
set -euo pipefail
OUT=/root/umbrella-backups
umask 077  # backups hold WhatsApp logins: readable by root only
mkdir -p "$OUT" && chmod 700 "$OUT"
STAMP=$(date +%F_%H%M)
docker run --rm -v umbrella_umbrella-data:/data:ro -v "$OUT":/out alpine \
  tar czf "/out/umbrella-data-$STAMP.tgz" -C /data .
ls -1t "$OUT"/umbrella-data-*.tgz | tail -n +15 | xargs -r rm -f
echo "$(date '+%F %T') backup saved: $OUT/umbrella-data-$STAMP.tgz"
