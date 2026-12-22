#!/bin/bash

# This script runs the end-to-end tests against a throwaway Debian VM, never against the real server.

# Usage Example:
# $ npm run test:e2e
# Keep the VM and reuse it the next time, e.g. to run a single spec:
# $ KEEP_VM=1 npm run test:e2e menu

set -e

VM=myhome-e2e

cd "$(dirname "$0")/.."
[ $# -gt 0 ] || set -- server project menu

delete_vm() {
  # A second Ctrl+C can't interrupt it
  trap '' INT
  limactl delete --force "$VM"
}

if [ -z "$KEEP_VM" ]; then
  trap delete_vm EXIT
  trap 'exit 130' INT TERM HUP
  limactl delete --force "$VM"
fi

if limactl list --quiet | grep -qx "$VM"; then
  limactl start --tty=false "$VM"
else
  limactl start --tty=false --name="$VM" e2e/debian.yaml
fi

for spec in "$@"; do
  echo "Running the $spec tests. Each result is shown when its test ends, which can take a few minutes..."
  node --test "e2e/$spec.spec.ts"
done
