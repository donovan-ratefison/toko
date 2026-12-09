#!/usr/bin/env bash
# Records the daily use videos (tests/showcase/daily) and makes, for each test, in the output folder:
#   <name>.mp4        the splash, then the clip, with the subtitles (social networks, no sound)
#   <name>-clean.mp4  the same video with no subtitles (for a voice-over)
#   <name>.srt        the subtitles (upload with the clean video, or read them for the voice-over)
# Needs ffmpeg with libass. Usage: scripts/daily-video.sh <output folder> [playwright arguments, for example -g search-fr]
# RECORD=0 makes the videos again from the last recording (to change the cuts or the subtitle style).
# RESULTS=<folder> keeps the recordings in another folder than test-results/daily (one folder for each batch).
set -euo pipefail
out=$(realpath -m "${1:?Usage: scripts/daily-video.sh <output folder> [playwright arguments]}")
shift
cd "$(dirname "$0")/.."
mkdir -p "$out"

results=${RESULTS:-test-results/daily}
if [ "${RECORD:-1}" = 1 ]; then pnpm exec playwright test -c playwright.daily.config.ts --output "$results" "$@" || true; fi

fade=0.4
for marks in "$results"/*/film.json; do
  dir=$(dirname "$marks")
  # Writes the SRT (cue times on the final video: the splash, minus the cross fade, then the clip) and prints the cuts.
  read -r name fps offset c0 c1 < <(node -e '
    const [file, srt, fade] = process.argv.slice(1);
    const m = require(file);
    const [c0, c1] = m.clip;
    // A failed test has no clip end: no video for it.
    if (!c1) { console.log("FAILED", m.name); process.exit(0); }
    const shift = m.splashFrames / m.fps - Number(fade);
    const stamp = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");
    const lines = m.cues.map((cue, i) => {
      const end = i + 1 < m.cues.length ? m.cues[i + 1].at : c1;
      return `${i + 1}\n${stamp(shift + cue.at - c0)} --> ${stamp(shift + end - c0 - 0.05)}\n${cue.text}\n`;
    });
    require("fs").writeFileSync(srt.replace("NAME", m.name), lines.join("\n"));
    console.log(m.name, m.fps, shift.toFixed(3), c0, c1);
  ' "$PWD/$marks" "$out/NAME.srt" "$fade")
  if [ "$name" = FAILED ]; then echo "skipped (the test failed): $fps"; continue; fi
  # The splash comes from its frames (rendered one by one, so no dropped frame), then a cross fade to the clip.
  ffmpeg -loglevel error -y -framerate "$fps" -i "$dir/splash-%03d.png" -i "$dir/video.webm" -filter_complex \
    "[0:v]format=yuv420p,setsar=1[a];[1:v]trim=$c0:$c1,setpts=PTS-STARTPTS,fps=$fps,format=yuv420p,setsar=1[b];[a][b]xfade=transition=fade:duration=$fade:offset=$offset[v]" \
    -map "[v]" -an -c:v libx264 -preset slow -crf 20 -movflags +faststart "$out/$name-clean.mp4"
  ffmpeg -loglevel error -y -i "$out/$name-clean.mp4" \
    -vf "subtitles=$out/$name.srt:force_style='FontName=Noto Sans,FontSize=15,Bold=0,PrimaryColour=&H00F5FCFF,BorderStyle=3,Outline=6,OutlineColour=&H18373D3A,Shadow=0,MarginV=26'" \
    -an -c:v libx264 -preset slow -crf 20 -movflags +faststart "$out/$name.mp4"
  echo "$out/$name.mp4: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/$name.mp4") s"
done
