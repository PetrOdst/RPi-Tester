# RPi Tester

Samostatný kiosk pro Raspberry Pi 5. Po startu nabídne dvě funkce: přehled páskových jednotek a anglicky vedený wizard pro základní diagnostiku lineární, rotační nebo iris stage. Oba režimy používají jednu aplikaci, jeden hardware backend, port `8091` a jeden instalátor.

The project is intentionally based on the working TapeDrive tester. It keeps its read-only Linux tape inventory, Phidgets/GPIO/IIO diagnostics, kiosk setup, CSV logging and offline installation. The Stage Tester is an additional simulation-only wizard until the real controller, wiring and safety limits are verified.

| Dokument | Obsah |
| --- | --- |
| [Instalace CZ/EN](docs/installation.md) | Čistý Debian, Git, instalátor, první start, kontrola a aktualizace |
| [Znalostní báze CZ/EN](docs/kiosk-kb.md) | DSI, firmware, rotace, dotyk, start, diagnostika a návrat |
| [KONTEXT.md](KONTEXT.md) | Cíl, výchozí konfigurace a otevřené body |

## Rychlá online aktualizace

Je-li Raspberry Pi dočasně online, aktualizuj projekt přímo přes Git:

```bash
cd ~/development/RPi-Tester
git pull --ff-only
bash install.sh
sudo reboot
```

Podrobný postup včetně kontroly vlastních změn a DSI0 je v [instalační dokumentaci](docs/installation.md).

## Pi bez internetu / Offline Pi

[Offline postup](docs/installation.md#instalace-bez-internetu--offline-installation) sestaví lokální balíček pro Debian 13 ARM64 na online Macu s Docker Desktop. Na Pi se potom instaluje příkazem `bash install.sh --offline`.

## Lokální ověření / Local checks

```bash
python3 -m unittest discover -s tests -v
bash -n install.sh
sh -n kiosk/autostart
node --check web/app.js
```

Službu spustíš příkazem `python3 app.py` a otevřeš <http://127.0.0.1:8091>. Bez páskové jednotky zobrazí prázdný inventář. No Python dependencies outside the standard library are required. The Pi installer runs under the regular kiosk user and uses sudo for system setup.

[Kontroléry a vstupy / Controllers and inputs](docs/hardware.md) popisují přiřazení Phidgets, GPIO, kalibraci potenciometru a offline aktualizaci. Při bootu klepni na **Tape Drive** nebo **Stage Tester**.
