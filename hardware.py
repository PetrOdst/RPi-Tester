"""Read-only hardware discovery, input diagnostics and calibration."""
import csv
import json
import math
import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import RLock

USB = Path("/sys/bus/usb/devices")
IIO = Path("/sys/bus/iio/devices")
ADC_CHANNEL = re.compile(r"iio:device[0-9]+/in_voltage[0-9]+(?:-voltage[0-9]+)?_raw")
GPIO_CHIP = re.compile(r"gpiochip[0-9]+")


def read(path):
    try:
        return path.read_text(errors="replace").strip()
    except OSError:
        return ""


def phidgets(root=USB):
    devices = []
    for path in sorted(root.glob("*")):
        if read(path / "idVendor").lower() != "06c2":
            continue
        device = {key: read(path / filename) for key, filename in (
            ("serial", "serial"), ("name", "product"), ("pid", "idProduct"),
        )} | {"port": path.name}
        device["key"] = device["serial"] or f"port:{path.name}"
        devices.append(device)
    return devices


def gpio_value(chip, line):
    try:
        value = subprocess.run(
            ["gpioget", "--numeric", "--bias=pull-up", "--chip", chip, str(line)],
            capture_output=True, text=True, timeout=1, check=True,
        ).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None
    return int(value) if value in ("0", "1") else None


def percentage(raw, zero, full):
    if raw is None or zero is None or full is None or zero == full:
        return None
    return round(max(0, min(100, 100 * (raw - zero) / (full - zero))), 1)


PROFILE_FIELDS = ("speed", "current", "acceleration")
DEFAULT_PROFILE = dict.fromkeys(PROFILE_FIELDS) | {"direction": 1}


def controller_profile(value):
    if not isinstance(value, dict):
        raise ValueError("Neplatné nastavení kontroléru.")
    result = {}
    for key in PROFILE_FIELDS:
        number = value.get(key)
        if number is not None and (type(number) not in (int, float)
                or not 0 <= number <= 1_000_000_000):
            raise ValueError("Rychlost, proud a akcelerace musí být nezáporná čísla.")
        result[key] = number
    direction = value.get("direction")
    if type(direction) is not int or direction not in (-1, 1):
        raise ValueError("Zvolte směr plus nebo minus.")
    return result | {"direction": direction}


class Hardware:
    def __init__(self, path, usb=USB, iio=IIO, gpio=gpio_value):
        self.path, self.usb, self.iio, self.gpio = path, usb, iio, gpio
        self.lock = RLock()
        self.config = json.loads(path.read_text()) if path.exists() else {}

    def _raw(self, channel):
        if not channel:
            return None
        try:
            return int(read(self.iio / channel))
        except ValueError:
            return None

    def snapshot(self):
        with self.lock:
            cfg = self.config
            controllers = cfg.get("controllers", ["", ""])
            present = phidgets(self.usb)
            limits = cfg.get("limits", [{"chip": "", "line": "", "contact": "NO"} for _ in range(2)])
            pot = {"channel": "", "ohms": None, "gpio": None, "zero": None, "full": None} | cfg.get("pot", {})
            raw = self._raw(pot["channel"])
            switches = []
            for index, limit in enumerate(limits):
                limit = {"position": "Left" if index == 0 else "Right", **limit}
                value = self.gpio(limit["chip"], limit["line"]) if limit["chip"] else None
                switches.append({**limit, "level": value, "active": None if value is None
                                 else value == (1 if limit["contact"] == "NC" else 0)})
            return {
                "devices": present, "controllers": controllers, "limits": switches,
                "profiles": cfg.get("profiles", [DEFAULT_PROFILE.copy() for _ in range(2)]),
                "channels": sorted(str(path.relative_to(self.iio))
                                   for path in self.iio.glob("iio:device*/in_voltage*_raw")
                                   if ADC_CHANNEL.fullmatch(str(path.relative_to(self.iio)))),
                "chips": sorted(path.name for path in Path("/dev").glob("gpiochip*")
                                if GPIO_CHIP.fullmatch(path.name)),
                "pot": {**pot, "raw": raw, "percent": percentage(raw, pot["zero"], pot["full"])},
            }

    def log_snapshot(self, body):
        speed, brake, stopped = (body.get(key) for key in ("speed", "brake", "stopped"))
        if (type(stopped) is not bool or any(type(v) is not int or not 0 <= v <= 100 for v in (speed, brake))
                or (stopped and (speed or brake))):
            raise ValueError("Neplatný stav ovládání.")
        with self.lock:
            state = self.snapshot()
            row = {
                "timestamp_utc": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
                "mode": "preview", "preview_stop": stopped,
                "speed_setpoint_pct": speed, "brake_setpoint_pct": brake, "motor_speed_actual": None,
                "brake_force_actual": None,
            }
            attached = {device["key"] for device in state["devices"]}
            for index, (key, profile) in enumerate(zip(state["controllers"], state["profiles"]), start=1):
                prefix = f"controller_{index}_"
                row[prefix + "assignment"] = key
                row[prefix + "usb_connected"] = key in attached if key else None
                row.update({prefix + name: profile.get(name) for name in (*PROFILE_FIELDS, "direction")})
            for index, limit in enumerate(state["limits"], start=1):
                row.update({f"limit_{index}_{name}": limit[name]
                            for name in ("chip", "line", "contact", "level", "active")})
            row.update({f"pot_{name}": state["pot"][name]
                        for name in ("channel", "gpio", "ohms", "raw", "percent", "zero", "full")})
            path = self.path.with_name("log.CSV")
            path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            path.touch(mode=0o600, exist_ok=True)
            with path.open("a", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=row)
                if stream.tell() == 0:
                    writer.writeheader()
                writer.writerow(row)
            return {"timestamp": row["timestamp_utc"]}

    def _save(self, config):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with NamedTemporaryFile("w", dir=self.path.parent, delete=False, encoding="utf-8") as file:
            staging = Path(file.name)
            try:
                json.dump(config, file)
                file.flush()
                os.fsync(file.fileno())
                staging.replace(self.path)
            finally:
                staging.unlink(missing_ok=True)
        self.config = config

    def update(self, body):
        with self.lock:
            config = dict(self.config)
            action = body.get("action")
            if action == "controllers":
                values = body.get("serials")
                if (not isinstance(values, list) or len(values) != 2 or
                        any(not isinstance(value, str) or not re.fullmatch(r"(?:[a-zA-Z0-9._-]{0,40}|port:[0-9]+-[0-9.]+)", value)
                            for value in values) or (values[0] and values[0] == values[1])):
                    raise ValueError("Vyberte dvě různá USB zařízení.")
                profiles = body.get("profiles")
                if profiles is not None:
                    if not isinstance(profiles, list) or len(profiles) != 2:
                        raise ValueError("Nastavte oba kontroléry.")
                    config["profiles"] = [controller_profile(profile) for profile in profiles]
                config["controllers"] = values
            elif action == "inputs":
                limits = body.get("limits")
                if not isinstance(limits, list) or len(limits) != 2:
                    raise ValueError("Nastavte oba koncové spínače.")
                clean = []
                for index, item in enumerate(limits):
                    if not isinstance(item, dict):
                        raise ValueError("Neplatný koncový spínač.")
                    chip, line, contact = (item.get(key) for key in ("chip", "line", "contact"))
                    position = item.get("position")
                    if (not isinstance(chip, str) or (chip and not GPIO_CHIP.fullmatch(chip)) or
                            contact not in ("NO", "NC") or
                            (position is not None and position not in ("Left", "Right")) or
                            (chip and (type(line) is not int or not 0 <= line <= 27))):
                        raise ValueError("Zvolte GPIO čip, offset 0–27 a typ kontaktu NO nebo NC.")
                    clean_item = {"chip": chip, "line": line if chip else "", "contact": contact}
                    if position is not None:
                        clean_item["position"] = position
                    clean.append(clean_item)
                if clean[0]["chip"] and (clean[0]["chip"], clean[0]["line"]) == (clean[1]["chip"], clean[1]["line"]):
                    raise ValueError("Každý spínač musí mít vlastní GPIO.")
                channel, ohms, gpio = body.get("channel"), body.get("ohms"), body.get("gpio")
                if gpio is not None and (type(gpio) is not int or not 0 <= gpio <= 27):
                    raise ValueError("GPIO potenciometru musí být v rozsahu BCM 0–27.")
                if (not isinstance(channel, str) or (channel and not ADC_CHANNEL.fullmatch(channel)) or
                        (ohms is not None and (type(ohms) not in (int, float)
                         or not math.isfinite(ohms) or not 0 < ohms <= 10_000_000))):
                    raise ValueError("Zadejte platný ADC kanál a odpor v ohmech.")
                pot = config.get("pot", {})
                config["pot"] = (pot if channel == pot.get("channel") else {}) | {"channel": channel, "ohms": ohms, "gpio": gpio}
                config["limits"] = clean
            elif action == "calibrate":
                position = body.get("position")
                if position not in ("zero", "full"):
                    raise ValueError("Neplatný bod kalibrace.")
                pot = dict(config.get("pot", {}))
                raw = self._raw(pot.get("channel"))
                if raw is None:
                    raise ValueError("ADC neposkytuje hodnotu. Nejdřív nastavte kanál.")
                if raw == pot.get("full" if position == "zero" else "zero"):
                    raise ValueError("Oba konce musí mít odlišnou hodnotu.")
                config["pot"] = pot | {position: raw}
            else:
                raise ValueError("Neznámá akce.")
            self._save(config)
            return self.snapshot()
