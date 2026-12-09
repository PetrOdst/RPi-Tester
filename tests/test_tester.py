import tempfile
import unittest
from pathlib import Path

from app import inventory
from kiosk.session import touch_config
from scripts.kiosk_config import firmware_config


class TapeInventoryTests(unittest.TestCase):
    def test_inventory_reports_missing_and_present_nodes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sysfs = root / "class"
            devices = root / "dev"
            devices.mkdir()
            metadata = sysfs / "st0" / "device"
            metadata.mkdir(parents=True)
            (sysfs / "st0l").mkdir()
            (metadata / "vendor").write_text("TEST\n")
            (metadata / "model").write_text("Tape drive")
            first, = inventory(sysfs, devices)
            self.assertEqual((first["vendor"], first["model"]), ("TEST", "Tape drive"))
            self.assertFalse(first["available"])
            (devices / "nst0").touch()
            self.assertTrue(inventory(sysfs, devices)[0]["available"])

    def test_no_drives(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(inventory(Path(directory)), [])


class KioskTests(unittest.TestCase):
    def test_both_connectors_and_repeat_install(self):
        for port, suffix in (("dsi1", ""), ("dsi0", ",dsi0")):
            with self.subTest(port=port):
                config = firmware_config("", port)
                self.assertIn("display_auto_detect=0", config)
                self.assertIn(f"dtoverlay=vc4-kms-dsi-waveshare-panel,11_9_inch{suffix}\n", config)
                self.assertEqual(firmware_config(config, port), config)
        with self.assertRaises(ValueError):
            firmware_config(firmware_config("", "dsi0"), "dsi1")

    def test_touch_calibration_for_landscape(self):
        template = Path(__file__).resolve().parents[1] / "kiosk" / "rc.xml"
        for angle, expected in (("90", "0 -1 1 1 0 0"), ("270", "0 1 0 -1 0 1")):
            config = touch_config(template, angle)
            self.assertEqual(config.findtext("./libinput/device/calibrationMatrix"), expected)
