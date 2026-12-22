#!/bin/bash

# This script runs the menu against the VM of the end-to-end tests, never against the real server.
# It creates the VM when there is none, and "npm run vm:kill" deletes it.

# Usage Example:
# $ npm run vm:menu

set -e

cd "$(dirname "$0")/.."

export PATH="$PWD/e2e/bin:$PATH"
export ANSIBLE_SSH_COMMON_ARGS="-F \"$PWD/e2e/ssh_config\""
export MYHOME_CONFIG_PATH=e2e/config.yaml
export MYHOME_SERVER_ROLES=base,ssh

bash ./scripts/vm-start.sh
if ! ssh lima-myhome-e2e test -e demo-project; then
  node --input-type=module -e "import { uploadDemoProject } from './e2e/vm/index.ts'; uploadDemoProject();"
fi

npm run menu
