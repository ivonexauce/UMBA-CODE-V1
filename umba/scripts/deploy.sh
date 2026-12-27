#!/usr/bin/env bash
# Wrapper around docker compose for the UMBA CODE minimal stack.
# Usage: umba/scripts/deploy.sh <compose args>
#   umba/scripts/deploy.sh config
#   umba/scripts/deploy.sh up -d --build
#   umba/scripts/deploy.sh logs -f gateway
#   umba/scripts/deploy.sh down
#
# Environment:
#   UMBA_DEPLOY_PROFILE  Optional overlay:
#                          unset/base  minimal stack (deploy/compose.yaml)
#                          dev         gateway watch mounts, loopback BackAI
#                                      ports, deterministic mock LLM
#                          prod        required public HTTPS origin, gateway
#                                      read-only rootfs, dropped capabilities,
#                                      JSON log rotation
#   UMBA_COMPOSE_PROJECT Optional compose project name (default: umba)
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

compose_files=(-f .umba/backai/docker-compose.yml -f deploy/compose.yaml)
case "${UMBA_DEPLOY_PROFILE:-}" in
  ""|base)
    ;;
  dev)
    compose_files+=(-f deploy/compose.dev.yaml)
    ;;
  prod)
    prod_public_url="${UMBA_PUBLIC_URL:-}"
    if [ -z "$prod_public_url" ]; then
      prod_public_url="$(sed -n 's/^[[:space:]]*UMBA_PUBLIC_URL=//p' deploy/.env | tail -n 1 | tr -d '\r')"
    fi
    case "$prod_public_url" in
      https://?*) ;;
      *)
        echo "The prod profile requires UMBA_PUBLIC_URL to be an https:// origin (set it in deploy/.env or the environment)." >&2
        exit 1
        ;;
    esac
    prod_encryption_key="${UMBA_PROVIDER_ENCRYPTION_KEY:-}"
    if [ -z "$prod_encryption_key" ]; then
      prod_encryption_key="$(sed -n 's/^[[:space:]]*UMBA_PROVIDER_ENCRYPTION_KEY=//p' deploy/.env | tail -n 1 | tr -d '\r')"
    fi
    if ! printf '%s' "$prod_encryption_key" | grep -Eq '^[A-Za-z0-9+/]{43}=$'; then
      echo "The prod profile requires UMBA_PROVIDER_ENCRYPTION_KEY to be a base64-encoded 32-byte key (set it in deploy/.env or the environment)." >&2
      exit 1
    fi
    compose_files+=(-f deploy/compose.prod.yaml)
    ;;
  *)
    echo "Unknown UMBA_DEPLOY_PROFILE='${UMBA_DEPLOY_PROFILE}' (use base, dev, or prod)" >&2
    exit 1
    ;;
esac

exec docker compose \
  -p "${UMBA_COMPOSE_PROJECT:-umba}" \
  --env-file deploy/.env \
  --env-file .umba/backai/.env \
  "${compose_files[@]}" \
  "$@"
