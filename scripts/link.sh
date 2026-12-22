#!/bin/sh
# Link this repo's mod into the Herdr app, so edits here reload live.
#   pnpm link        symlink mods/herdr-aleph into ~/.config/herdr-app/mods
#   pnpm unlink      remove that symlink
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
dest="$home/mods/herdr-aleph"
[ -d "$home/mods" ] || { echo "No Herdr app home at $home. Start the Herdr app once first." >&2; exit 1; }

if [ "${1:-}" = "--remove" ]; then
  [ -L "$dest" ] && rm "$dest" && echo "Unlinked $dest" || echo "Nothing linked at $dest"
  exit 0
fi
if [ -e "$dest" ] && [ ! -L "$dest" ]; then
  echo "$dest exists and isn't a link; move it away first." >&2; exit 1
fi
ln -sfn "$here/mods/herdr-aleph" "$dest"
echo "Linked $dest -> $here/mods/herdr-aleph"
