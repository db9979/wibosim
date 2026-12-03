#!/usr/bin/env bash
# Deployment auf dem Raspberry Pi (192.168.178.21).
# Einmalig auf dem Pi ausführen:  curl -fsSL https://raw.githubusercontent.com/db9979/wibosim/main/scripts/deploy-pi.sh | bash
# Danach für Updates einfach erneut ausführen (oder: cd ~/wibosim && docker compose pull && docker compose up -d).
# Mit automatischem Update (alle 5 Minuten neue Version von GitHub holen):  AUTOUPDATE=1 scripts/deploy-pi.sh
#   (oder später: scripts/install-autoupdate.sh)
set -euo pipefail
REPO="${REPO:-https://github.com/db9979/wibosim.git}"
DIR="${DIR:-$HOME/wibosim}"

if ! command -v docker >/dev/null; then
  echo ">> Docker wird installiert …"
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker "$USER"
  echo ">> Docker installiert. Bitte einmal ab- und wieder anmelden und das Skript erneut starten."
  exit 0
fi

if [ -d "$DIR/.git" ]; then
  echo ">> Aktualisiere $DIR"; git -C "$DIR" pull --ff-only
else
  echo ">> Klone nach $DIR"; git clone "$REPO" "$DIR"
fi
cd "$DIR"
[ -f .env ] || cp .env.example .env

# Vor dem Update: Version merken (für scripts/rollback.sh)
PREV=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' wibosim 2>/dev/null || true)
case "$PREV" in ""|dev) ;; *) echo "sha-${PREV:0:7}" > .last-version ;; esac   # als Image-Tag (sha-abc1234)

echo ">> Hole fertiges Image (amd64/arm64) …"
if docker compose pull wibosim 2>/dev/null; then
  docker compose up -d
else
  echo ">> Kein fertiges Image erreichbar – baue lokal (dauert auf dem Pi einige Minuten) …"
  docker compose up -d --build
fi
docker image prune -f >/dev/null

echo ">> Warte auf den Gesundheitscheck …"
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8086/api/health >/dev/null 2>&1; then OK=1; break; fi
  sleep 2
done
IP=$(hostname -I | awk '{print $1}')
echo
if [ "${OK:-0}" = 1 ]; then
  echo "✅ WiBoSim läuft:  http://${IP}:8086"
else
  echo "⚠️  Gesundheitscheck noch nicht erfolgreich – Logs prüfen: docker compose logs --tail 100"
fi
echo "   Admin-Menü:     http://${IP}:8086/admin"
echo "   Admin einrichten: Einrichtungscode steht im Log →  docker compose logs wibosim | grep Einrichtungscode"
echo "   Zurück auf die vorige Version:  scripts/rollback.sh"
if [ "${AUTOUPDATE:-0}" = 1 ]; then
  scripts/install-autoupdate.sh
elif ! systemctl is-enabled wibosim-update.timer >/dev/null 2>&1 && ! crontab -l 2>/dev/null | grep -q auto-update.sh; then
  echo "   Automatische Updates einschalten:  scripts/install-autoupdate.sh"
fi
