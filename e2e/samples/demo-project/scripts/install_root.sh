#!/bin/bash

set -e

echo "$GREETING" > /etc/demo-root-file
mkdir -p -m 700 data
touch data/root-file

if [ -e fail-install ]; then
  echo "The demo failure" >&2
  exit 1
fi
