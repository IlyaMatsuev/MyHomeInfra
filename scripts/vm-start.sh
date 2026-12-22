#!/bin/bash

# This script starts the VM of the end-to-end tests, or creates it when there is none.
# It's used by "npm run test:e2e" and "npm run vm:menu" too.

# Usage Example:
# $ npm run vm:start

set -e

VM=myhome-e2e

cd "$(dirname "$0")/.."

if limactl list --quiet | grep -qx "$VM"; then
  limactl start --tty=false "$VM"
else
  limactl start --tty=false --name="$VM" e2e/debian.yaml
fi
