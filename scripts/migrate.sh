#!/bin/bash
# This script installs the server like "npm run infra:install" and also copies the projects' state ("state" in their myhome.yaml) from the old server.
# Stop the projects on the old server first, so that databases and saves are copied in a consistent state.
# Usage Example:
# $ npm run migrate <old server: SSH alias or user@host>
# Dry run: shows what would change and be copied
# $ npm run migrate:check <old server>

set -e

script=infra:install
if [ "$1" = --check ]; then
  script=infra:install:check
  shift
fi
if [ -z "$1" ]; then
  echo "Usage: npm run migrate[:check] <old server: SSH alias or user@host>" >&2
  exit 1
fi

# The old server needs to have password disabled for the SSH connection. Ansible can't prompt password
bash "$(dirname "$0")/ssh/verify.sh" "$1"

# Do not remove "--", it passes the options to ansible-playbook, without it npm takes "-e" as its own
exec npm run --silent "$script" -- -e "restore_from=$1" "${@:2}"
