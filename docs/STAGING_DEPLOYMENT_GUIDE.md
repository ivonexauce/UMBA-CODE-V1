# UMBA CODE V1 — Staging Deployment Guide

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** B — BackAI staging environment  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `32e61c75578a0c5df907769e1794c985c28fa257`  
**Status:** DOCUMENTATION COMPLETE — staging stack **cannot be run on this host** (no Docker, no Postgres, no Go, no Node). Procedure is source-grounded and ready to execute on a Linux host with Docker Compose v2.

---

## 1. Purpose

This guide documents how to stand up an isolated UMBA CODE staging environment consisting of:

- **Postgres** (pgvector:pg16) — BackAI tenant data, sessions, cost ledger
- **BackAI runtime** (Go) — identity, model catalog, API keys, billing/entitlements, LLM gateway
- **BackAI customer-app** (Next.js) — sign-up/sign-in session cookies (Better Auth)
- **UMBA Gateway** (Bun/SQLite) — control plane, desktop-auth broker, per-workspace engine spawner
- **UMBA Engine** (compiled OpenCode CLI) — coding agent, one per workspace

It follows the existing `deploy/compose.yaml` UMBA overlay over the pinned BackAI stack (`eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`).

## 2. Prerequisites (must be provisioned on the staging host)

| Item | Requirement | Status on this host |
|------|-------------|---------------------|
| Linux host | x86-64 or arm64, Docker Compose v2 (`!reset`/`!override` YAML tags) | NOT AVAILABLE (no `docker`) |
| Git, openssl, curl, python3 | For `fetch-backai.sh` and config | ✅ available |
| Linux engine binary | Built from `packages/cli` for the host architecture | NOT BUILT (darwin-arm64 only built here) |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | base64-encoded 32 bytes (`openssl rand -base64 32`) | NOT GENERATED |
| `UMBA_PUBLIC_URL` | HTTPS origin (staging, not production) | NOT CONFIGURED |
| Provider API key(s) | For LiteLLM/BackAI LLM gateway (e.g. OpenRouter/OpenAI/Anthropic) | NOT SUPPLIED |
| Backup storage | Off-host directory for `umba-data` + Postgres dumps | NOT CONFIGURED |

## 3. Staging deployment procedure

Run on the staging host, from the UMBA CODE repository root. Replace values in angle brackets.

### Step 1 — Build the Linux engine binary

```bash
cd packages/cli
OPENCODE_TARGET=linux-x64 bun run build --skip-web-ui --skip-install
# On arm64 hosts: OPENCODE_TARGET=linux-arm64
cd ../..
```

Confirm `packages/cli/dist/cli-linux-x64/bin/opencode` exists and runs:
```bash
packages/cli/dist/cli-linux-x64/bin/opencode --version
```

### Step 2 — Fetch pinned BackAI

```bash
umba/scripts/fetch-backai.sh
```

This clones BackAI at the pinned commit into `.umba/backai/` (gitignored, never committed) and prepares `.umba/backai/.env` (mode 600) with generated `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, `AF_STACK_APP_DB_PASSWORD`.

### Step 3 — Create staging env files

```bash
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
chmod 600 .umba/backai/.env
```

Edit `deploy/.env` with staging values (never commit):

| Variable | Staging value | Notes |
|----------|---------------|-------|
| `UMBA_PUBLIC_URL` | `https://<staging-host>` | HTTPS origin; Better Auth cookies bound to this |
| `UMBA_BIND_ADDR` | `127.0.0.1` | Gateway only on loopback; reverse proxy in front |
| `UMBA_PORT` | `8088` | |
| `UMBA_DEPLOY_PROFILE` | `base` | Minimal stack; use `prod` only with HTTPS + encryption key |
| `UMBA_ENGINE_BIN` | `packages/cli/dist/cli-linux-x64/bin/opencode` | Path to binary from Step 1 |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | `openssl rand -base64 32` output | Required if `UMBA_ENV=production` |
| `UMBA_LLM_ADAPTER` | `remote` | Points BackAI runtime at LiteLLM / remote LLM gateway |
| `UMBA_LLM_REMOTE_URL` | `http://litellm:4000` or staging LLM gateway | |
| `UMBA_LLM_REMOTE_TOKEN` | Provider/LiteLLM bearer token | |
| `UMBA_TRUST_PROXY` | `true` only behind trusted reverse proxy | |

Review `.umba/backai/.env` — ensure `AF_STACK_MODE=saas`, `AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true`, and generated secrets are not dev defaults.

### Step 4 — Validate Compose resolution

```bash
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh config >/dev/null
```

This fails closed on invalid config before touching containers.

### Step 5 — Build and start the stack

```bash
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh build gateway
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh up -d postgres runtime customer-app gateway
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh ps
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh logs --tail=100 gateway
```

Expected: postgres healthy, gateway healthy via `curl -fsS http://127.0.0.1:8088/api/umba/health` inside the container.

## 4. Reverse proxy and TLS (staging, remotely accessible)

The gateway speaks plain HTTP on loopback only. Terminate TLS at an operator-provided reverse proxy (Caddy, nginx, etc.) and forward to `http://127.0.0.1:8088`.

Requirements:
- Preserve `Host` header; forward `X-Forwarded-Proto` and `X-Forwarded-For`
- Set `UMBA_TRUST_PROXY=true` only when the proxy controls/overwrites `X-Forwarded-For`
- Block `/metrics` from the public internet (loopback or `UMBA_METRICS_TOKEN` only)
- Do not expose port 8088 directly; BackAI services publish no host ports
- Enforce HSTS and standard TLS hygiene at the proxy

Example Caddy:
```caddy
<staging-host> {
    reverse_proxy 127.0.0.1:8088
}
```

## 5. Health and readiness checks

| Endpoint | Expected | Meaning |
|----------|----------|---------|
| `GET /healthz` | `200 {"status":"ok"}` | Liveness, independent of BackAI |
| `GET /readyz` | `200 {"status":"ready","backai":true}` or `503 degraded` | Readiness; reports BackAI state accurately |
| `GET /api/umba/health` | `200 {"status":"ok","backai":true}` or `503 degraded` | Compose healthcheck / unauthenticated probe |
| `GET /metrics` | `401/403` from public edge; `200` with `UMBA_METRICS_TOKEN` | Prometheus metrics, not publicly exposed |

Readiness must **degrade to 503** when BackAI is unreachable — never report success when dependencies are down.

## 6. Database migrations and backup/restore

### Migrations

BackAI runtime runs boot-time migrations against Postgres (`AF_STACK_MIGRATE_DATABASE_URL`). The UMBA gateway schema (`workspaces`, `projects`, `workspace_providers`, `desktop_auth_*`, `gateway_usage_events`) is created idempotently by `umba/gateway/src/db.ts` at startup (`CREATE TABLE IF NOT EXISTS`).

### Backup

```bash
# 1. Stop writes / quiesce the gateway
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh down   # volumes preserved

# 2. Archive gateway data volume
docker run --rm -v umba_umba-data:/data:ro -v "$PWD":/backup \
  alpine tar czf /backup/umba-data-$(date +%F).tgz -C /data .

# 3. Dump Postgres (restricted role AF_STACK_APP_DB_PASSWORD)
umba/scripts/deploy.sh exec -T postgres pg_dumpall -U afstack_app \
  > backai-$(date +%F).sql

# 4. Archive env files separately (secrets)
tar czf /backup/umba-env-$(date +%F).tgz deploy/.env .umba/backai/.env
```

### Restore

1. Recreate volumes, unpack `umba-data` archive
2. Start Postgres only, import the SQL dump
3. Start runtime, customer-app, gateway
4. Restore must be consistent: SQLite workspace IDs match workspace directories and BackAI engine keys

**Never** back up or restore `UMBA_PROVIDER_ENCRYPTION_KEY` with the data archive — store it separately in a secret manager. Losing it makes encrypted provider secrets unrecoverable.

## 7. Security requirements for staging

- No development default credentials in exposed environments (override `afstack`/`afstack`, `change-me-*` defaults)
- No public exposure of databases (Postgres publishes no host ports; `ports: !reset []`)
- No production secrets in local development; use separate staging credentials
- `UMBA_PROVIDER_ENCRYPTION_KEY` stored in a secret manager, mode 600 on disk
- `deploy/.env` and `.umba/backai/.env` mode 600, never committed
- `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, `AF_STACK_APP_DB_PASSWORD` generated randomly by `fetch-backai.sh`
- Postgres superuser `afstack`/`afstack` is a pinned BackAI dev default — override before staging via `.umba/backai/.env` or operator override
- No Docker socket mounted into the gateway container; sandbox adapter set to `e2b` (disabled without key)
- Gateway `UMBA_ENV=production` only with HTTPS `UMBA_PUBLIC_URL` and valid encryption key (prod profile)

## 8. What could NOT be validated on this host

| Item | Reason |
|------|--------|
| Full `docker compose up -d` | No Docker CLI/daemon |
| BackAI runtime + customer-app builds | No Go, no Node |
| Postgres runtime | No Postgres binary |
| Linux engine binary in container | Built for darwin-arm64 only here |
| Live sign-in / real model call | No staging endpoint |
| End-to-end coding task | No staging gateway |

These remain **BLOCKED BY INFRASTRUCTURE** until a Linux host with Docker Compose is provisioned.
