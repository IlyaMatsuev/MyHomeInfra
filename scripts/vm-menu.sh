#!/bin/bash

# This script runs the menu against the VM kept by the end-to-end tests, never against the real server.

# Usage Example:
# $ KEEP_VM=1 npm run test:e2e
# $ npm run vm:menu

set -e

cd "$(dirname "$0")/.."

export PATH="$PWD/e2e/bin:$PATH"
export ANSIBLE_SSH_COMMON_ARGS="-F \"$PWD/e2e/ssh_config\""
export MYHOME_CONFIG_PATH=e2e/config.yaml
export MYHOME_SERVER_ROLES=base,ssh

npm run menu
