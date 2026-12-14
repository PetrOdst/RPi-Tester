import csv
import tempfile
import unittest
from pathlib import Path

from hardware import Hardware, percentage


class HardwareTests(unittest.TestCase):
    def test_inventory_and_persistent_assignment(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            dev = path / "1-1"
            dev.mkdir()
            (dev / "idVendor").write_text("06c2")
            config = path / "settings.json"
            hardware = Hardware(config, usb=path, iio=path)
            self.assertEqual(hardware.snapshot()["devices"][0]["key"], "port:1-1")
            hardware.update({"action": "controllers", "serials": ["port:1-1", ""]})
            self.assertEqual(Hardware(config).snapshot()["controllers"], ["port:1-1", ""])
            with self.assertRaises(ValueError):
                hardware.update({"action": "controllers", "serials": ["123", "123"]})

    def test_controller_profiles_are_independent_and_persistent(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            config = path / "settings.json"
            hardware = Hardware(config, usb=path, iio=path)
            profiles = [
                {"speed": 120, "current": 0.5, "acceleration": 20, "direction": 1},
                {"speed": 30, "current": None, "acceleration": 10, "direction": -1},
            ]
            hardware.update({"action": "controllers", "serials": ["123", "456"], "profiles": profiles})
            self.assertEqual(Hardware(config).snapshot()["profiles"], profiles)
            with self.assertRaises(ValueError):
                hardware.update({"action": "controllers", "serials": ["123", "456"],
                                 "profiles": [profiles[0], profiles[1] | {"direction": 0}]})
            self.assertEqual(hardware.snapshot()["profiles"], profiles)

    def test_csv_log_appends_timestamped_preview_snapshots(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            hardware = Hardware(path / "hardware.json", usb=path, iio=path)
            first = hardware.log_snapshot({"speed": 42, "brake": 15, "stopped": False})
            hardware.log_snapshot({"speed": 0, "brake": 0, "stopped": True})
            with self.assertRaises(ValueError):
                hardware.log_snapshot({"speed": 5, "brake": 0, "stopped": True})
            with (path / "log.CSV").open(newline="") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0]["timestamp_utc"], first["timestamp"])
            self.assertEqual(rows[0]["speed_setpoint_pct"], "42")
            self.assertEqual(rows[0]["motor_speed_actual"], "")
            self.assertEqual(rows[1]["preview_stop"], "True")

    def test_switch_polarity_and_calibration(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            device = path / "iio:device0"
            device.mkdir()
            sample = device / "in_voltage0_raw"
            sample.write_text("200")
            hardware = Hardware(path / "settings.json", usb=path, iio=path, gpio=lambda *_: 0)
            result = hardware.update({"action": "inputs", "limits": [
                {"chip": "gpiochip0", "line": 17, "contact": "NO"},
                {"chip": "gpiochip0", "line": 27, "contact": "NC"},
            ], "channel": "iio:device0/in_voltage0_raw", "ohms": 10000, "gpio": 22})
            self.assertEqual(result["pot"]["gpio"], 22)
            self.assertEqual([item["active"] for item in result["limits"]], [True, False])
            hardware.update({"action": "calibrate", "position": "zero"})
            with self.assertRaises(ValueError):
                hardware.update({"action": "calibrate", "position": "full"})
            sample.write_text("100")
            hardware.update({"action": "calibrate", "position": "full"})
            sample.write_text("150")
            self.assertEqual(hardware.snapshot()["pot"]["percent"], 50)
            self.assertEqual(percentage(500, 200, 100), 0)
            self.assertIsNone(percentage(123, None, 123))

    def test_stage_motion_requires_both_limits(self):
        with tempfile.TemporaryDirectory() as temp:
            hardware = Hardware(Path(temp) / "settings.json", usb=Path(temp), iio=Path(temp))
            with self.assertRaisesRegex(ValueError, "oba GPIO limity"):
                hardware.update({"action": "stage_move", "direction": 1})
