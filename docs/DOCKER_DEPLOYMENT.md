# Docker Deployment

The Docker Compose deployment runs the UMBA Gateway plus the minimal BackAI stack
(`postgres`, `runtime`, `customer-app`) using the overlay files in `deploy/`. Detailed
component and profile documentation lives in [`DEPLOYMENT.md`](DEPLOYMENT.md) and
[`V1_DOCKER_LIFECYCLE.md`](V1_DOCKER_LIFECYCLE.md).

## Quick start

```bash
# 1. Build a Linux engine binary for the Docker host architecture
cd packages/cli
OPENCODE_TARGET=linux-arm64 bun run build --skip-web-ui --skip-install   # or linux-x64
cd ../..

# 2. Fetch pinned BackAI into .umba/backai and generate secrets (.env mode 600)
./umba/scripts/fetch-backai.sh

# 3. Configure deploy/.env (mode 600): UMBA_PUBLIC_URL, UMBA_PROVIDER_ENCRYPTION_KEY,
#    UMBA_LLM_REMOTE_URL/TOKEN, UMBA_ENGINE_BIN, BackAI URLs
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env

# 4. Validate, build gateway and start the minimal stack
umba/scripts/deploy.sh config >/dev/null
umba/scripts/deploy.sh build gateway
umba/scripts/deploy.sh up -d postgres runtime customer-app gateway
```

`deploy.sh` wraps `docker compose -p umba --env-file deploy/.env --env-file .umba/backai/.env -f .umba/backai/docker-compose.yml -f deploy/compose.yaml [overlay]`.

## Profiles (`UMBA_DEPLOY_PROFILE`)

- **base** (default): only `postgres`, `runtime`, `customer-app`, `gateway` active; other BackAI
  services under `umba-excluded`; no Docker socket; BackAI ports unpublished; gateway published
  at `127.0.0.1:${UMBA_PORT:-8088}` by default.
- **dev**: source watch mounts (read-only), loopback BackAI ports, hardened mock LLM. Never for
  shared/production use.
- **prod**: requires `https://` `UMBA_PUBLIC_URL`; gateway `read_only`, tmpfs `/tmp`,
  `no-new-privileges`, `cap_drop: ALL` + minimal six caps (for workspace UID switching), log
  rotation. Validate with:

```bash
UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com \
UMBA_PROVIDER_ENCRYPTION_KEY=$(openssl rand -base64 32) \
  umba/scripts/deploy.sh config >/dev/null
```

## TLS, backup and security

- The gateway has no TLS listener; terminate HTTPS at an operator reverse proxy and set
  `UMBA_PUBLIC_URL=https://...`. Do not expose gateway directly to the internet.
- Persistence: named volumes `umba_umba-data` (SQLite now with encrypted engine credentials,
  workspaces, logs) and `umba_postgres-data` plus `.env` files. Back up SQLite + Postgres dump
  consistently; protect backups as secrets.
- Set `UMBA_PROVIDER_ENCRYPTION_KEY` (base64 32 bytes) in production; startup fails closed if
  missing/invalid. `.umba/backai/.env` and `deploy/.env` must be mode 600 and never committed.
- Postgres uses the restricted `afstack_app` role with RLS; pinned upstream still defines a dev
  superuser (`afstack`) — rotate/override or use managed Postgres before production.

## Verification status

- Production Compose config render with HTTPS URL and 32-byte key: passing
  (`umba/tests/desktop-deploy-phase3.test.ts`, requires `.umba/backai/docker-compose.yml`).
- Base/prod overlay, socket reset, prod HTTPS requirement and script checks: `umba/tests/desktop-deploy.test.ts`.
- A full live Compose stack with real BackAI credentials, TLS reverse proxy, backup/restore and
  failure injection has **not** been executed end-to-end; see [`PRODUCTION_READINESS_REPORT.md`](PRODUCTION_READINESS_REPORT.md).
