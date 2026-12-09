# Kontext / Project context

Cílem je samostatný dotykový tester páskových jednotek pro Raspberry Pi 5. Základ předpokládá Debian 13 Lite ARM64, displej Waveshare 11,9″ DSI, výchozí DSI1 a orientaci 270°. Stav po prvním commitu je inventář Linuxem rozpoznaných SCSI páskových jednotek, vlastní web a automatický start kiosku. Kód zatím nemá informace o konkrétním modelu páskové jednotky, adaptéru ani médiu. Další rozsah testování bude vycházet z identifikace hardwaru a výsledků na Pi.

This standalone touchscreen project targets a Raspberry Pi 5 with Debian 13 Lite ARM64 and a Waveshare 11.9-inch DSI panel. The first milestone is read-only Linux SCSI tape inventory and a self-contained kiosk. The tape drive, adapter and media are still unspecified. Local tests use synthetic sysfs. Physical detection, touch and kiosk boot need verification on the target device.

Základ projektu je TapeDrive tester. Po bootu si obsluha zvolí režim **Tape Drive** nebo **Stage Tester**. Oba režimy běží ve stejné službě na portu 8091 a sdílejí hardwarovou vrstvu, kiosk i offline instalaci.

The project is based on the TapeDrive tester. On boot the operator chooses Tape Drive or Stage Tester. Both modes run in the same service on port 8091 and share the hardware layer, kiosk and offline installer.

## Stage Tester / Stage tester

Stage wizard records the stage name and type, guides the operator through the two limit switches, previews a safe direction check, and prepares a summary and text configuration file. Motor movement is simulation-only. Results currently use browser-local storage; QR encoding and real motor commands remain open integration points.

## Ověření / Verification

Lokální testy používají syntetický hardware. Fyzická detekce páskové jednotky, Phidgets, GPIO, ADC, dotyk, kiosk boot, skutečná stage a bezpečný pohyb musí být ověřeny na cílovém Raspberry Pi.
