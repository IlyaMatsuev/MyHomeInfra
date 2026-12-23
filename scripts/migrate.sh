#!/bin/bash
# This script sets up the server with all projects and also copies the projects' state ("state" in their myhome.yaml) from the old server.
# Stop the projects on the old server first, so that databases and saves are copied in a consistent state.
# Usage Example:
# $ npm run migrate <old server: SSH alias or user@host>
# Dry run: shows what would change and be copied
# $ npm run migrate:check <old server>

set -e

cd "$(dirname "$0")/.."

options=()
if [ "$1" = --check ]; then
  options=(--check --diff)
  shift
fi
if [ -z "$1" ]; then
  echo "Usage: npm run migrate[:check] <old server: SSH alias or user@host>" >&2
  exit 1
fi

# The old server needs to have password disabled for the SSH connection. Ansible can't prompt password
bash ./scripts/ssh/verify.sh "$1"

exec ansible-playbook site.yaml "${options[@]}" -e "restore_from=$1" "${@:2}"
