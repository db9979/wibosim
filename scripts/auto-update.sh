#!/usr/bin/env bash
# Automatisches Update: holt das neueste Image (von GitHub gebaut) und spielt es im Update-Fenster ein.
# Wird von scripts/install-autoupdate.sh alle 5 Minuten per systemd-Timer (oder cron) aufgerufen; kann auch von Hand laufen.
#
# Ablauf (Team Betrieb 2, Einzelheiten in docs/BETRIEB.md → „Updates: Fenster, Sicherung, Zurücksetzen“):
#  1. Neues Image holen (docker compose pull) – das passiert wie bisher sofort.
#  2. Das laufende Spiel fragen, ob jetzt eingespielt werden darf (POST /api/ops/update-ok über docker exec).
#     Das Spiel entscheidet nach den Einstellungen im Admin-Menü (Gruppe „Update-Fenster“): Fenster (Standard 03:00–05:00),
#     Börse zu und kein Battle, „sofort einspielen“, dringende Version, Knopf „Jetzt einspielen“. Spieler, die online
#     sind, bekommen vorher einen Hinweis. Ist das Spiel nicht erreichbar (oder zu alt), wird eingespielt (Rückfall).
#  3. Unmittelbar vorher: konsistente Sicherung der Datenbank (VACUUM INTO, /data/backups/wibosim-vor-update-….db).
#  4. Neu starten und bis zu N Sekunden (Admin-Einstellung, Standard 120) auf /healthz warten.
#  5. Nicht gesund: zurück auf das vorige Image; wird auch das nicht gesund, die Sicherung zurückspielen.
#     Die Spielleitung bekommt eine Ausfall-Meldung (Posteingang, E-Mail, Taby).
#  Außerdem: Hat ein Admin „Zurücksetzen“ angefordert, erledigt das der nächste Lauf.
#
# Sicherheitsnetz wie bisher:
#  - Läuft nie doppelt (Sperrdatei).
#  - Ist in .env eine feste Version gesetzt (WIBOSIM_TAG=sha-…, z. B. nach scripts/rollback.sh), wird nicht aktualisiert.
#  - .autoupdate-pause im Projektordner hält Updates an.
#  - AUTOUPDATE_WINDOW=03-05 in .env (alt, nach Uhrzeit des Pi) gilt zusätzlich; besser im Admin-Menü einstellen.
#  - AUTOUPDATE_HEALTH_SEC=… in .env überschreibt die Wartezeit auf „gesund“.
# Protokoll: autoupdate.log im Projektordner.
#
# Der ganze Ablauf steht in { … }: Bash liest so das Skript vollständig ein, bevor es losläuft –
# „git pull“ unten darf diese Datei also gefahrlos ersetzen.
{
set -eu -o pipefail
cd "$(dirname "$0")/.."
DIR=$(pwd)
# shellcheck source=scripts/lib-update.sh
. "$DIR/scripts/lib-update.sh"
lock_or_exit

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

docker compose pull -q "$SVC" >/dev/null 2>&1 || log "Image konnte nicht geladen werden (offline?)"
NEW=$(docker image inspect --format '{{.Id}}' "$IMAGE:latest" 2>/dev/null || true)
CUR=$(docker inspect --format '{{.Image}}' "$SVC" 2>/dev/null || true)

# Wartet eine neue Version? Dann Kurzinfo aus dem neuen Image (Versionsnummer, dringende Versionen), je Image einmal
PENDING=null
INFO='{}'
if [ -n "$NEW" ] && [ "$NEW" != "$CUR" ] && ! { [ -f .autoupdate-skip ] && [ "$(cat .autoupdate-skip)" = "$NEW" ]; }; then
  if [ -f .autoupdate-info ] && [ "$(head -n1 .autoupdate-info)" = "$NEW" ]; then INFO=$(sed -n 2p .autoupdate-info)
  else
    INFO=$(docker run --rm --no-healthcheck --network none --entrypoint node "$IMAGE:latest" src/updinfo.js 2>/dev/null | tail -n1 || true)
    case "$INFO" in "{"*"}") ;; *) INFO='{}' ;; esac
    printf '%s\n%s\n' "$NEW" "$INFO" > .autoupdate-info
  fi
  BUILD=$(img_build "$IMAGE:latest")
  REST=${INFO#\{}
  [ "$REST" = "}" ] && SEP='' || SEP=','
  PENDING="{\"build\":\"$(jstr "$BUILD")\",\"image\":\"$NEW\"$SEP$REST"
fi
NEWVER=$(jget "$INFO" version)
BUILD7=$(img_build "$IMAGE:latest" | cut -c1-7)

# Das Spiel fragen (Update-Fenster, Hinweis an Spieler, Admin-Anforderungen)
RESP=$(ops /api/ops/update-ok "{\"pending\":$PENDING}" || true)
OK=true; RB=''; REASON=''; HS=''
if [ -n "$RESP" ]; then OK=$(jget "$RESP" ok); RB=$(jget "$RESP" rollback); REASON=$(jget "$RESP" reason); HS=$(jget "$RESP" healthSec); fi
HEALTH_SEC=$(envval AUTOUPDATE_HEALTH_SEC)
case "${HEALTH_SEC:-x}" in *[!0-9]*) HEALTH_SEC=${HS:-120} ;; esac
case "${HEALTH_SEC:-x}" in *[!0-9]*) HEALTH_SEC=120 ;; esac

# Zurücksetzen auf Wunsch der Spielleitung (Admin-Menü → Protokoll → Update)
if [ "$RB" = code ] || [ "$RB" = data ]; then
  rollback_prev "$RB" && exit 0
  exit 1
fi

[ "$PENDING" = null ] && exit 0
if [ -f .autoupdate-pause ]; then exit 0; fi

if [ -z "$RESP" ]; then
  # Rückfall: Spiel nicht erreichbar oder eine ältere Version ohne Update-Fenster. Nur das Neuaufsetzen der Börse abwarten.
  if curl -fsS --max-time 5 "http://127.0.0.1:$HOST_PORT/api/health" 2>/dev/null | grep -q '"busy":"'; then
    [ -f .autoupdate-busy ] || log "Update verschoben: Börse wird gerade neu aufgesetzt"
    touch .autoupdate-busy
    exit 0
  fi
  rm -f .autoupdate-busy
elif [ "$OK" != true ]; then
  # einmal je Version und Grund protokollieren, nicht alle 5 Minuten
  if [ "$(cat .autoupdate-waiting 2>/dev/null || true)" != "$NEW $REASON" ]; then
    log "Neue Version ${NEWVER:-$BUILD7} wartet: ${REASON:-nicht freigegeben}"
    echo "$NEW $REASON" > .autoupdate-waiting
  fi
  exit 0
fi

PREVBUILD=$(ctr_build)
# als Image-Tag merken („sha-abc1234“, wie in der Registry), damit scripts/rollback.sh ihn direkt nutzen kann
case "$PREVBUILD" in ""|dev) ;; *) echo "sha-${PREVBUILD:0:7}" > .last-version ;; esac
[ -n "$CUR" ] && { docker tag "$CUR" "$IMAGE:vorher" 2>/dev/null || true; }

# Sicherung unmittelbar vor dem Neustart. Schlägt sie fehl, obwohl das Spiel läuft: lieber nicht aktualisieren.
BK=''
if ctr_running; then
  if BK=$(backup_before); then :
  else
    if [ "$(cat .autoupdate-bkfail 2>/dev/null || true)" != "$NEW" ]; then
      log "⚠️  Sicherung vor dem Update fehlgeschlagen – Update abgebrochen"
      report failed "Sicherung vor dem Update auf ${NEWVER:-$BUILD7} fehlgeschlagen – Update wurde nicht eingespielt. Protokoll: autoupdate.log auf dem Pi."
      echo "$NEW" > .autoupdate-bkfail
    fi
    exit 1
  fi
  echo "$BK" > .autoupdate-backup
else
  log "Spiel läuft nicht – Update ohne vorherige Sicherung"
fi
rm -f .autoupdate-bkfail .autoupdate-waiting

log "Update auf ${NEWVER:-neu} (${BUILD7:-?}, vorher ${PREVBUILD:0:7})${BK:+ · Sicherung $BK}${RESP:+ · ${REASON}} …"
docker compose up -d "$SVC" >>"$LOG" 2>&1 || log "docker compose up meldet einen Fehler"

if wait_healthy "$NEW" "$HEALTH_SEC"; then
  log "✅ Update erfolgreich – WiBoSim läuft mit ${NEWVER:-neuer Version}"
  rm -f .autoupdate-skip
  report installed "Version ${NEWVER:-$BUILD7} eingespielt${BK:+, Sicherung $BK}."
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

log "⚠️  Neue Version wird in ${HEALTH_SEC} s nicht gesund – zurück auf die vorige"
echo "$NEW" > .autoupdate-skip
if [ -z "$CUR" ]; then log "Keine vorige Version vorhanden. Logs: docker compose logs --tail 200"; exit 1; fi
WIBOSIM_TAG=vorher docker compose up -d --no-build "$SVC" >>"$LOG" 2>&1 || true
if wait_healthy "$CUR" "$HEALTH_SEC"; then
  log "Vorige Version wieder gestartet. Logs der kaputten Version: docker compose logs --tail 200"
  report rollback "Version ${NEWVER:-$BUILD7} wurde nicht gesund und ist zurückgesetzt; die vorige Version läuft wieder. Sie wird nicht erneut eingespielt."
  exit 1
fi
if [ -n "$BK" ]; then
  log "Auch die vorige Version wird nicht gesund – spiele die Sicherung $BK zurück"
  if restore_backup "$BK" vorher && wait_healthy "$CUR" "$HEALTH_SEC"; then
    log "Vorige Version läuft mit dem Spielstand von vor dem Update ($BK)"
    report restored "Version ${NEWVER:-$BUILD7} wurde nicht gesund; vorige Version und Spielstand von vor dem Update ($BK) wurden wiederhergestellt."
    exit 1
  fi
fi
log "❌ WiBoSim läuft nicht – bitte von Hand prüfen: docker compose logs --tail 200, scripts/rollback.sh"
exit 1
}
