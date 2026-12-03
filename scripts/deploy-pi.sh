#!/usr/bin/env bash
# Deployment auf dem Raspberry Pi (192.168.178.21).
# Einmalig auf dem Pi ausführen:  curl -fsSL https://raw.githubusercontent.com/db9979/wibosim/main/scripts/deploy-pi.sh | bash
# Danach für Updates einfach erneut ausführen.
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

echo ">> Baue und starte Container …"
docker compose up -d --build
docker image prune -f >/dev/null

IP=$(hostname -I | awk '{print $1}')
echo
echo "✅ WiBoSim läuft:  http://${IP}:8080"
echo "   Admin-Menü:     http://${IP}:8080/admin  (erster registrierter Spieler ist Admin)"
echo "   Logs:           docker compose logs -f"
