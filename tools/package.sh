#!/usr/bin/env bash
# Builds the ZIP to upload to the Chrome Web Store from src/. Run from the repository root:
#   bash tools/package.sh
set -euo pipefail
version=$(node -e "process.stdout.write(require('./src/manifest.json').version)")
mkdir -p dist
out="dist/env-marker-${version}.zip"
rm -f "$out"
(cd src && zip -q -X -r "../$out" . -x '.DS_Store' -x '*/.DS_Store')
unzip -l "$out"
echo "$out"
