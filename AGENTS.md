# Project instructions

- Communicate with the user in Czech. Write source code and identifiers in English.
- Maintain Czech and English operator documentation. Record hardware assumptions, verified results and open decisions in KONTEXT.md.
- Run the relevant tests after changes. Report simulated checks separately from hardware checks.
- Keep the installer self-contained. Target a fresh Raspberry Pi 5 with Debian 13 Lite ARM64 and the Waveshare 11.9-inch DSI panel.
- Maintain Git history. Keep credentials, logs and local environments out of Git.
- Detection reads sysfs. Before introducing commands that move media or alter data, design and document the intended operation and verification procedure.
- For each release or update, refresh the copy-paste installation and update commands in docs/installation.md and the relevant Bash `--help` output. State whether the Pi needs a rebuilt offline archive, a service restart, or a reboot. In the handoff, include the current commands and exact artifact names.
