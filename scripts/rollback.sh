#!/usr/bin/env bash
# Rollback auf eine frühere Version des Images.
#   scripts/rollback.sh              → listet lokal vorhandene Versionen
#   scripts/rollback.sh sha-abc1234  → startet genau diese Version (wird in .env als WIBOSIM_TAG gemerkt)
#   scripts/rollback.sh latest       → zurück auf die neueste Version
# Spielstand: SQLite im Volume, tägliche Sicherungen unter /data/backups (7 Generationen).
#   Sicherung zurückspielen:  scripts/rollback.sh --restore wibosim-2026-12-03.db
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=ghcr.io/db9979/wibosim

if [ "${1:-}" = "--restore" ]; then
  FILE="${2:?Dateiname der Sicherung angeben (siehe: docker compose exec wibosim ls /data/backups)}"
  echo ">> Stoppe Spiel und spiele Sicherung $FILE zurück …"
  docker compose stop wibosim
  docker compose run --rm --no-deps --entrypoint sh wibosim -c \
    "cp /data/wibosim.db /data/wibosim.db.vor-restore-\$(date +%s) 2>/dev/null; rm -f /data/wibosim.db-wal /data/wibosim.db-shm; cp /data/backups/$FILE /data/wibosim.db"
  docker compose up -d
  echo "✅ Sicherung zurückgespielt."
  exit 0
fi

if [ -z "${1:-}" ]; then
  echo "Lokal vorhandene Versionen:"
  docker image ls "$IMAGE" --format '  {{.Tag}}\t{{.CreatedSince}}'
  [ -f .last-version ] && echo "Vor dem letzten Update lief: $(cat .last-version)"
  echo "Aufruf: scripts/rollback.sh <tag>   (z. B. sha-abc1234 – Tags auf https://github.com/db9979/wibosim/pkgs/container/wibosim)"
  exit 0
fi

TAG="$1"
touch .env
if grep -q '^WIBOSIM_TAG=' .env; then sed -i "s/^WIBOSIM_TAG=.*/WIBOSIM_TAG=$TAG/" .env; else echo "WIBOSIM_TAG=$TAG" >> .env; fi
export WIBOSIM_TAG="$TAG"
docker compose pull wibosim
docker compose up -d wibosim
echo "✅ WiBoSim läuft jetzt mit $IMAGE:$TAG"
