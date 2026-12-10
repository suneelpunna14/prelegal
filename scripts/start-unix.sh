#!/usr/bin/env bash
# Builds the Prelegal Docker image and starts it at http://localhost:8000 (macOS and Linux).
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=prelegal
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker build -t "$NAME" .

ENV_FILE_ARGS=""
if [ -f .env ]; then ENV_FILE_ARGS="--env-file .env"; fi
# shellcheck disable=SC2086
docker run -d --name "$NAME" -p 8000:8000 $ENV_FILE_ARGS "$NAME" >/dev/null

# Wait until the server answers before reporting success.
for _ in $(seq 1 30); do
  if curl -fs http://localhost:8000/api/health >/dev/null 2>&1; then
    echo "Prelegal is running at http://localhost:8000"
    exit 0
  fi
  sleep 1
done
echo "Prelegal did not become healthy; see: docker logs $NAME" >&2
exit 1
