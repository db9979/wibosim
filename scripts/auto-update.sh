#!/usr/bin/env bash
# Automatisches Update: holt das neueste Image (von GitHub gebaut) und startet WiBoSim neu, wenn es sich geändert hat.
# Wird von scripts/install-autoupdate.sh alle 5 Minuten per systemd-Timer (oder cron) aufgerufen; kann auch von Hand laufen.
#
# Sicherheitsnetz:
#  - Läuft nie doppelt (Sperrdatei).
#  - Ist in .env eine feste Version gesetzt (WIBOSIM_TAG=sha-…, z. B. nach scripts/rollback.sh), wird nicht aktualisiert.
#  - Optionales Zeitfenster: AUTOUPDATE_WINDOW=03-05 in .env → nur zwischen 3 und 5 Uhr aktualisieren.
#  - Wird die neue Version nicht gesund, geht es automatisch auf die vorige zurück; die kaputte wird übersprungen.
# Protokoll: autoupdate.log im Projektordner.
#
# Der ganze Ablauf steht in { … }: Bash liest so das Skript vollständig ein, bevor es losläuft –
# „git pull“ unten darf diese Datei also gefahrlos ersetzen.
{
set -uo pipefail
cd "$(dirname "$0")/.."
DIR=$(pwd)
LOG="$DIR/autoupdate.log"
IMAGE=ghcr.io/db9979/wibosim
log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

exec 9>"$DIR/.autoupdate.lock"
flock -n 9 || exit 0

# .env lesen (nur die Schalter, die hier gebraucht werden)
# (Anführungszeichen, Leerzeichen und Windows-Zeilenenden entfernen: „latest\r“ wäre sonst eine feste Version)
envval() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"' \r" || true; }
TAG=$(envval WIBOSIM_TAG)
WINDOW=$(envval AUTOUPDATE_WINDOW)
if [ -n "$TAG" ] && [ "$TAG" != "latest" ]; then exit 0; fi
if [ -n "$WINDOW" ]; then
  # Nur „HH-HH“ (z. B. 03-05 oder 22-02 über Mitternacht). Ein ungültiges Fenster darf nicht „jederzeit“ bedeuten.
  if ! [[ "$WINDOW" =~ ^[0-9]{1,2}-[0-9]{1,2}$ ]] || [ $((10#${WINDOW%-*})) -gt 23 ] || [ $((10#${WINDOW#*-})) -gt 24 ] || [ $((10#${WINDOW%-*})) -eq $((10#${WINDOW#*-})) ]; then
    echo "AUTOUPDATE_WINDOW=$WINDOW ist ungültig (erwartet z. B. 03-05) – kein Update" >&2
    exit 0
  fi
  FROM=${WINDOW%-*}; TO=${WINDOW#*-}; H=$((10#$(date +%H)))
  if [ $((10#$FROM)) -le $((10#$TO)) ]; then { [ "$H" -ge $((10#$FROM)) ] && [ "$H" -lt $((10#$TO)) ]; } || exit 0
  else { [ "$H" -ge $((10#$FROM)) ] || [ "$H" -lt $((10#$TO)) ]; } || exit 0; fi
fi

# Repo (docker-compose.yml, Skripte) aktuell halten – Fehler sind nicht schlimm
git pull --ff-only -q >/dev/null 2>&1 || true

docker compose pull -q wibosim >/dev/null 2>&1 || { log "Image konnte nicht geladen werden (offline?)"; exit 0; }
NEW=$(docker image inspect --format '{{.Id}}' "$IMAGE:latest" 2>/dev/null || true)
CUR=$(docker inspect --format '{{.Image}}' wibosim 2>/dev/null || true)
[ -z "$NEW" ] && exit 0
[ "$NEW" = "$CUR" ] && exit 0
if [ -f .autoupdate-skip ] && [ "$(cat .autoupdate-skip)" = "$NEW" ]; then exit 0; fi

# Läuft gerade „Börse neu aufsetzen“ (Simulation, Vorschau oder Übernahme) oder liegt .autoupdate-pause im
# Projektordner, wird das Update verschoben – ein Neustart würde die laufende Simulation abbrechen.
if [ -f .autoupdate-pause ]; then exit 0; fi
if curl -fsS --max-time 5 http://127.0.0.1:8086/api/health 2>/dev/null | grep -q '"busy":"'; then
  [ -f .autoupdate-busy ] || log "Update verschoben: Börse wird gerade neu aufgesetzt"
  touch .autoupdate-busy
  exit 0
fi
rm -f .autoupdate-busy

NEWVER=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$IMAGE:latest" 2>/dev/null | cut -c1-7)
PREVVER=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' wibosim 2>/dev/null || true)
# als Image-Tag merken („sha-abc1234“, wie in der Registry), damit scripts/rollback.sh ihn direkt nutzen kann
case "$PREVVER" in ""|dev) ;; *) echo "sha-${PREVVER:0:7}" > .last-version ;; esac
[ -n "$CUR" ] && docker tag "$CUR" "$IMAGE:vorher" 2>/dev/null
log "Update auf ${NEWVER:-neu} (vorher ${PREVVER:0:7}) …"
docker compose up -d wibosim >>"$LOG" 2>&1

for i in $(seq 1 45); do
  sleep 2
  # gesund UND wirklich die neue Version (sonst antwortet womöglich noch der alte Container)
  RUN=$(docker inspect --format '{{.Image}}' wibosim 2>/dev/null || true)
  if [ "$RUN" = "$NEW" ] && curl -fsS http://127.0.0.1:8086/api/health >/dev/null 2>&1; then
    log "✅ Update erfolgreich – WiBoSim läuft mit ${NEWVER:-neuer Version}"
    rm -f .autoupdate-skip
    docker image prune -f >/dev/null 2>&1
    exit 0
  fi
done

log "⚠️  Neue Version wird nicht gesund – zurück auf die vorige"
echo "$NEW" > .autoupdate-skip
if [ -n "$CUR" ]; then
  WIBOSIM_TAG=vorher docker compose up -d --no-build wibosim >>"$LOG" 2>&1
  log "Vorige Version wieder gestartet. Logs der kaputten Version: docker compose logs --tail 200"
fi
exit 1
}
