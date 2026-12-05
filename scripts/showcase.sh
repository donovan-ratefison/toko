#!/usr/bin/env bash
# Records the showcase videos (tests/showcase) and converts them for the README and the website:
# docs/showcase/<name>.mp4 (H.264, 1440x900) and docs/showcase/<name>.gif (README). Needs ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm exec playwright test -c playwright.showcase.config.ts "$@"

for marks in test-results/showcase/*/clip.json; do
  dir=$(dirname "$marks")
  read -r name start end < <(node -e 'const m = require(process.argv[1]); console.log(m.name, m.start + 0.2, m.end)' "$PWD/$marks")
  length=$(node -e 'console.log((process.argv[2] - process.argv[1]).toFixed(2))' "$start" "$end")
  out=docs/showcase/$name
  ffmpeg -loglevel error -y -ss "$start" -t "$length" -i "$dir/video.webm" \
    -an -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart "$out.mp4"
  ffmpeg -loglevel error -y -ss "$start" -t "$length" -i "$dir/video.webm" \
    -vf "fps=12,scale=1080:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
    "$out.gif"
  echo "$out: ${length} s, $(du -h "$out.mp4" | cut -f1) mp4, $(du -h "$out.gif" | cut -f1) gif"
done
