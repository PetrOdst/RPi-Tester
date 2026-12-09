"""Update Raspberry Pi firmware configuration."""
import argparse
import os
import re
import shutil
import stat
import tempfile
from pathlib import Path

KMS = "vc4-kms-v3d"
PANEL = "vc4-kms-dsi-waveshare-panel"


def firmware_config(original, port):
    section = "all"
    overlays = []
    autodetect = None
    for line in original.splitlines():
        content = line.partition("#")[0].strip()
        if content.startswith("[") and content.endswith("]"):
            section = content[1:-1].lower()
        setting = re.fullmatch(r"display_auto_detect\s*=\s*([01])", content)
        if setting and section in {"all", "pi5"}:
            autodetect = setting[1]
        match = re.fullmatch(r"dtoverlay\s*=\s*(\S+)", content)
        if match:
            name, *options = match[1].split(",")
            overlays.append((section, name, set(options)))


    panels = [(scope, options) for scope, name, options in overlays if name == PANEL and scope != "none"]
    if any("11_9_inch" not in options or ("dsi0" in options) != (port == "dsi0")
           for _, options in panels):
        raise ValueError(f"Waveshare overlay conflicts with {port.upper()}. Check config.txt before retrying.")

    lines = []
    if autodetect != "0":
        lines.append("display_auto_detect=0")
    applicable = {"all", "pi5"}
    if not any(scope in applicable and name == KMS for scope, name, _ in overlays):
        lines.append(f"dtoverlay={KMS}")
    if not any(scope in applicable for scope, _ in panels):
        if panels:
            raise ValueError("Waveshare overlay is in a conditional section. Check config.txt before retrying.")
        suffix = ",dsi0" if port == "dsi0" else ""
        lines.append(f"dtoverlay={PANEL},11_9_inch{suffix}")
    if not lines:
        return original
    return original.rstrip("\n") + "\n\n[all]\n# RPi Tester – Waveshare 11.9 DSI\n" + "\n".join(lines) + "\n"


def write_config(path, original, updated):
    if updated == original:
        return
    backup = path.with_name(path.name + ".before-rpi-tester")
    if not backup.exists():
        shutil.copyfile(path, backup)
    fd, filename = tempfile.mkstemp(dir=path.parent, prefix=".ai-voice-")
    temporary = Path(filename)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            file.write(updated)
        temporary.chmod(stat.S_IMODE(path.stat().st_mode))
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("firmware", type=Path)
    parser.add_argument("port", choices=("dsi0", "dsi1"))
    args = parser.parse_args()
    try:
        firmware = args.firmware.read_text()
        updated = firmware_config(firmware, args.port)
        write_config(args.firmware, firmware, updated)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
