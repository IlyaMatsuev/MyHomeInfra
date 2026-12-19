#!/bin/sh
# Ansible runs this to get the sudo password that the menu keeps in memory, so it's never written to disk
printf '%s\n' "$MYHOME_SUDO_PASSWORD"
