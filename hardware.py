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
from threading import Event, RLock, Thread

try:
    from Phidget22.Devices.Stepper import Stepper, StepperControlMode
except ImportError:
    Stepper = None
    StepperControlMode = None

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


class StageMotor:
    """Small, fail-safe wrapper around Phidget 1067 controller 1."""

    def __init__(self, owner):
        self.owner = owner
        self.stepper = None
        self.direction = 0
        self.error = None
        self.monitor_stop = Event()
        self.monitor = None

    def _require_library(self):
        if Stepper is None:
            raise RuntimeError("Chybí knihovna Phidget22. Nainstalujte závislosti projektu.")

    def _attach(self, serial):
        self._require_library()
        if not isinstance(serial, str) or not serial.isdigit():
            raise ValueError("Kontrolér 1 musí mít číselné sériové číslo Phidgetu.")
        stepper = Stepper()
        stepper.setDeviceSerialNumber(int(serial))
        stepper.openWaitForAttachment(5000)
        stepper.setControlMode(StepperControlMode.RUN)
        self.stepper = stepper

    def _configure(self, serial, profile):
        if any(profile.get(name) is None for name in ("speed", "current", "acceleration")):
            raise ValueError("V Kontroléry nastavte rychlost, proud a akceleraci kontroléru 1.")
        if self.stepper is None:
            self._attach(serial)
        self.stepper.setAcceleration(float(profile["acceleration"]))
        self.stepper.setCurrentLimit(float(profile["current"]))

    def _limit_state(self, position):
        limits = self.owner.config.get("limits", [])
        for index, limit in enumerate(limits):
            side = limit.get("position", "Left" if index == 0 else "Right")
            if side != position or not limit.get("chip"):
                continue
            level = self.owner.gpio(limit["chip"], limit["line"])
            return None if level is None else level == (1 if limit.get("contact") == "NC" else 0)
        return None

    def _limit_active(self, position):
        return self._limit_state(position) is True

    def _limits_ready(self):
        configured = set()
        for index, limit in enumerate(self.owner.config.get("limits", [])):
            side = limit.get("position", "Left" if index == 0 else "Right")
            if side in ("Left", "Right") and limit.get("chip") and type(limit.get("line")) is int:
                configured.add(side)
        return configured == {"Left", "Right"}

    def _stop_locked(self, disengage=False):
        if self.stepper is not None:
            self.stepper.setVelocityLimit(0)
            if disengage:
                self.stepper.setEngaged(False)
                self.stepper.close()
                self.stepper = None
        self.direction = 0

    def _monitor_limits(self):
        while not self.monitor_stop.wait(0.05):
            with self.owner.lock:
                left = self._limit_state("Left")
                right = self._limit_state("Right")
                if left is None or right is None:
                    self.error = "GPIO limit není čitelný; motor byl bezpečně odpojen."
                    self._stop_locked(disengage=True)
                    self.monitor_stop.set()
                    break
                elif self.direction < 0 and left:
                    self._stop_locked()
                elif self.direction > 0 and right:
                    self._stop_locked()

    def move(self, direction):
        with self.owner.lock:
            if direction not in (-1, 1):
                raise ValueError("Neplatný směr pohybu.")
            if not self._limits_ready():
                raise ValueError("Nejdřív nastavte oba GPIO limity Left a Right.")
            left = self._limit_state("Left")
            right = self._limit_state("Right")
            if left is None or right is None:
                raise ValueError("Oba GPIO limity musí před pohybem vracet čitelný stav.")
            if (direction < 0 and left) or (direction > 0 and right):
                raise ValueError("Příslušný limit je aktivní; pohyb tímto směrem není povolen.")
            serial = self.owner.config.get("controllers", [""])[0]
            profile = self.owner.config.get("profiles", [DEFAULT_PROFILE.copy()])[0]
            self._configure(serial, profile)
            self.stepper.setVelocityLimit(float(profile["speed"]) * direction)
            self.stepper.setEngaged(True)
            self.direction = direction
            self.error = None
            if self.monitor is None or not self.monitor.is_alive():
                self.monitor_stop.clear()
                self.monitor = Thread(target=self._monitor_limits, daemon=True)
                self.monitor.start()

    def pause(self):
        with self.owner.lock:
            self._stop_locked()

    def estop(self):
        with self.owner.lock:
            self._stop_locked(disengage=True)
            self.monitor_stop.set()

    def snapshot(self):
        result = {"engaged": False, "direction": self.direction, "position": None, "error": self.error}
        if self.stepper is not None:
            try:
                result.update(engaged=self.stepper.getEngaged(), position=self.stepper.getPosition())
            except Exception as error:  # Hardware/API errors must not break diagnostics.
                result["error"] = str(error)
        return result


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
        self.stage_motor = StageMotor(self)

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
                "stage_motor": self.stage_motor.snapshot(),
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
            if action == "stage_move":
                try:
                    self.stage_motor.move(body.get("direction"))
                except ValueError:
                    raise
                except Exception as error:
                    self.stage_motor.error = str(error)
                    raise ValueError(f"Phidget 1067 se nepodařilo ovládat: {error}") from error
                return self.snapshot()
            if action == "stage_pause":
                try:
                    self.stage_motor.pause()
                except Exception as error:
                    self.stage_motor.error = str(error)
                    raise ValueError(f"Phidget 1067 se nepodařilo zastavit: {error}") from error
                return self.snapshot()
            if action == "stage_estop":
                try:
                    self.stage_motor.estop()
                except Exception as error:
                    self.stage_motor.error = str(error)
                    raise ValueError(f"E-stop Phidgetu se nepodařil: {error}") from error
                return self.snapshot()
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
