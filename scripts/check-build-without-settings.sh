#!/bin/sh
# Builds the app the way the server's Docker image does: a clean copy without
# .env, so without a database. Run it before giving anybody an update command.
#   sh scripts/check-build-without-settings.sh
set -e
from=$(cd "$(dirname "$0")/.." && pwd)
to=$(mktemp -d)
trap 'rm -rf "$to"' EXIT
cd "$from"
git ls-files -co --exclude-standard | grep -v '^sites/' | tar -cf - -T - | tar -xf - -C "$to"
rm -f "$to"/.env "$to"/.env.*
ln -s "$from/node_modules" "$to/node_modules"
cd "$to"
env -i PATH="$PATH" HOME="$HOME" NODE_OPTIONS=--max-old-space-size=3072 npm run build
echo "BUILD OK without settings"
