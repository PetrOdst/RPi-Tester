#!/bin/bash
set -euo pipefail

project=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
output=${1:-"$project/RPi-Tester-offline-arm64.tar.gz"}
if [[ ${1:-} == --help ]]; then
    cat <<'HELP'
Usage: bash scripts/prepare-offline.sh [output.tar.gz]

Run on an online Mac with Docker Desktop, from the updated Git checkout.
Default output: RPi-Tester-offline-arm64.tar.gz in the RPi-Tester project root.
Choose a new filename if the output archive already exists.

Transfer to the Pi: scp PATH_TO_ARCHIVE pi@pi.local:~/
On the Pi, extract the archive and run: bash install.sh --offline
See docs/installation.md for current keypad and CSV log update commands.
HELP
    exit 0
fi
(( $# <= 1 )) || exit 2
if [[ -e "$output" ]]; then
    echo "Cílový archiv už existuje: $output" >&2
    exit 1
fi

docker=docker
if ! command -v docker >/dev/null && [[ -x "$HOME/.docker/bin/docker" ]]; then
    docker="$HOME/.docker/bin/docker"
fi
"$docker" info >/dev/null || {
    echo "Spusť Docker Desktop a spusť příkaz znovu." >&2
    exit 1
}

stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
destination="$stage/RPi-Tester"
mkdir -p "$destination/offline"/{apt,overlays,python}
# Include the project as tracked by Git, without local state or its Git metadata.
git -C "$project" archive HEAD | tar -xf - -C "$destination"
cp "$project/scripts/kiosk-packages.txt" "$destination/offline/kiosk-packages.txt"
cp "$project/scripts/firmware-overlays.sha256" "$destination/offline/firmware-overlays.sha256"
cp "$project/scripts/firmware-revision" "$destination/offline/firmware-revision"
cp "$project/requirements.txt" "$destination/requirements.txt"
cp "$project/requirements.txt" "$destination/offline/requirements.txt"
(cd "$project" && git bundle create "$destination/source.bundle" HEAD main)

"$docker" run --rm -i --platform linux/arm64 \
    -v "$destination/offline:/bundle" debian:trixie-slim bash -se <<'CONTAINER'
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl dpkg-dev python3-pip
mapfile -t packages </bundle/kiosk-packages.txt

# Resolve against empty package status, so the build image's installed dependencies
# do not make APT omit packages which the target image may lack.
mkdir -p /bundle/apt/partial
touch /tmp/offline-empty-status
apt-get -y --download-only --no-install-recommends \
    -o Dir::State::status=/tmp/offline-empty-status \
    -o Dir::Cache::archives=/bundle/apt \
    install "${packages[@]}"
python3 -m pip download --only-binary=:all: --dest /bundle/python -r /bundle/requirements.txt
rm -rf /bundle/apt/partial /bundle/apt/lock
cd /bundle/apt
dpkg-scanpackages --arch arm64 . /dev/null > Packages
cd /bundle
revision=$(cat firmware-revision)
while read -r sha name; do
    curl -fsSL --retry 3 -o "overlays/$name" \
        "https://raw.githubusercontent.com/raspberrypi/firmware/$revision/boot/overlays/$name"
    printf '%s  %s\n' "$sha" "overlays/$name" | sha256sum --check
done < firmware-overlays.sha256
find apt overlays -type f -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS

# Check that a second APT resolution can use the bundle alone.
mkdir -p /tmp/offline-lists/partial
printf 'deb [trusted=yes] file:/bundle/apt ./\n' >/tmp/offline.list
apt_opts=(-o Dir::Etc::sourcelist=/tmp/offline.list -o Dir::Etc::sourceparts=-
          -o Dir::State::lists=/tmp/offline-lists)
apt-get "${apt_opts[@]}" update >/tmp/offline-apt-update.log
if ! apt-get "${apt_opts[@]}" -o Dir::State::status=/tmp/offline-empty-status \
    --simulate --no-install-recommends install "${packages[@]}" >/tmp/offline-apt-simulate.log; then
    cat /tmp/offline-apt-simulate.log >&2
    exit 1
fi
CONTAINER

tar -czf "$stage/delivery.tar.gz" -C "$stage" RPi-Tester
mv -- "$stage/delivery.tar.gz" "$output"
printf 'Offline archiv připravený: %s\n' "$output"
