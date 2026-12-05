# shellcheck shell=bash
# Gemeinsame Bausteine für scripts/auto-update.sh und scripts/rollback.sh (Team Betrieb 2).
# Wird mit „. scripts/lib-update.sh“ eingebunden; vorher muss DIR (Projektordner) gesetzt sein.
#
# Verbindung zum laufenden Spiel: Die Endpunkte /api/ops/* nehmen nur Anfragen aus dem Container selbst an. Darum ruft
# das Skript sie mit „docker exec wibosim wget … http://127.0.0.1:8086/…“ auf. Alternativ (ohne docker exec):
# OPS_TOKEN=<mindestens 16 Zeichen> in .env setzen – dann geht es per curl über den Port des Hosts.

IMAGE=${WIBOSIM_IMAGE:-ghcr.io/db9979/wibosim}
SVC=${WIBOSIM_SERVICE:-wibosim}
HOST_PORT=${WIBOSIM_PORT:-8086}
LOG=${LOG:-$DIR/autoupdate.log}

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

# Wert aus .env (Anführungszeichen, Leerzeichen und Windows-Zeilenenden entfernt)
envval() { grep -E "^$1=" "$DIR/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"' \r" || true; }

# Sperre gegen Doppelstart (auto-update.sh und rollback.sh teilen sie sich). Ohne flock: Sperrordner.
lock_or_exit() {
  local lock="$DIR/.autoupdate.lock"
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$lock"
    flock -n 9 || { [ "${1:-}" = "laut" ] && echo "Ein Update läuft gerade – bitte in ein paar Minuten erneut versuchen." >&2; exit "${2:-0}"; }
  else
    # Sperrordner älter als eine Stunde: Rest eines abgebrochenen Laufs
    if [ -d "$lock.d" ] && [ -n "$(find "$lock.d" -maxdepth 0 -mmin +60 2>/dev/null)" ]; then rmdir "$lock.d" 2>/dev/null || true; fi
    mkdir "$lock.d" 2>/dev/null || { [ "${1:-}" = "laut" ] && echo "Ein Update läuft gerade – bitte in ein paar Minuten erneut versuchen." >&2; exit "${2:-0}"; }
    trap 'rmdir "$DIR/.autoupdate.lock.d" 2>/dev/null || true' EXIT
  fi
}

# POST an /api/ops/<pfad> des laufenden Spiels; Antwort (JSON) auf stdout. Fehler (nicht erreichbar, alte Version
# ohne Endpunkt): Rückgabewert ≠ 0 und keine Ausgabe.
ops() {
  local path=$1 body=${2:-'{}'} tok
  tok=$(envval OPS_TOKEN)
  if [ -n "$tok" ]; then
    curl -fsS -m 20 -H "x-ops-token: $tok" -H 'content-type: application/json' -d "$body" "http://127.0.0.1:$HOST_PORT$path" 2>/dev/null
  else
    docker exec "$SVC" wget -qO- -T 20 --header 'Content-Type: application/json' --post-data "$body" "http://127.0.0.1:8086$path" 2>/dev/null
  fi
}

# Einfaches Feld aus einer flachen JSON-Antwort: jget '<json>' ok → true
jget() { printf '%s' "$1" | sed -nE "s/.*\"$2\":(\"[^\"]*\"|[^,}]*).*/\\1/p" | head -n1 | sed -E 's/^"//; s/"$//'; }

# Text als JSON-Zeichenkette (ohne Anführungszeichen und Steuerzeichen)
jstr() { printf '%s' "$1" | tr -d '"\\\000-\037' | cut -c1-280; }

# Rückmeldung an das Spiel (Protokoll im Admin, bei Zurücksetzen Ausfall-Meldung); Fehler sind egal
report() { ops /api/ops/report "{\"event\":\"$1\",\"text\":\"$(jstr "$2")\"}" >/dev/null 2>&1 || true; }

# Build (Git-Commit) eines Images bzw. Containers: Umgebungsvariable WIBOSIM_VERSION aus dem Dockerfile
img_build() { docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$1" 2>/dev/null | sed -n 's/^WIBOSIM_VERSION=//p' | head -n1 || true; }
ctr_build() { docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$SVC" 2>/dev/null | sed -n 's/^WIBOSIM_VERSION=//p' | head -n1 || true; }
ctr_running() { [ "$(docker inspect --format '{{.State.Running}}' "$SVC" 2>/dev/null || true)" = "true" ]; }

healthy() { curl -fsS -m 5 "http://127.0.0.1:$HOST_PORT/healthz" >/dev/null 2>&1; }

# Warten, bis der Container mit Image $1 (leer = egal) gesund meldet; höchstens $2 Sekunden
wait_healthy() {
  local want=$1 secs=${2:-120} i=0 run
  while [ "$i" -lt "$secs" ]; do
    sleep 2; i=$((i + 2))
    run=$(docker inspect --format '{{.Image}}' "$SVC" 2>/dev/null || true)
    if { [ -z "$want" ] || [ "$run" = "$want" ]; } && healthy; then return 0; fi
  done
  return 1
}

# Konsistente Sicherung vor dem Update; gibt den Dateinamen aus.
#  1. über das Spiel (schreibt zuerst den Spielstand, dann VACUUM INTO, eigene Rotation)
#  2. Rückfall (älteres Spiel ohne Endpunkt): VACUUM INTO mit node:sqlite direkt im Container – auch bei laufendem WAL
#     konsistent, weil SQLite selbst liest (kein Dateikopieren)
backup_before() {
  local r name
  r=$(ops /api/ops/prepare '{}' || true)
  name=$(jget "$r" backup)
  if [ -n "$name" ]; then echo "$name"; return 0; fi
  name="wibosim-vor-update-$(date -u +%Y-%m-%d-%H-%M).db"
  # shellcheck disable=SC2016
  if docker exec "$SVC" node -e 'const {DatabaseSync}=require("node:sqlite");const d=process.env.DATA_DIR||"/data";const db=new DatabaseSync(d+"/wibosim.db");db.exec("VACUUM INTO \x27"+d+"/backups/"+process.argv[1]+"\x27");db.close()' "$name" >/dev/null 2>&1; then
    echo "$name"; return 0
  fi
  return 1
}

# Sicherung $1 (Dateiname unter /data/backups) als Spielstand einsetzen; Image-Tag $2 (Standard latest).
# Der bisherige Stand bleibt als wibosim.db.vor-restore-<Zeit> (samt -wal/-shm) liegen.
restore_backup() {
  local file=$1 tag=${2:-latest}
  case "$file" in *[!A-Za-z0-9._-]*|"") log "Ungültiger Dateiname: $file"; return 1 ;; esac
  WIBOSIM_TAG=$tag docker compose stop "$SVC" >>"$LOG" 2>&1 || true
  WIBOSIM_TAG=$tag docker compose run --rm --no-deps --entrypoint sh "$SVC" -c \
    "test -f /data/backups/$file || exit 3; T=\$(date +%s); for x in '' -wal -shm; do [ -f /data/wibosim.db\$x ] && cp /data/wibosim.db\$x /data/wibosim.db.vor-restore-\$T\$x; done; rm -f /data/wibosim.db-wal /data/wibosim.db-shm; cp /data/backups/$file /data/wibosim.db" >>"$LOG" 2>&1 || { log "Zurückspielen von $file fehlgeschlagen"; WIBOSIM_TAG=$tag docker compose up -d --no-build "$SVC" >>"$LOG" 2>&1 || true; return 1; }
  WIBOSIM_TAG=$tag docker compose up -d --no-build "$SVC" >>"$LOG" 2>&1
}

# Zurück auf das Image vor dem letzten Update (Tag „vorher“); $1 = code | data (zusätzlich Spielstand von vor dem Update)
rollback_prev() {
  local mode=${1:-code} prev cur bk latest
  prev=$(docker image inspect --format '{{.Id}}' "$IMAGE:vorher" 2>/dev/null || true)
  cur=$(docker inspect --format '{{.Image}}' "$SVC" 2>/dev/null || true)
  if [ -z "$prev" ]; then log "Zurücksetzen nicht möglich: keine vorige Version ($IMAGE:vorher) vorhanden"; report failed "Zurücksetzen nicht möglich: keine vorige Version auf dem Pi."; return 1; fi
  bk=$(cat "$DIR/.autoupdate-backup" 2>/dev/null || true)
  if [ "$mode" = data ] && [ -z "$bk" ]; then log "Keine Sicherung vom letzten Update bekannt – setze nur das Programm zurück"; mode=code; fi
  # die jetzige Version nicht gleich wieder automatisch einspielen
  latest=$(docker image inspect --format '{{.Id}}' "$IMAGE:latest" 2>/dev/null || true)
  [ -n "$latest" ] && [ "$latest" != "$prev" ] && echo "$latest" > "$DIR/.autoupdate-skip"
  if [ "$mode" = data ]; then
    log "Zurücksetzen: vorige Version und Spielstand aus $bk …"
    restore_backup "$bk" vorher || return 1
  else
    if [ "$prev" = "$cur" ]; then log "Die vorige Version läuft bereits."; report info "Zurücksetzen: die vorige Version läuft bereits."; return 0; fi
    log "Zurücksetzen auf die vorige Version …"
    WIBOSIM_TAG=vorher docker compose up -d --no-build "$SVC" >>"$LOG" 2>&1 || true
  fi
  if wait_healthy "$prev" "${HEALTH_SEC:-120}"; then
    log "Vorige Version läuft wieder$([ "$mode" = data ] && echo " (Spielstand aus $bk)")."
    report info "Auf Wunsch zurückgesetzt: vorige Version läuft$([ "$mode" = data ] && echo ", Spielstand aus $bk")."
    return 0
  fi
  log "Vorige Version meldet sich nicht gesund – bitte prüfen: docker compose logs --tail 200"
  return 1
}
