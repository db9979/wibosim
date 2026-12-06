# Infomonitor-Firmware (Platzhalter)

Hier legt die CI beim Bau des Docker-Images die Firmware für den Web-Flasher und das OTA-Update ab
(`manifest.json`, `wibosim-x3-<version>-full.bin`, `wibosim-x3-<version>-ota.bin`). Im Repository liegt
nur diese Datei.

Eigene Builds gehören nicht hierher, sondern nach `<DATA_DIR>/firmware/xteink-x3/` (wird zuerst gesucht)
oder in den Ordner aus `FIRMWARE_DIR`. Anleitung: `docs/INFOMONITOR.md`.
