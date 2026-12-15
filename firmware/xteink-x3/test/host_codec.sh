#!/bin/sh
# Entpacken und Differenzbilder der Firmware (src/codec.cpp) auf dem Rechner gegen Beispieldaten des Servers prüfen.
# Aufruf aus firmware/xteink-x3:  sh test/host_codec.sh
# Braucht g++ und Node (server/node_modules installiert). Legt alles in einem temporären Ordner ab.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(cd "$here/../../server" && node scripts/einkgroessen.mjs --out "$tmp/daten" > "$tmp/groessen.txt" 2>/dev/null)
tail -n 2 "$tmp/groessen.txt"
g++ -std=c++17 -O2 -Wall -Wextra -o "$tmp/host_codec" "$here/test/host_codec.cpp" "$here/src/codec.cpp"
"$tmp/host_codec" "$tmp/daten"
