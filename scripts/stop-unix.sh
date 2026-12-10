#!/usr/bin/env bash
# Stops and removes the Prelegal container (macOS and Linux).
docker rm -f prelegal >/dev/null 2>&1 || true
echo "Prelegal stopped"
