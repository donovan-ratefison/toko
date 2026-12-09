#!/usr/bin/env bash
# Build the static site of Toko and toko.el.
# Usage: site/build.sh <toko.el folder> <output folder>
# The media come from the two repositories: nothing heavy is kept in site/.
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "Usage: $0 <toko.el folder> <output folder>" >&2
  exit 2
fi

site=$(cd "$(dirname "$0")" && pwd)
toko=$(dirname "$site")
tokoel=$(cd "$1" && pwd)
out=$2

rm -rf "$out"
mkdir -p "$out/media/toko" "$out/media/toko-el"
cp "$site/index.html" "$site/style.css" "$site/app.js" "$out/"
node "$toko/scripts/pack-mods.mjs" "$toko/mods/examples" "$out/mods"

cp "$toko"/docs/brand/toko-logo-{light,dark}.svg "$out/media/toko/"
cp "$tokoel"/docs/toko-logo-{light,dark}.svg "$out/media/toko-el/"

cp "$toko"/docs/showcase/{send-to-agent,threads,board,search}.mp4 "$out/media/toko/"
cp "$tokoel/docs/toko.mp4" "$out/media/toko-el/"
for name in choices review plan links thread emacs text; do
  ffmpeg -nostdin -loglevel error -y -i "$tokoel/docs/$name.gif" \
    -movflags +faststart -pix_fmt yuv420p \
    -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -an "$out/media/toko-el/$name.mp4"
done

for video in "$out"/media/*/*.mp4; do
  ffmpeg -nostdin -loglevel error -y -i "$video" -frames:v 1 -q:v 3 "${video%.mp4}.jpg"
done

echo "Site built in $out"
