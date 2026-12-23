#!/bin/bash

# This script configures SSH access to the server from the client machine:
#  1. Generates an SSH key (~/.ssh/id_<alias>) if it doesn't exist
#  2. Adds SSH config hosts ~/.ssh/config
#  3. Copies the public key to the server (requires password authentication on the server)
#
# Run it before the server setup, whose ssh role disables password authentication on the server.

# Usage Example:
# $ npm run ssh:setup:client
# $ npm run ssh:setup:client <alias> <server-ip> <server-user> [public-port]
# $ npm run ssh:setup:client home-test 192.168.64.2 myuser
# $ DOMAIN=myhome.duckdns.org npm run ssh:setup:client home 192.168.0.10 myuser 2222
# Without arguments, it sets up ssh.alias (the host inventory.yaml connects to) with the "ssh" and "dns" values
# from group_vars/homelab/config.yaml (requires yq: "brew install yq").
# [public-port] is used only by "<alias>-pub", which is added only when it's provided and DOMAIN is set

set -e

HOMELAB_CONFIG="$(cd "$(dirname "$0")/../.." && pwd)/group_vars/homelab/config.yaml"

# Prints a value from the config file, e.g. "read_config ssh.server_ip", and stops the script if it's missing
read_config() {
  yq -e ".$1" "$HOMELAB_CONFIG" || {
    echo "Set \"$1\" in $HOMELAB_CONFIG (see config.yaml.example next to it)" >&2
    return 1
  }
}

if [ $# -eq 0 ]; then
  ALIAS="$(read_config ssh.alias)"
  SERVER_IP="$(read_config ssh.server_ip)"
  SERVER_USER="$(read_config ssh.server_user)"
  PUBLIC_PORT="$(read_config ssh.public_port)"
  # Unlike the others, it can be empty
  DOMAIN="${DOMAIN:-$(yq '.dns.domain // ""' "$HOMELAB_CONFIG")}"
else
  ALIAS="$1"
  SERVER_IP="$2"
  SERVER_USER="$3"
  PUBLIC_PORT="$4"
fi

if [ -z "$ALIAS" ] || [ -z "$SERVER_IP" ] || [ -z "$SERVER_USER" ]; then
  echo "Usage: npm run ssh:setup:client [<alias> <server-ip> <server-user> [public-port]]" >&2
  exit 1
fi

KEY_PATH="$HOME/.ssh/id_$ALIAS"
CONFIG_PATH="$HOME/.ssh/config"

mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"

# Generate SSH key
if [ -f "$KEY_PATH" ]; then
  echo "Skipped key generation: $KEY_PATH already exists"
else
  ssh-keygen -t ed25519 -C "$(whoami)@$(hostname)" -f "$KEY_PATH"
fi

# Add hosts config in ~/.ssh/config
add_host() {
  if grep -qE "^Host[[:space:]]+$1$" "$CONFIG_PATH" 2>/dev/null; then
    echo "Skipped \"$CONFIG_PATH\": host \"$1\" already exists"
    return
  fi
  {
    echo
    echo "Host $1"
    echo "  HostName $2"
    if [ -n "$3" ]; then
      echo "  Port $3"
    fi
    echo "  User $SERVER_USER"
    echo "  IdentityFile $KEY_PATH"
    echo "  IdentitiesOnly yes"
  } >> "$CONFIG_PATH"
  echo "Added host \"$1\" to \"$CONFIG_PATH\""
}

# Local SSH entry via standard port 22
add_host "$ALIAS" "$SERVER_IP"

# SSH entry over the Internet via the provided port
if [ -z "$PUBLIC_PORT" ]; then
  echo "Skipped host \"$ALIAS-pub\": [public-port] is not provided"
elif [ -z "$DOMAIN" ]; then
  echo "Skipped host \"$ALIAS-pub\": no domain (set dns.domain in $HOMELAB_CONFIG or DOMAIN=<domain>)"
else
  add_host "$ALIAS-pub" "$DOMAIN" "$PUBLIC_PORT"
fi
chmod 600 "$CONFIG_PATH"

# Copy the public key to the server
if ! ssh-copy-id -i "$KEY_PATH.pub" "$SERVER_USER@$SERVER_IP"; then
  echo "Error: could not copy the key. If password authentication is already disabled on the server, add the key there manually and run this script:" >&2
  echo "  mkdir -p ~/.ssh && echo '$(cat "$KEY_PATH.pub")' >> ~/.ssh/authorized_keys" >&2
  exit 1
fi

if [ -n "$MYHOME_MENU" ]; then
  # The menu sets up the server itself right after this
  exit
fi

echo "Done. Now set up the server"
echo "  \"npm run menu\", then \"Install homelab\""
echo

echo "Then check the connection with:"
echo "  \"npm run ssh:verify $ALIAS\" (local network)"
if [ -n "$PUBLIC_PORT" ] && [ -n "$DOMAIN" ]; then
  echo "  or \"npm run ssh:verify $ALIAS-pub\" (over the Internet)"
fi
