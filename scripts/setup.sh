#!/bin/bash

# This script creates the gitignored config file from its example, so it can be filled in before "npm run infra:install".
# It never overwrites an existing config file.

# Usage Example:
# $ npm run setup

set -e

CONFIG="$(cd "$(dirname "$0")/.." && pwd)/group_vars/homelab/config.yaml"

if [ -f "$CONFIG" ]; then
  echo "Skipped: $CONFIG already exists"
else
  cp "$CONFIG.example" "$CONFIG"
  echo "Created $CONFIG, now fill in your values"
fi
