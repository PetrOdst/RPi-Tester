#!/bin/bash

printf '\n== Hardware / kernel ==\n'
tr -d '\000' </proc/device-tree/model
printf '\n'
uname -r

printf '\n== Firmware display settings ==\n'
for file in /boot/firmware/{config,usercfg,syscfg}.txt /boot/config.txt; do
    if [[ -r $file ]]; then
        printf '%s\n' "$file"
        awk '/^[[:space:]]*\[/ || /^[[:space:]]*(include |dtoverlay|display_auto_detect)/' "$file"
    fi
done

printf '\n== DRM outputs ==\n'
for file in /sys/class/drm/card*-*/status; do
    [[ -r $file ]] || continue
    printf '%s: ' "${file%/status}"
    cat "$file"
done

printf '\n== Kiosk services and session ==\n'
systemctl status --no-pager -n 8 getty@tty1.service rpi-tester.service
pgrep -a -x labwc
pgrep -a -x chromium | head -n 4
curl --noproxy '*' --max-time 3 -sS -o /dev/null -w 'RPi Tester HTTP %{http_code}\n' http://127.0.0.1:8091/

printf '\n== Kiosk log ==\n'
tail -n 30 "$HOME/.local/state/rpi-tester/kiosk.log" 2>/dev/null || true
printf '\n== Kernel display and touch messages ==\n'
sudo journalctl -k -b --no-pager | grep -Ei 'goodix|vc4|dsi|panel|i2c.*timeout' | tail -n 40

printf '\n== Tape devices ==\n'
for device in /sys/class/scsi_tape/st[0-9]*; do
    [[ -d $device ]] || continue
    name=${device##*/}
    [[ $name =~ ^st[0-9]+$ ]] || continue
    printf '%s: ' "$name"
    cat "$device/device/vendor" "$device/device/model" 2>/dev/null
done
sudo journalctl -k -b --no-pager | grep -Ei 'scsi tape|attached scsi tape|[[:space:]]st[0-9]+:' | tail -n 20
