#!/bin/bash
# OS cron entry point. Runs one booking attempt; extra args (e.g. --not-last) go to the bot.
# TTA_SCRIPT picks another script, e.g. TTA_SCRIPT=src/balance-check.ts.
# flock skips this run if the previous one is still going, so two processes never refresh
# the rotating token at the same time.
set -u
cd "$(dirname "$0")/.."
export PATH="/root/.local/node/bin:$PATH"
exec 9>state/cron.lock
flock -n 9 || { echo "$(date -Is) previous run still active, skipping"; exit 0; }
echo "=== $(date -Is) ==="
exec node node_modules/.bin/tsx "${TTA_SCRIPT:-src/bot.ts}" "$@"
