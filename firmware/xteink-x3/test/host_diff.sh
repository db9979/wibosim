#!/bin/sh
# Bänder und Zeichenart der Firmware (src/diff.cpp, ab 1.7.0) auf dem Rechner prüfen.
# Aufruf aus firmware/xteink-x3:  sh test/host_diff.sh   (braucht nur g++)
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
g++ -std=c++17 -O2 -Wall -Wextra -o "$tmp/host_diff" "$here/test/host_diff.cpp" "$here/src/diff.cpp"
"$tmp/host_diff"
