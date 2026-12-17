#!/usr/bin/env bash
# Wrapper around docker compose for the UMBA CODE minimal stack.
# Usage: umba/scripts/deploy.sh <compose args>
#   umba/scripts/deploy.sh config
#   umba/scripts/deploy.sh up -d --build
#   umba/scripts/deploy.sh logs -f gateway
#   umba/scripts/deploy.sh down
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }
if [ ! -f .umba/backai/docker-compose.yml ]; then
  echo "BackAI source missing; run umba/scripts/fetch-backai.sh first" >&2
  exit 1
fi
if [ ! -f deploy/.env ]; then
  cp deploy/.env.example deploy/.env
  echo "Created deploy/.env from deploy/.env.example; review it before exposing the gateway." >&2
fi

export UMBA_REPO_ROOT="$ROOT"

exec docker compose \
  -p umba \
  --env-file deploy/.env \
  --env-file .umba/backai/.env \
  -f .umba/backai/docker-compose.yml \
  -f deploy/compose.yaml \
  "$@"
