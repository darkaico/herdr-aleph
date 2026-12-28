#!/bin/sh
# Build the sensor reader into the mod folder (macOS only; elsewhere there's nothing to build).
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
[ "$(uname -s)" = Darwin ] || { echo "aleph-sensors: macOS only, skipped"; exit 0; }
mkdir -p "$here/mods/herdr-aleph/bin"
cc -O2 -Wall -Werror -o "$here/mods/herdr-aleph/bin/aleph-sensors" "$here/sensors/aleph-sensors.c" \
  "$here/sensors/wifi.m" -framework CoreWLAN -framework Foundation -framework IOKit -framework CoreFoundation
echo "built mods/herdr-aleph/bin/aleph-sensors"
