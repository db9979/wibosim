# PlatformIO-Nachschritt: legt nach dem Bauen dist/<env>/ an (x3 bzw. x3-gray) – das, was der Server für Web-Flasher und OTA braucht:
#   dist/<env>/wibosim-x3-<version>-full.bin   Bootloader + Partitionen + boot_app0 + App, ab Adresse 0 (Web-Flasher)
#   dist/<env>/wibosim-x3-<version>-ota.bin    nur die App (OTA-Update)
#   dist/<env>/manifest.json                Version, Größen, SHA-256 (Format: server/src/eink/firmware.js)
# Der Inhalt von dist/<env>/ gehört auf dem Server nach <DATA_DIR>/firmware/xteink-x3/ (oder FIRMWARE_DIR).
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess

Import("env")  # noqa: F821  (von PlatformIO bereitgestellt)


def _version():
    for flag in env.get("CPPDEFINES", []):  # noqa: F821
        if isinstance(flag, (list, tuple)) and flag[0] == "WIBO_FW_VERSION":
            return str(flag[1]).strip('\\"')
    return "0.0.0"


def _digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def pack(source, target, env):
    version = _version()
    if not re.fullmatch(r"\d{1,3}\.\d{1,3}\.\d{1,3}", version):
        raise SystemExit(f"Ungültige Firmwareversion: {version}")
    build = env.subst("$BUILD_DIR")
    app = os.path.join(build, env.subst("${PROGNAME}.bin"))
    dist = os.path.join(env.subst("$PROJECT_DIR"), "dist", env.subst("$PIOENV"))
    os.makedirs(dist, exist_ok=True)
    for old in os.listdir(dist):
        if old.endswith(".bin") or old == "manifest.json":
            os.remove(os.path.join(dist, old))
    full = os.path.join(dist, f"wibosim-x3-{version}-full.bin")
    ota = os.path.join(dist, f"wibosim-x3-{version}-ota.bin")
    shutil.copyfile(app, ota)

    parts = []
    for offset, path in env.get("FLASH_EXTRA_IMAGES", []):
        parts += [env.subst(offset), env.subst(path)]
    parts += [env.subst("$ESP32_APP_OFFSET") or "0x10000", app]
    esptool = os.path.join(env.PioPlatform().get_package_dir("tool-esptoolpy"), "esptool.py")
    flash_size = env.BoardConfig().get("upload.flash_size", "4MB")
    cmd = [env.subst("$PYTHONEXE"), esptool, "--chip", "esp32c3", "merge_bin", "-o", full,
           "--flash_mode", "dio", "--flash_freq", "80m", "--flash_size", flash_size] + parts
    subprocess.run(cmd, check=True)

    manifest = {
        "name": "WiBoSim Infomonitor (Xteink X3)",
        "version": version,
        "chip": "ESP32-C3",
        "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "full": {"file": os.path.basename(full), "size": os.path.getsize(full), "sha256": _digest(full), "offset": 0},
        "ota": {"file": os.path.basename(ota), "size": os.path.getsize(ota), "sha256": _digest(ota)},
    }
    with open(os.path.join(dist, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    print(f"[pack] {dist} geschrieben: {manifest['full']['file']} ({manifest['full']['size']} Byte), {manifest['ota']['file']}")


env.AddPostAction("$BUILD_DIR/${PROGNAME}.bin", pack)  # noqa: F821
