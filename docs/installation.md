# Instalace / Installation

## Čeština

1. Připrav Raspberry Pi 5 s Debianem 13 Lite ARM64, sítí a běžným uživatelem se `sudo`. Pro vzdálenou práci nejdřív ověř SSH z Macu.
2. S vypnutým Pi zapoj Waveshare 11,9″ podle výrobce. Výchozí port instalátoru je **DSI1**. [Zapojení Waveshare](https://www.waveshare.com/wiki/11.9inch_DSI_LCD)
3. Nainstaluj Git pomocí `sudo apt-get update && sudo apt-get install -y git`. Přenes na Pi Git bundle nebo klonuj vlastní Git repozitář. Příklad s balíčkem v domácí složce:

   ```bash
   mkdir -p ~/development
   cd ~/development
   git clone ~/RPi-Tester.bundle RPi-Tester
   cd RPi-Tester
   ```

4. Spusť jako běžný uživatel a restartuj Pi po úspěšné instalaci:

   ```bash
   bash install.sh
   sudo reboot
   ```

   Pro fyzický port DSI0 spusť `bash install.sh --dsi0`. Instalátor přidá Chromium, labwc, Phidget22, obsluhu displeje, start na tty1 a službu testeru.

5. Po startu se zobrazí výběr režimu. Nejprve ověř obraz a dotyk, potom klepni na **Tape Drive** nebo **Stage**. Kiosk lokálně běží na <http://127.0.0.1:8091>. V režimu Tape Drive tlačítkem **Obnovit** načteš páskové jednotky; v režimu Stage můžeš zvolit **Drive** nebo **Test**.

   ```bash
   curl -fsS http://127.0.0.1:8091/api/state
   systemctl status --no-pager rpi-tester.service
   ```

Pokud repozitář používá živý Git remote, aktualizuj přes `git pull --ff-only`, pak znovu spusť instalační příkaz a restartuj Pi. Klon z bundle můžeš přepojit na vlastní Git remote. [Diagnostika a nastavení](kiosk-kb.md)

### Rychlá online aktualizace přes Git

Pokud je Raspberry Pi dočasně online a projekt už má nastavený Git remote, použij tento postup. Příkazy spouštěj na Pi v terminálu nebo přes SSH:

```bash
cd ~/development/RPi-Tester
git status --short
git pull --ff-only
bash install.sh
sudo reboot
```

`git status --short` musí před aktualizací ukázat prázdný výpis. Pokud vypíše vlastní změny, nejdřív je zazálohuj nebo vyřeš; `git pull --ff-only` je nepřepisuje. Pro displej na DSI0 použij místo `bash install.sh` příkaz `bash install.sh --dsi0`. Instalátor může stáhnout potřebné online balíčky a po restartu se spustí nová verze aplikace.

Pokud `git pull` oznámí, že remote není nastavený, zkontroluj ho příkazem:

```bash
git remote -v
```

Klon vytvořený z lokálního bundle je možné připojit k repozitáři příkazem `git remote add origin ADRESA_REPOZITARE` a potom zopakovat `git pull --ff-only origin main`.

## English

Install Debian 13 Lite ARM64 on Raspberry Pi 5 with network access and a regular sudo-capable user. Connect the powered-off Pi to the Waveshare 11.9-inch panel on DSI1 or use the DSI0 option. Install Git, clone the repository or the local Git bundle, and run `bash install.sh` (or `bash install.sh --dsi0`). Reboot after success. Verify touch, choose a mode on the first screen, and query `http://127.0.0.1:8091/api/state`. After Git updates, rerun the installer and reboot to deploy updated system configuration.

### Quick online Git update

When the Raspberry Pi is temporarily online and the checkout has a Git remote configured, run on the Pi:

```bash
cd ~/development/RPi-Tester
git status --short
git pull --ff-only
bash install.sh
sudo reboot
```

The status output should be empty before updating. Use `bash install.sh --dsi0` for the DSI0 connector. If no remote is configured, inspect it with `git remote -v`; a bundle checkout can be connected with `git remote add origin REPOSITORY_URL`.

## Instalace bez internetu / Offline installation

Na online Macu s běžícím Docker Desktop spusť z aktualizovaného klonu:

```bash
cd ~/development/RPi-Tester
bash scripts/prepare-offline.sh
```

Skript použije kontejner Debian 13 ARM64. APT stáhne instalační balíčky a jejich povinné závislosti a připraví také offline balíček Python knihovny Phidget22. Archiv obsahuje i zdrojové soubory, Git bundle, oba DSI overlay soubory a kontrolní součty. Balicí krok se řídí posledním commitem v aktuálním klonu. Příprava potřebuje internet a místo na disku. Raspberry Pi už musí mít nainstalovaný Debian 13 Lite ARM64, bootovací firmware a běžný účet se `sudo`. Řádky `Conf ...` z APT jsou pouze potvrzení simulované instalace; skript je nově skrývá, aby se nepletly s chybou.

### Přenos archivu z Macu přes SSH

Připoj Mac a Pi přímo ethernetovým kabelem. Pi pro přenos nepotřebuje internet. Na Pi musí běžet SSH server a Mac musí přes místní spojení přeložit jméno `pi.local`. Pokud název nefunguje, zjisti na Pi adresu ethernetového rozhraní příkazem `ip -br addr` a použij ji místo `pi.local`.

Příkazy spusť v **Terminálu na Macu**.

```bash
PI_SSH=pi@pi.local
ARCHIVE="$HOME/Downloads/RPi-Tester-offline-arm64.tar.gz"
ssh "$PI_SSH" 'hostname'
scp "$ARCHIVE" "${PI_SSH}:~/"
ssh "$PI_SSH" 'ls -lh ~/RPi-Tester-offline-arm64.tar.gz'
```

Pokud archiv vznikl přímo v projektu na Macu, nastav místo toho `ARCHIVE="$HOME/development/RPi-Tester/RPi-Tester-offline-arm64.tar.gz"`. Archiv `.tar.gz` obsahuje balíčky pro offline instalaci. Pokud chceš přenést jen Git balíček se zdrojovým kódem, použij například `scp "$HOME/Downloads/RPi-Tester-offline.bundle" "${PI_SSH}:~/"`.

Po ověření souboru otevři relaci příkazem `ssh "$PI_SSH"`. Další příkazy už spouštěj na Pi.

English: Connect the Mac and Pi directly with an Ethernet cable. In a local Mac terminal, set `PI_SSH=pi@pi.local`. Use `scp "$ARCHIVE" "${PI_SSH}:~/"` to transfer the archive, then check it with `ssh "$PI_SSH" 'ls -lh ~/RPi-Tester-offline-arm64.tar.gz'`. The Pi does not need internet access for this transfer.

### Rozbalení a instalace na Pi

Výsledný archiv přenes do domácí složky na Pi přes SSH nebo USB. Pokud už na Pi máš starší kopii projektu, rozbal archiv do samostatné složky, ať ji nepřepíšeš:

```bash
mkdir -p ~/offline-setup
tar -xzf ~/RPi-Tester-offline-arm64.tar.gz -C ~/offline-setup
cd ~/offline-setup/RPi-Tester
bash install.sh --offline
```

Pro DSI0 přidej `--dsi0`. Po dokončení spusť `sudo reboot`. Složku s aplikací ponech na místě, protože ji používá systémová služba. Instalátor použije jen místní APT zdroj a místní overlay soubory. Pokud APT ohlásí konflikt verzí, pošli výpis a verzi OS z `cat /etc/os-release`. Balíček je cílený na Debian 13 ARM64.

On an online Mac with Docker Desktop, run `bash scripts/prepare-offline.sh` from the updated Git checkout. Transfer the resulting tar.gz to an offline Pi, extract it, and run `bash install.sh --offline` from the extracted project directory. Keep that directory in place after reboot. The target needs a preinstalled Debian 13 ARM64 system with sudo. The archive includes the application, APT dependencies and DSI overlays.


### Aktualizace z Git balíčku / Updating from a Git bundle

Stáhni aktuální `RPi-Tester.bundle` do `Downloads`. Na online Macu s běžícím Docker Desktop spusť:

```bash
cd ~/development/RPi-Tester &&
git pull --ff-only ~/Downloads/RPi-Tester.bundle main &&
BUILD_DIR="$(mktemp -d)" &&
ARCHIVE="$BUILD_DIR/RPi-Tester-offline-arm64.tar.gz" &&
bash scripts/prepare-offline.sh "$ARCHIVE" &&
scp "$ARCHIVE" pi@pi.local:~/ &&
ssh pi@pi.local
```

Na Pi spusť:

```bash
INSTALL_DIR="$(mktemp -d "$HOME/rpi-tester-update.XXXXXX")" &&
tar -xzf ~/RPi-Tester-offline-arm64.tar.gz -C "$INSTALL_DIR" &&
cd "$INSTALL_DIR/RPi-Tester" &&
bash install.sh --offline &&
sudo reboot
```

Pro DSI0 přidej `--dsi0`. Aktualizace klávesnice a CSV logu nepřidává systémové závislosti. Tento postup sestaví kompletní archiv pro nasazení i ze starší verze.

English: Pull the named Git bundle, build and transfer the archive over direct Ethernet, then install it on the Pi and reboot. The keypad and CSV log update adds no dependencies. The installer uses DSI1 by default.
