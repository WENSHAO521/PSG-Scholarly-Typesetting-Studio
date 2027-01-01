#!/bin/sh
# Checks every *-archive.pdf in a folder against PDF/A-2a and PDF/UA-1 with veraPDF, the reference validator. Needs Docker.
set -eu
folder=$(cd "$1" && pwd)
set --
for file in "$folder"/*-archive.pdf; do set -- "$@" "/data/$(basename "$file")"; done
failed=0
for flavour in 2a ua1; do
  echo "== $flavour"
  docker run --rm -v "$folder:/data:ro" verapdf/cli:v1.30.4 --flavour "$flavour" --format text "$@" || failed=1
done
exit $failed
