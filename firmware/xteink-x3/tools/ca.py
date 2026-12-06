#!/usr/bin/env python3
"""Eigenes Stammzertifikat (PEM) in die Firmware übernehmen: schreibt src/ca_local.h.

Beispiel (Caddy mit „tls internal“ auf dem Pi):
  docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./root.crt
  python3 tools/ca.py root.crt
  pio run
"""
import pathlib
import sys

if len(sys.argv) != 2:
    sys.exit("Aufruf: python3 tools/ca.py <stammzertifikat.pem>")
pem = pathlib.Path(sys.argv[1]).read_text(encoding="ascii").strip()
if "-----BEGIN CERTIFICATE-----" not in pem or "PRIVATE KEY" in pem:
    sys.exit("Das ist kein Zertifikat im PEM-Format (oder enthält einen privaten Schlüssel).")
lines = "\n".join('    "%s\\n"' % line for line in pem.splitlines())
out = pathlib.Path(__file__).resolve().parent.parent / "src" / "ca_local.h"
out.write_text(
    "// Erzeugt von tools/ca.py – eigenes Stammzertifikat (nicht ins Repository einchecken)\n"
    "#pragma once\n#define WIBO_CA_PEM kLocalRoot\n"
    "static const char kLocalRoot[] =\n" + lines + ";\n",
    encoding="ascii",
)
print(f"{out} geschrieben")
