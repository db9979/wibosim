#!/usr/bin/env bash
# Rollback auf eine frühere Version des Images.
#   scripts/rollback.sh              → listet lokal vorhandene Versionen und die Sicherungen vor Updates
#   scripts/rollback.sh --vorher     → zurück auf die Version vor dem letzten automatischen Update (mit Rückfrage)
#   scripts/rollback.sh --vorher --mit-daten
#                                    → dazu den Spielstand von unmittelbar vor diesem Update zurückspielen
#                                      (alles, was seitdem gespielt wurde, geht verloren – Rückfrage)
#   scripts/rollback.sh sha-abc1234  → startet genau diese Version (wird in .env als WIBOSIM_TAG gemerkt, d. h. ohne
#                                      automatisches Update, bis „scripts/rollback.sh latest“)
#   scripts/rollback.sh latest       → zurück auf die neueste Version
# Spielstand: SQLite im Volume, tägliche Sicherungen unter /data/backups (7 Generationen) und Sicherungen vor Updates.
#   Sicherung zurückspielen:  scripts/rollback.sh --restore wibosim-2026-12-03.db
# Option -y: ohne Rückfrage (für Skripte).
# Dasselbe geht im Admin-Menü (Protokoll → Update): „Zurücksetzen …“ – das nächste Update-Skript erledigt es.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=$(pwd)
# shellcheck source=scripts/lib-update.sh
. "$DIR/scripts/lib-update.sh"

YES=0; DATA=0; ARGS=()
for a in "$@"; do
  case "$a" in
    -y|--yes) YES=1 ;;
    --mit-daten) DATA=1 ;;
    *) ARGS+=("$a") ;;
  esac
done
set -- "${ARGS[@]+"${ARGS[@]}"}"

confirm() {
  [ "$YES" = 1 ] && return 0
  if [ ! -t 0 ]; then echo "Abgebrochen: Rückfrage nicht möglich (kein Terminal). Mit -y ohne Rückfrage." >&2; exit 1; fi
  local r
  read -r -p "$1 Zum Bestätigen „ja“ eintippen: " r
  [ "$r" = ja ] || { echo "Abgebrochen."; exit 1; }
}

if [ "${1:-}" = "--restore" ]; then
  FILE="${2:?Dateiname der Sicherung angeben (siehe: scripts/rollback.sh ohne Angabe)}"
  [[ "$FILE" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Ungültiger Dateiname: $FILE"; exit 1; }
  confirm "Spielstand aus $FILE zurückspielen? Alles, was danach gespielt wurde, geht verloren (der jetzige Stand bleibt als wibosim.db.vor-restore-… im Volume)."
  lock_or_exit laut 1
  echo ">> Stoppe Spiel und spiele Sicherung $FILE zurück …"
  TAGNOW=$(envval WIBOSIM_TAG)
  restore_backup "$FILE" "${TAGNOW:-latest}" || exit 1
  echo "✅ Sicherung zurückgespielt."
  exit 0
fi

if [ "${1:-}" = "--vorher" ]; then
  docker image inspect "$IMAGE:vorher" >/dev/null 2>&1 || { echo "Keine vorige Version vorhanden ($IMAGE:vorher entsteht beim automatischen Update)."; exit 1; }
  BK=$(cat .autoupdate-backup 2>/dev/null || true)
  if [ "$DATA" = 1 ]; then
    [ -n "$BK" ] || { echo "Keine Sicherung vom letzten Update bekannt (.autoupdate-backup fehlt)."; exit 1; }
    confirm "Zurück auf die vorige Version UND Spielstand aus $BK (unmittelbar vor dem letzten Update)? Alles seitdem Gespielte geht verloren."
  else
    confirm "Zurück auf die Version vor dem letzten Update (Spielstand bleibt)?"
  fi
  lock_or_exit laut 1
  HEALTH_SEC=$(envval AUTOUPDATE_HEALTH_SEC); case "${HEALTH_SEC:-x}" in *[!0-9]*) HEALTH_SEC=120 ;; esac
  if rollback_prev "$([ "$DATA" = 1 ] && echo data || echo code)"; then
    echo "✅ Vorige Version läuft. Die neuere wird nicht automatisch wieder eingespielt (erst die nächste neue Version)."
    exit 0
  fi
  exit 1
fi

if [ -z "${1:-}" ]; then
  echo "Lokal vorhandene Versionen:"
  docker image ls "$IMAGE" --format '  {{.Tag}}\t{{.CreatedSince}}'
  [ -f .last-version ] && echo "Vor dem letzten Update lief: $(cat .last-version)   →  scripts/rollback.sh --vorher   (oder scripts/rollback.sh $(cat .last-version))"
  echo "Sicherungen vor Updates (neueste zuerst):"
  docker compose exec -T "$SVC" sh -c 'ls -1t /data/backups 2>/dev/null | grep vor-update' 2>/dev/null | sed 's/^/  /' || echo "  (nicht lesbar – läuft das Spiel?)"
  echo "Aufruf: scripts/rollback.sh <tag>   (z. B. sha-abc1234 – Tags auf https://github.com/db9979/wibosim/pkgs/container/wibosim)"
  exit 0
fi

TAG="$1"
[[ "$TAG" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Ungültiger Tag: $TAG"; exit 1; }
confirm "WiBoSim auf $IMAGE:$TAG umstellen?"
lock_or_exit laut 1
touch .env
if grep -q '^WIBOSIM_TAG=' .env; then sed -i "s/^WIBOSIM_TAG=.*/WIBOSIM_TAG=$TAG/" .env; else echo "WIBOSIM_TAG=$TAG" >> .env; fi
export WIBOSIM_TAG="$TAG"
# Nur lokal vorhandene Tags (z. B. „vorher“ vom automatischen Update) gibt es nicht in der Registry
docker compose pull wibosim || echo ">> Nicht aus der Registry ladbar – verwende das lokale Image $IMAGE:$TAG"
docker compose up -d --no-build wibosim
echo "✅ WiBoSim läuft jetzt mit $IMAGE:$TAG"
