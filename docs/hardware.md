# Kontroléry a vstupy / Controllers and inputs

## USB kontroléry

Odkazované zařízení je PhidgetStepper Bipolar HC **1067_0**. Připoj oba kontroléry přes USB. V pravém panelu zvol **Kontroléry → Obnovit zařízení**, vyber zařízení v obou řádcích a klepni na **Uložit**. Připojení se kontroluje podle USB identifikace Linuxu. Pokud zařízení poskytuje sériové číslo, přiřazení přežije změnu USB portu. Jinak ho nech ve stejném portu. Pro každý kontrolér lze uložit návrhovou rychlost, proud, akceleraci a směr plus/minus. Hodnoty se ukládají do profilu příslušného řádku. Při výměně zařízení je znovu zkontroluj. Tato verze nezapíná výkonový výstup a neposílá příkazy k pohybu. Zelená kontrolka na desce ani záznam v testeru nepotvrzují připravenost mechaniky nebo přítomnost napájení motoru.

[Phidgets 1067_0, dokumentace výrobce](https://www.phidgets.com/?prodid=1029)

## Koncové spínače

V **Vstupy** nastav pro každý spínač GPIO čip, offset linky a typ kontaktu **NC** (v klidu zavřený) nebo **NO** (v klidu otevřený). Správný čip a offset ověř pomocí `gpioinfo`. Offset není číslo fyzického pinu na konektoru. Pro čtení se používá pull-up a očekává se beznapěťový kontakt proti GND. GPIO Pi je 3,3V. Pokud je spínač součástí napájeného okruhu, nejdřív ověř jeho schéma a vhodné oddělení od GPIO. Po uložení zkontroluj, že u každého vstupu odpovídá zobrazený stav poloze spínače. Zobrazený stav slouží pro diagnostiku.

[Dokumentace GPIO Raspberry Pi](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html)

## Potenciometr

Pro analogovou hodnotu použij **externí ADC** s dostupným kanálem Linux IIO. Konkrétní modul, napájení, zapojení a konfiguraci ovladače potvrdíme podle jeho typu a parametrů potenciometru. Na kartu **Vstupy** se automaticky načtou dostupné kanály `/sys/bus/iio/devices/iio:device*/in_voltage*_raw`. Zvol kanál, případně zaznamenej **GPIO modulu (BCM)** a zapiš jmenovitý odpor v **Ω**. Volba GPIO je údaj o zapojení. Analogovou hodnotu dodává vybraný ADC kanál. Například 10 kΩ se zadává jako `10000`. Odpor je evidenční údaj.

Nastav první mechanickou polohu a klepni na **Nastavit 0 %**. Přesuň potenciometr do druhé a klepni na **Nastavit 100 %**. Střed se počítá lineárně ze změřených hodnot a výsledek se omezí na 0–100 %. Funguje i opačný směr. Připojení teplotního čidla je další krok po výběru typu čidla.

## Stage Drive

V režimu **Stage → Drive** se používá výhradně **Kontrolér 1**. V **Kontroléry** musí být uložené sériové číslo, rychlost, proud a akcelerace. Levá šipka nastaví zápornou rychlost, pravá kladnou rychlost a **Pauza** nastaví rychlost na nulu při zachování připojení kontroléru. Pohyb je povolen jen tehdy, když jsou v **Stage → Vstupy** nastavené oba GPIO limity. Příslušný aktivní limit zastaví pohyb směrem k němu; druhý směr zůstává dostupný. **E-stop** kontrolér disengage-ne a uzavře jeho API spojení.

Před prvním pohybem ověř motor, mechaniku, oba limity, směr, napájení a samostatné hardwarové nouzové odpojení. USB připojení samo nenahrazuje bezpečnostní odpojení výkonového napájení motoru. Hodnota polohy se zobrazuje v krocích Phidgetu; převod na mm vyžaduje známý krok motoru a převod mechaniky.

## Ovládání

Hlavní obrazovka zobrazuje dva měřáky a dva svislé posuvníky. **Potenciometr** ukazuje živou hodnotu po kalibraci. **Rychlost** zobrazí pomlčku, dokud nebude k dispozici telemetrie z kontroléru 1. Posuvníky **Rychlost** a **Brzdná síla** mají vlastní hodnoty 0–100 % a v režimu návrhu ovládají pouze zobrazené požadavky. Tlačítko **STOP** vynuluje a zajistí oba posuvníky náhledu. Menší tlačítko **Resume** pod STOP je znovu povolí od nuly. Fyzické nouzové zastavení zůstává mimo aplikaci. Přehled detekovaných páskových jednotek otevře tlačítko v záhlaví Ovládání.

V **Kontrolérech** se klepnutím na číselné pole otevře numerická klávesnice. **Log** v Ovládání zapíše jeden snímek do `~/.local/state/rpi-tester/log.CSV`. Zahrnuje čas UTC, USB stav kontrolérů, uložené profily, stavy GPIO, hodnotu ADC a polohu potenciometru, příkazy z náhledových posuvníků a stav STOP. Sloupce pro skutečnou rychlost a brzdnou sílu zůstávají bez telemetrie prázdné.

The Control screen shows calibrated live position and a placeholder for motor-speed telemetry. The two vertical sliders are preview controls only. Tap Log to append one timestamped UTC CSV snapshot of the inputs and preview outputs. STOP zeros and locks the preview sliders until manually reset. The controller profiles store draft speed, current, acceleration and direction per slot. The optional module GPIO setting documents wiring. Measurements still use the configured IIO ADC channel.

## Offline aktualizace

Do offline balíčku nově patří `gpiod`. Na online Macu použij nový Git balíček a z aktualizovaného klonu znovu spusť přípravu archivu podle [instalačního návodu](installation.md#instalace-bez-internetu--offline-installation). Pokud starší archiv stále existuje, zadej balicímu skriptu jinou výstupní cestu. Na Pi nainstaluj z nového archivu přes `bash install.sh --offline` a restartuj. Nastavení vstupů a přiřazení kontrolérů se ukládá do `~/.local/state/rpi-tester/hardware.json`.

## English reference

The Controllers screen inventories attached Phidgets over Linux USB metadata and stores two assignments. The Inputs screen reads two pull-up GPIO lines with configurable normally open or normally closed semantics. A potentiometer requires an external ADC exposed through Linux IIO. Set its nominal resistance in ohms and capture the physical 0% and 100% points. Stage Drive uses controller 1 in Run mode; rebuild the offline image to include the `gpiod`, `python3-pip` and `phidget22` dependencies before updating the Pi.
