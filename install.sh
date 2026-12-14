#!/bin/bash
set -euo pipefail

usage() {
    cat <<'HELP'
Usage: bash install.sh [--offline] [--dsi0|--dsi1]

  --offline  Install from the APT packages and overlays in the extracted archive.
  --dsi0     Use the physical DSI0 connector.
  --dsi1     Use the physical DSI1 connector (default).

Online Pi:  bash install.sh
Offline Pi: bash install.sh --offline
After successful kiosk installation, run: sudo reboot

The keypad and CSV log add no new dependencies.
For the exact online Git update commands, see docs/installation.md.
HELP
}
fail() { echo "$*" >&2; exit 1; }

port=dsi1
offline=false
for option in "$@"; do
    case "$option" in
        --help) usage; exit 0 ;;
        --dsi0|--dsi1) port=${option#--} ;;
        --offline) offline=true ;;
        *) usage >&2; exit 2 ;;
    esac
done
(( EUID != 0 )) || fail "Spusť skript jako běžný uživatel, pod kterým má kiosk běžet."
[[ $(uname -s) == Linux && $(uname -m) == aarch64 ]] || fail "Vyžaduje 64bitový systém na Raspberry Pi."
project=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
[[ $project =~ ^/[A-Za-z0-9._/-]+$ ]] || fail "Použij cestu projektu bez mezer a speciálních znaků."
firmware=/boot/firmware/config.txt
[[ -f $firmware ]] || firmware=/boot/config.txt
[[ -f $firmware ]] || fail "Nenašel jsem firmware config.txt."
firmware=$(readlink -f -- "$firmware")

# Avoid replacing another project's tty1 configuration.
dropin=/etc/systemd/system/getty@tty1.service.d/zz-rpi-tester.conf
for existing in $(systemctl show -p DropInPaths --value getty@tty1.service); do
    [[ $existing == "$dropin" ]] ||
        fail "tty1 už má vlastní nastavení: $existing. Tento instalátor počítá s čistým Debianem Lite."
done

temporary=$(mktemp -d)
trap 'rm -rf -- "$temporary"' EXIT

mapfile -t packages <"$project/scripts/kiosk-packages.txt"
if "$offline"; then
    bundle="$project/offline"
    [[ -s "$bundle/apt/Packages" && -s "$bundle/SHA256SUMS" ]] ||
        fail "Chybí offline balíčky. Použij rozbalený archiv vytvořený skriptem prepare-offline.sh."
    (cd "$bundle" && sha256sum --check --quiet SHA256SUMS)
    printf 'deb [trusted=yes] file:%s/apt ./\n' "$bundle" >"$temporary/offline.list"
    mkdir -p "$temporary/lists"
    apt_options=(-o "Dir::Etc::sourcelist=$temporary/offline.list"
                 -o Dir::Etc::sourceparts=-
                 -o "Dir::State::lists=$temporary/lists")
    sudo apt-get "${apt_options[@]}" update
    sudo apt-get "${apt_options[@]}" install -y --no-install-recommends "${packages[@]}"
    sudo python3 -m pip install --break-system-packages --no-index \
        --find-links "$project/offline/python" -r "$project/offline/requirements.txt"
else
    sudo apt-get update
    sudo apt-get install -y --no-install-recommends "${packages[@]}"
    sudo python3 -m pip install --break-system-packages -r "$project/requirements.txt"
fi

overlay_dir=${firmware%/*}/overlays
firmware_revision=$(cat "$project/scripts/firmware-revision")
install_overlay() {
    local name=$1 sha=$2 file
    [[ ! -s "$overlay_dir/$name" ]] || return 0
    if "$offline"; then
        file="$bundle/overlays/$name"
    else
        file="$temporary/$name"
        curl -fsSL --retry 3 -o "$file" \
            "https://raw.githubusercontent.com/raspberrypi/firmware/$firmware_revision/boot/overlays/$name"
    fi
    printf '%s  %s\n' "$sha" "$file" | sha256sum --check
    sudo install -D -m 0644 "$file" "$overlay_dir/$name"
}
while read -r sha name; do
    install_overlay "$name" "$sha"
done <"$project/scripts/firmware-overlays.sha256"
sudo python3 "$project/scripts/kiosk_config.py" "$firmware" "$port"

uid=$(id -u)
user=$(id -un)
sudo install -d -m 0755 /etc/rpi-tester "${dropin%/*}"
sudo install -m 0755 "$project/kiosk/autostart" /etc/rpi-tester/autostart
sudo install -m 0644 "$project/kiosk/rc.xml" /etc/rpi-tester/rc.xml
sudo install -m 0644 "$project/kiosk/session.py" /etc/rpi-tester/session.py
sudo tee "$dropin" >/dev/null <<UNIT
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin $user --noclear %I \$TERM
UNIT
sudo tee /etc/profile.d/rpi-tester-kiosk.sh >/dev/null <<PROFILE
if [ "\$(id -un)" = "$user" ] && [ "\$(tty 2>/dev/null)" = /dev/tty1 ]; then
    mkdir -p "\$HOME/.local/state/rpi-tester"
    exec python3 /etc/rpi-tester/session.py >>"\$HOME/.local/state/rpi-tester/kiosk.log" 2>&1
fi
PROFILE

sudo tee /etc/systemd/system/rpi-tester.service >/dev/null <<UNIT
[Unit]
Description=RPi Tester
After=network.target user-runtime-dir@$uid.service
Wants=user-runtime-dir@$uid.service

[Service]
User=$user
WorkingDirectory=$project
Environment=XDG_RUNTIME_DIR=/run/user/$uid
ExecStart=/usr/bin/python3 $project/app.py
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
# Restrict GPIO character devices to the kiosk user's hardware group.
getent group gpio >/dev/null || sudo groupadd --system gpio
sudo usermod -a -G gpio "$user"
sudo tee /etc/udev/rules.d/70-rpi-tester-gpio.rules >/dev/null <<'RULE'
SUBSYSTEM=="gpio", KERNEL=="gpiochip*", GROUP="gpio", MODE="0660"
RULE
sudo udevadm control --reload-rules
sudo udevadm trigger --subsystem-match=gpio
sudo systemctl daemon-reload
sudo systemctl enable rpi-tester.service getty@tty1.service
echo "Kiosk nastavený pro ${port^^}. Po dokončení spusť sudo reboot."
