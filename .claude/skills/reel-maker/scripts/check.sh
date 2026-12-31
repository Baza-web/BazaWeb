#!/usr/bin/env bash
# check.sh <reel.mp4>  size, length, sound, small text, black and frozen pictures
set -uo pipefail
T="${REEL_TOOLS:-$HOME/reel-tools}"; F="$(realpath "$1")"; bad=0
IFS=, read -r W H _ < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$F"); D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$F")
echo "size ${W}x${H}, ${D}s"; [ "${W}x${H}" = 1080x1920 ] || { echo "FAIL size must be 1080x1920"; bad=1; }
awk "BEGIN{exit !($D>=15&&$D<=29.05)}" || { echo "FAIL length must be 15-29 seconds"; bad=1; }
ffprobe -v error -select_streams a -show_entries stream=codec_name -of csv=p=0 "$F" | grep -q . || { echo "FAIL no sound"; bad=1; }
ffmpeg -v error -i "$F" -f null - || { echo "FAIL does not play through"; bad=1; }
R=$(cd "$T/explainroo" && node bin/explainroo.js check "$F" 2>&1) || bad=1; echo "$R" | grep -vE '^(listening|looking|reading)'
A=$(cd "$T/anidoodle/skills/anidoodle/engine" && node tools/deadair.mjs "$F" 2>&1); echo "$A" | tail -n +2
echo "$A" | grep -q "identical to the one before" && { echo "FAIL frozen picture: fix it"; bad=1; }
echo "note: 'never exceed ... changed area' alone is fine for a slow drawing, look at that part yourself"
[ $bad = 0 ] && echo "RESULT: ok" || echo "RESULT: needs fixing"; exit $bad
