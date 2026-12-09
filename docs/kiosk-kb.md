# Kiosk na Raspberry Pi / Raspberry Pi kiosk

## Vrstvy a diagnostika

| Vrstva | Nastavení a ověření |
| --- | --- |
| Firmware | Instalátor upraví `/boot/firmware/config.txt` nebo `/boot/config.txt`. Používá `display_auto_detect=0`, `dtoverlay=vc4-kms-v3d` a `dtoverlay=vc4-kms-dsi-waveshare-panel,11_9_inch`. Pro DSI0 doplní čárku a `dsi0`. Zkontroluj případné ruční nastavení v zahrnutých souborech. |
| Služba aplikace | Systemd spustí `rpi-tester.service` pod uživatelem kiosku. Test přes `curl -fsS http://127.0.0.1:8091/api/state`. |
| Konzole a grafika | `agetty` přihlásí uživatele na tty1. Profil spustí labwc, který vytvoří grafickou relaci a použije spouštěcí skript v `/etc/rpi-tester`. |
| Obraz a dotyk | Výchozí rotace je 270°. Při jiné montáži ulož `90` do `/etc/rpi-tester/rotation` a restartuj Pi. Obraz i libinput kalibraci dotyku řídí stejná hodnota. |
| Chromium a klidový stav | Chromium čeká na připravenou službu a otevře ji v režimu kiosku. Po ukončení prohlížeče ho skript znovu spustí. Displej zhasne po 180 sekundách a probudí se při aktivitě. |
| Pásková jednotka | Inventář čte `/sys/class/scsi_tape`, model ze systémových atributů a existenci `/dev/nstX`. Přítomnost uzlu nepotvrzuje vloženou pásku ani schopnost číst z média. |

Při černém displeji nebo prázdném inventáři spusť z kořene projektu:

```bash
bash scripts/diagnose-kiosk.sh
systemctl status --no-pager rpi-tester.service getty@tty1.service
journalctl -u rpi-tester.service -b --no-pager -n 40
ls -ld /sys/class/scsi_tape
```

Pokud Pi nevidí DSI výstup, ověř fyzický konektor, kabel a napájení podle Waveshare. Pokud vidí DSI a web odpovídá, zkontroluj log `~/.local/state/rpi-tester/kiosk.log`. Při chybějící páskové jednotce zkontroluj napájení, adaptér a zprávy jádra. Verzi ovladače a kompatibilitu řeš podle konkrétního hardwaru.

Pro návrat na běžnou konzoli vypni službu `sudo systemctl disable --now rpi-tester.service` a odstraň pouze instalační soubory `/etc/profile.d/rpi-tester-kiosk.sh` a `/etc/systemd/system/getty@tty1.service.d/zz-rpi-tester.conf`. Poté spusť `sudo systemctl daemon-reload` a restartuj Pi. Pro obnovu nastavení DSI použij zálohu `config.txt.before-rpi-tester` vedle aktivního souboru, pokud ji instalátor vytvořil. Před obnovou zkontroluj případné pozdější ruční změny.

## English reference

The installer configures the KMS and Waveshare DSI overlays and disables display autodetection. It sets up tty1 autologin, starts labwc and runs Chromium against the localhost systemd web service on port 8091. The default 270° rotation and the touch calibration use the same setting. Start troubleshooting with `bash scripts/diagnose-kiosk.sh`, then check the display connector, tty1, compositor and service. Tape inventory reads Linux sysfs and reports whether a tape device node exists.
