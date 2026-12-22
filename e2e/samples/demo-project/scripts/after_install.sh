#!/bin/bash

set -e

read -rp "Favorite color? " color
echo "DEMO_COLOR=$color" >> .env
