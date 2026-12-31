#!/usr/bin/env bash
# Installs the free reel tools at the exact versions that were checked. No accounts, no keys, no system packages.
# Needs: git, node 22+, ffmpeg, python3. Optional: REEL_TOOLS=/some/folder (default ~/reel-tools)
set -euo pipefail
T="${REEL_TOOLS:-$HOME/reel-tools}"; mkdir -p "$T"
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PUPPETEER_SKIP_DOWNLOAD=1 GIT_LFS_SKIP_SMUDGE=1
get() { # name url commit [sparse paths...]
  local d="$T/$1" u="$2" c="$3"; shift 3
  [ "$(git --git-dir="$d/.git" rev-parse HEAD 2>/dev/null || true)" = "$c" ] && return 0
  git init -q "$d"; git -C "$d" remote add origin "$u" 2>/dev/null || true
  if [ $# -gt 0 ]; then git -C "$d" sparse-checkout set --no-cone "$@"; git -C "$d" fetch -q --depth 1 --filter=blob:none origin "$c"
  else git -C "$d" fetch -q --depth 1 origin "$c"; fi
  git -C "$d" checkout -q "$c"
}
get anidoodle  https://github.com/alexgreensh/anidoodle  4c782c89199ed27ab6394b9b1a744eb61e9fc159
get explainroo https://github.com/vincentsch/explainroo  5dbd3af80c278d3646afd0da0a4e524032cf52d8
get lumreels   https://github.com/lumtekvn/lumreels      7d85351cccb8b3c2809d5e93ddfea2774e05393a
get vsco-2-ce  https://github.com/sgossner/vsco-2-ce     52ceb8232052f43e60090dbdccc6eff7d0252ac2 \
  '/LICENSE' '/Readme.txt' '/README.md' '/Keys/Upright Nr1/' '/Strings/Cello Section/susvib/' '/Strings/Cello Section/pizzT/' '/Strings/Harp/' \
  '/Strings/Solo Violin/Arco Vib/' '/Strings/Violin Section/susVib/' '/Strings/Violin Section/Pizz/' '/Strings/Viola Section/susvib/' \
  '/Strings/Solo Contrabass/Pizz/' '/Percussion/Glock/' '/Percussion/Marimba/' '/Woodwinds/Flute/susvib/' "/VSCO 1 Percussion/varWood/Camo's Shaker/"
npmci() { [ -d "$1/node_modules" ] || (cd "$1" && npm ci --ignore-scripts --no-audit --no-fund --silent); }
npmci "$T/anidoodle/skills/anidoodle/engine" & npmci "$T/explainroo" & wait
python3 -c "import numpy, cv2" 2>/dev/null || python3 -m pip install -q numpy opencv-python-headless
echo "reel tools ready in $T"
