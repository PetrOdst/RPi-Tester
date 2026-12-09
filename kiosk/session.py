"""Start labwc with touch calibration matching the kiosk display rotation."""
import os
from pathlib import Path
from xml.etree import ElementTree

CONFIG_DIR = Path("/etc/rpi-tester")
MATRICES = {
    "90": "0 -1 1 1 0 0",
    "180": "-1 0 1 0 -1 1",
    "270": "0 1 0 -1 0 1",
}


def touch_config(template, rotation):
    config = ElementTree.parse(template)
    matrix = MATRICES.get(rotation)
    if matrix is not None:
        libinput = ElementTree.SubElement(config.getroot(), "libinput")
        touch = ElementTree.SubElement(libinput, "device", category="touch")
        ElementTree.SubElement(touch, "calibrationMatrix").text = matrix
    return config


def main():
    rotation_file = CONFIG_DIR / "rotation"
    rotation = rotation_file.read_text().strip() if rotation_file.exists() else "270"
    runtime = Path(os.environ["XDG_RUNTIME_DIR"]) / "rpi-tester"
    runtime.mkdir(mode=0o700, exist_ok=True)
    config_path = runtime / "rc.xml"
    touch_config(CONFIG_DIR / "rc.xml", rotation).write(config_path, encoding="utf-8")
    os.execvp("labwc", ["labwc", "-C", str(CONFIG_DIR), "-c", str(config_path)])


if __name__ == "__main__":
    main()
