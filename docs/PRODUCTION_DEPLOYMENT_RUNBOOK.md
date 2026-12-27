# Production Deployment Runbook — BackAI + UMBA Gateway

**Date:** 2026-12-21
**Worktree / branch:** `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` (`production-hardening`)
**Status:** **NOT EXECUTED / BLOCKED** — this is a reproducible deployment plan derived from the
repository source, Compose overlays, and pinned BackAI configuration. No production gateway,
BackAI runtime, database, TLS reverse proxy, DNS record, or HTTPS origin exists today; the
pinned stack uses Postgres only (no Redis service).
No URL, hostname, credential, API key, or certificate is invented in this document; every
deployment-specific value is a placeholder that the operator must supply.

Local validation constraints while writing this runbook: the Docker CLI/daemon is not available
on this host (`command -v docker` fails), Postgres is not running, and no production credentials
exist. Therefore none of the commands below were executed end-to-end; they are grounded in
`deploy/compose.yaml`, `deploy/compose.prod.yaml`, `umba/scripts/deploy.sh`,
`umba/gateway/src/config.ts`, `umba/gateway/src/server.ts`, `umba/gateway/src/backup.ts`,
`umba/scripts/fetch-backai.sh`, and `.umba/backai/{docker-compose.yml,.env.example}` at pinned
BackAI commit `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`.

Related documents: [`DEPLOYMENT.md`](DEPLOYMENT.md), [`DOCKER_DEPLOYMENT.md`](DOCKER_DEPLOYMENT.md),
[`AUTHENTICATION.md`](AUTHENTICATION.md), [`BACKAI_INTEGRATION.md`](BACKAI_INTEGRATION.md),
[`SECURITY.md`](SECURITY.md), [`SECURITY_REASSESSMENT.md`](SECURITY_REASSESSMENT.md),
[`PRODUCTION_READINESS_REPORT.md`](PRODUCTION_READINESS_REPORT.md).

## 1. Architecture and production invariants

```text
Internet ──HTTPS──▶ operator reverse proxy (TLS, DNS, HSTS, WAF/edge limits)
                       │ 127.0.0.1:${UMBA_PORT:-8088}
                       ▼
              gateway container (umba-gateway, port 8088)
                ├─ /                     → UMBA Console static files
                ├─ /desktop-auth/*       → browser account handoff pages
                ├─ /api/auth/*           → customer-app:3000 (Better Auth)
                ├─ /api/desktop-auth/*   → PKCE/state/code/token broker
                ├─ /api/umba/*           → runtime:8080 (BackAI control plane)
                ├─ /healthz,/readyz,/api/umba/health
                ├─ /metrics              → Prometheus (token or loopback)
                └─ child UMBA engine     → 127.0.0.1:<random> per workspace, UID ≥ 20000
                       │ compose network only
                       ▼
        runtime (BackAI) ──▶ postgres (compose network only)
        customer-app (Better Auth) ──▶ postgres, runtime
```

Source-verified production invariants (do not weaken):

- The gateway is **single-instance**: its registry is SQLite on the `umba-data` volume, rate
  limiting is process-local, and workspace engines are local child processes. Do not run
  multiple gateway replicas or mount the same data volume into two gateways.
- `UMBA_ENV=production` and the `prod` profile require `UMBA_PUBLIC_URL` to be an
  `https://` origin with no path, credentials, query or fragment, and require a valid
  `UMBA_PROVIDER_ENCRYPTION_KEY`. The gateway validates configuration at startup and exits
  non-zero on invalid config (`umba/gateway/src/server.ts`, `config.ts`).
- `UMBA_PROVIDER_ENCRYPTION_KEY` must be base64 of exactly 32 bytes matching
  `^[A-Za-z0-9+/]{43}=$` (generate with `openssl rand -base64 32`). It encrypts provider
  secrets, workspace engine keys/passwords and session material at rest with
  AES-256-GCM/HKDF-derived per-record keys. The development `.encryption-key` file fallback is
  not permitted in production.
- The gateway publishes on `${UMBA_BIND_ADDR:-127.0.0.1}:${UMBA_PORT:-8088}`; keep it loopback
  and put the operator HTTPS reverse proxy in front. BackAI `postgres`, `runtime`,
  `customer-app` and excluded services publish no host ports in the overlay.
- BackAI's dashboard, agentfield, litellm, minio, supportdesk-agent and browser sidecar are
  moved to the explicit `umba-excluded` profile and are unsupported in the minimal UMBA stack.
- The pinned BackAI Compose stack has **no Redis service** and no Redis configuration; it uses
  Postgres for the suite and AgentField storage (`AGENTFIELD_STORAGE_MODE=postgres`). Do not
  assert or provision Redis for this stack unless a future BackAI module is verified to need it.
- The gateway container runs in the `prod` profile with a read-only root filesystem, tmpfs
  `/tmp`, `no-new-privileges`, all capabilities dropped except `CHOWN`, `DAC_OVERRIDE`,
  `FOWNER`, `KILL`, `SETGID`, `SETUID`, and JSON log rotation (10 MB × 5) for gateway, postgres,
  runtime and customer-app.
- The repo currently has **no deployed production origin**, no provider LLM credentials, no
  Stripe credentials, no managed Postgres, no TLS proxy, no WAF, no log/metric shipping and no
  alerting.

## 2. Prerequisites and ownership

| Item | Owner | Status today |
| --- | --- | --- |
| Linux host with Docker Engine + Compose v2 (Compose supports `!reset`/`!override`, use a recent Compose) | Infrastructure owner | Not provisioned |
| Public hostname + DNS record (e.g. `<public-host>`) and TLS certificate | Domain / infrastructure owner | Unknown / not provided |
| Operator HTTPS reverse proxy | Infrastructure owner | Not provisioned |
| Linux engine binary for the host architecture built from the release commit | Release engineer | Not built for production host (local `/opt/homebrew/bin` only) |
| Pinned BackAI checkout via `umba/scripts/fetch-backai.sh` | Deployer | Available locally only (`.umba` is untracked; do not commit or stage it) |
| Secret store for `deploy/.env`, `.umba/backai/.env` and `UMBA_PROVIDER_ENCRYPTION_KEY` | Security owner | Not provisioned |
| Real LLM gateway endpoint/token (`UMBA_LLM_REMOTE_URL`, `UMBA_LLM_REMOTE_TOKEN`) | Platform owner | Not provided |
| BackAI auth/session/KMS secrets; production Postgres credentials | Security / platform owner | Only generated dev values exist locally |
| Stripe keys + webhook secret (billing module is enabled by overlay) | Billing owner | Not provided |
| Optional object storage (S3-compatible) if file artifacts are required | Platform owner | Minimal profile excludes MinIO; not configured |
| Monitoring/alerting, backup storage, WAF/edge rate limiting | Operations / security | Not configured |

## 3. Configuration reference (what production must set)

### 3.1 `deploy/.env` (mode 600, never committed; template `deploy/.env.example`)

| Variable | Production value / requirement |
| --- | --- |
| `UMBA_DEPLOY_PROFILE` | `prod` (enables `deploy/compose.prod.yaml` and prod validation) |
| `UMBA_PUBLIC_URL` | Exact HTTPS origin of the deployment, e.g. `https://<public-host>`; no path/query/credentials. Used for Better Auth cookies/trusted origins and default `UMBA_DESKTOP_REDIRECT_URI` (`${UMBA_PUBLIC_URL}/desktop-auth/callback`). |
| `UMBA_BIND_ADDR` | `127.0.0.1` |
| `UMBA_PORT` | `8088` (default) |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | `openssl rand -base64 32` output; store separately in a secret manager; not backed up by the gateway backup command |
| `UMBA_TRUST_PROXY` | `true` **only** if the reverse proxy overwrites/controls `X-Forwarded-For` or `CF-Connecting-IP`; otherwise `false`. The gateway uses the right-most `X-Forwarded-For` entry then `CF-Connecting-IP`. |
| `UMBA_API_RATE_LIMIT_PER_MINUTE` | Default `600`; integer 1–100000, applied per client IP and per tenant on `/api/umba/*` |
| `UMBA_AUTH_RATE_LIMIT_PER_MINUTE` | Default `120`; `/api/auth/*` |
| `UMBA_DESKTOP_AUTH_RATE_LIMIT_PER_MINUTE` | Default `240`; desktop-auth public routes |
| `UMBA_AUDIT_LOG` | `/data/audit.jsonl` (persistent volume; mode 0600; rotates at 10 MiB to `.1`) |
| `UMBA_METRICS_TOKEN` | Optional but recommended: at least 16 characters, sent as `Authorization: Bearer <token>` or `X-Metrics-Token`. If unset, `/metrics` is served only to loopback client addresses — a host-local proxy can mask client address, so also block `/metrics` at the reverse proxy. |
| `UMBA_DESKTOP_CLIENT_ID` | Default `umba-code-desktop` |
| `UMBA_DESKTOP_REDIRECT_URI` | Optional; defaults to `${UMBA_PUBLIC_URL}/desktop-auth/callback` and must be HTTPS in production if set |
| `UMBA_DESKTOP_ACCESS_TTL_SECONDS` / `REFRESH` / `FLOW` / `CODE` | Defaults 900 / 2592000 / 600 / 120; positive integers |
| `UMBA_ENGINE_UID_BASE` | Default `20000`; each workspace engine gets base + slot |
| `UMBA_MAX_PROMPT_CHARS` | Default `100000` |
| `UMBA_DEFAULT_MODEL`, `UMBA_EXTRA_MODELS` | Optional; configure the catalog exposed to clients |
| `UMBA_LLM_ADAPTER` | `remote` for the minimal stack (default) |
| `UMBA_LLM_REMOTE_URL`, `UMBA_LLM_REMOTE_TOKEN` | Real BackAI remote `llm-chat-v1` gateway URL and bearer token; not provided in repo |
| `UMBA_ENGINE_BIN` | Path to the Linux engine binary used at image build (`packages/cli/dist/cli-linux-x64/bin/opencode` or arm64 equivalent); build before `docker compose build` |
| `UMBA_COMPOSE_PROJECT` | Optional project name (default `umba`) |
| `UMBA_DISABLE_MODELS_FETCH`, `UMBA_LOG_LEVEL`, `UMBA_ENGINE_READY_TIMEOUT_MS` | Optional; defaults `true`, `info`, `60000` |

### 3.2 `.umba/backai/.env` (mode 600, created by `fetch-backai.sh`, never committed)

`fetch-backai.sh` copies the pinned `.env.example`, sets `AF_STACK_MODE=saas`,
`AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true`, and generates random
hex values for `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY` (default `AF_STACK_KMS_PROVIDER=env`
raw 32-byte hex data key) and `AF_STACK_APP_DB_PASSWORD` if absent/placeholder. Review every
remaining placeholder before production. Key production requirements:

| Area | Variables / source facts |
| --- | --- |
| Postgres connection | `AF_STACK_DATABASE_URL` (runtime uses role `afstack_app` with `AF_STACK_APP_DB_PASSWORD`), `AGENTFIELD_STORAGE_POSTGRES_URL`, `AF_STACK_MIGRATE_DATABASE_URL`, customer-app `DATABASE_URL`. **Pinned BackAI compose still hardcodes Postgres superuser `POSTGRES_USER=afstack` / `POSTGRES_PASSWORD=afstack` and superuser URLs `postgres://afstack:afstack@postgres:5432/afstack`** — replace these dev credentials through an operator override/updated deployment before production. The repo does not yet include that override. |
| Auth | `AF_STACK_AUTH_SECRET` (set by fetch script; use a secret-manager value), `AF_STACK_AUTH_ADAPTER=better-auth` when chosen; customer-app `BETTER_AUTH_URL` is set by overlay to `UMBA_PUBLIC_URL`. Overlay sets `BETTER_AUTH_TRUSTED_ORIGINS` to `${UMBA_PUBLIC_URL},http://localhost:8088,http://127.0.0.1:8088`; review whether loopback origins should be removed for production (requires overlay change or explicit acceptance). |
| KMS / secrets | Default `AF_STACK_KMS_PROVIDER=env` + `AF_STACK_KMS_KEY` (hex data key). Production BYOK should use cloud KMS: set `AF_STACK_KMS_PROVIDER` to `aws` (`AF_STACK_AWS_KMS_KEY_ID`), `gcp` (`AF_STACK_GCP_KMS_KEY_NAME`) or `azure` (`AF_STACK_AZURE_KMS_*`) with the matching cloud credentials. Optional remote secrets adapter: `AF_STACK_SECRETS_ADAPTER=vault` and remote URL/token. |
| Modules | Overlay forces `AF_STACK_MODE=saas`, `AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true`. `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are commented in `.env.example`; billing needs real Stripe values or an explicit decision that billing features remain unavailable. |
| Sandbox | Overlay sets `AF_STACK_SANDBOX_ADAPTER=e2b` with no Docker socket and no E2B key; this disables BackAI's sandbox adapter gracefully while workspace commands run via the UMBA engine. |
| LLM gateway | Overlay sets `AF_STACK_LLM_GATEWAY_ADAPTER=${UMBA_LLM_ADAPTER:-remote}`, `AF_STACK_LLM_REMOTE_URL`, `AF_STACK_LLM_REMOTE_TOKEN` from `deploy/.env`. |
| Object storage | BackAI example points S3 at excluded `minio` (`http://minio:9000`, dev keys). The minimal stack removes MinIO; configure a real S3-compatible endpoint/credentials (`AF_STACK_S3_*`) if artifact storage is required, or document the limitation. |
| Optional | `AF_STACK_AGENTFIELD_PUBLIC_URL` (external AgentField link-outs); leave unset unless an externally reachable AgentField host exists. |

Never commit `deploy/.env`, `.umba/`, `.umba/backai/.env`, certificates, or secret values.

## 4. Reproducible deployment procedure

Run from the repository root of the approved release commit on the production host. Replace
placeholders in angle brackets; do not copy dev defaults.

### Step 1 — Build the Linux engine binary

```bash
# From the repository root on the production host (Bun on PATH; see docs/DEPLOYMENT.md)
bun install --frozen-lockfile
cd packages/cli
OPENCODE_TARGET=linux-x64 bun run build --skip-web-ui
# Use linux-arm64 on arm64 hosts and pass UMBA_ENGINE_BIN accordingly.
cd ../..
```

Confirm `packages/cli/dist/cli-linux-x64/bin/opencode` exists and runs on the host (`file`,
`--version`).

### Step 2 — Prepare pinned BackAI and env files

```bash
umba/scripts/fetch-backai.sh
chmod 600 deploy/.env .umba/backai/.env
```

Populate `deploy/.env` from `deploy/.env.example` and `.umba/backai/.env` as in section 3.
Use a secret manager / protected host editing session; never paste secrets into shell history
or CI logs. Keep `UMBA_PROVIDER_ENCRYPTION_KEY` stored separately in the secret manager.

### Step 3 — Validate Compose resolution (fails closed)

```bash
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh config >/dev/null
```

`deploy.sh` rejects non-HTTPS `UMBA_PUBLIC_URL` and a malformed/missing
`UMBA_PROVIDER_ENCRYPTION_KEY` before calling Compose. If this fails, fix configuration rather
than bypassing the wrapper.

### Step 4 — Build and start the stack

```bash
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh build gateway
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh up -d postgres runtime customer-app gateway
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh ps
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh logs --tail=100 gateway
```

Expected: postgres healthy, gateway healthy via `curl -fsS http://127.0.0.1:8088/api/umba/health`
inside the container; the `runtime` health depends on Postgres and BackAI boot migrations and
LLM remote reachability.

### Step 5 — Operator HTTPS reverse proxy and DNS/TLS

Configure DNS for `<public-host>` to the host, terminate TLS at the reverse proxy, and forward
to `http://127.0.0.1:8088`. Requirements:

- Proxied paths: `/`, `/api/*` (includes `/api/auth/*`, `/api/desktop-auth/*`, `/api/umba/*`),
  `/desktop-auth/*`. Do not strip the prefixes; preserve `Host` and protocol expectations.
- Overwrite/control `X-Forwarded-For` (or `CF-Connecting-IP`) at the proxy; set
  `UMBA_TRUST_PROXY=true` only when that is guaranteed. Do not pass client-supplied forwarding
  headers unchanged.
- Block `/metrics` from the public internet (allow only the monitoring network with
  `UMBA_METRICS_TOKEN` or loopback scrape). Block direct public access to BackAI
  runtime/customer-app/postgres (they publish no host ports).
- Allow request bodies up to the gateway limits (1 MiB default JSON/auth, 4 MiB prompts;
  website proxy caps 4 MiB) and streaming responses (disable proxy buffering where the proxy
  supports it; set read timeouts comfortably above the gateway's 120 s idle timeout for long
  engine prompts).
- Enforce HSTS and standard TLS hygiene at the proxy; the gateway itself does not terminate
  TLS.
- No exact proxy config is shipped in this repo; operators must supply and test it. No public
  origin exists yet, so this step is unverified.

### Step 6 — Configure the website gateway link (optional, separate approval)

The Hostinger website only proxies `/api/*` when `UMBA_GATEWAY_ORIGIN` is set to the gateway's
HTTPS origin. Deploying the website or changing its env requires authorization (see
[`WEBSITE_RELEASE_COMPARISON.md`](WEBSITE_RELEASE_COMPARISON.md)); currently it is unset and
returns `503 GATEWAY_NOT_CONFIGURED`.

## 5. Post-deploy verification

```bash
# Public health/readiness (through TLS proxy)
curl -fsS https://<public-host>/healthz                       # {"status":"ok"}
curl -fsS https://<public-host>/readyz                        # {"status":"ready","backai":true} or 503
curl -fsS https://<public-host>/api/umba/health
curl -sS -o /dev/null -w '%{http_code}\n' https://<public-host>/metrics   # expect 401/403 from public edge

# Metrics from allowed monitor with token
curl -fsS -H "Authorization: Bearer <UMBA_METRICS_TOKEN>" http://127.0.0.1:8088/metrics | head

# Origin enforcement on cookie mutations (no cookie = auth error, cross-origin origin = 403)
curl -sS -i -X POST https://<public-host>/api/umba/workspaces \
  -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{}' | head -20

# Rate-limit headers / 429 behavior after repeated calls to /api/auth/*
curl -sS -D - -o /dev/null https://<public-host>/api/auth/get-session

# Audit log (on host volume; mode 0600, JSONL, redacted, query strings stripped)
docker volume inspect umba_umba-data >/dev/null && echo volume-present
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh exec gateway \
  sh -c 'ls -l /data/audit.jsonl; tail -n 5 /data/audit.jsonl'

# Desktop auth pages and browser handoff smoke test
curl -fsS "https://<public-host>/desktop-auth/authorize?client_id=umba-code-desktop&redirect_uri=https%3A%2F%2F<public-host>%2Fdesktop-auth%2Fcallback&response_type=code&code_challenge=<pkce>&code_challenge_method=S256&state=<state>" | head
```

Also verify: a real desktop sign-in against the deployed origin, provider key creation/encryption
(masked in responses), workspace creation and engine spawn, `/api/umba/usage` availability
behavior, and that secrets never appear in logs or API responses. These end-to-end checks cannot
be completed without production credentials and a live deployment; they are **NOT EXECUTED**.

Monitoring to wire externally (not included): scrape `/metrics` with token, alert on
`/readyz` 503, `umba_gateway_audit_write_failures_total`, 429/5xx rates, gateway/postgres log
errors, disk usage for `umba-data` and Postgres volume. Log shipping/tracing/alerting are not
implemented in the repo.

## 6. Backup and restore

### 6.1 Gateway data (`umba-data` volume: SQLite registry, workspaces, audit log)

The gateway backup CLI is `umba/gateway/src/backup.ts`:
`backup.ts create <output-dir> [data-dir]`, `verify <backup-dir>`,
`restore <backup-dir> <data-dir> [--force]`. `create` uses SQLite `VACUUM INTO` for a consistent
snapshot, copies workspace files and the audit log, writes `backup-manifest.json` with file
SHA-256/sizes + SQLite integrity, and **intentionally excludes `.encryption-key`**.

Example using a host bind mount (quiesce writes or stop the gateway for a consistent workspace
copy; the CLI checks SQLite integrity):

```bash
mkdir -p backups && chmod 700 backups
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh stop gateway
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh run --rm --no-deps \
  -v "$PWD/backups:/backups" --entrypoint bun gateway \
  run src/backup.ts create "/backups/gateway-$(date -u +%Y%m%dT%H%M%SZ)"
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh up -d gateway
```

Verify before relying on a backup:

```bash
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh run --rm --no-deps \
  -v "$PWD/backups:/backups" --entrypoint bun gateway \
  run src/backup.ts verify /backups/<backup-dir>
```

Restore (gateway stopped; destination data dir must be empty unless `--force` is intentional):

```bash
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh stop gateway
# Restore into a fresh volume or clear the target data dir per backup.ts safety rules, then:
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh run --rm --no-deps \
  -v "$PWD/backups:/backups" --entrypoint bun gateway \
  run src/backup.ts restore /backups/<backup-dir> /data
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh up -d gateway
```

Store `UMBA_PROVIDER_ENCRYPTION_KEY` separately in the secret manager. Without the same key,
encrypted provider settings, workspace secrets and session records are unrecoverable. Rotate
and retain keys with the matching backups. Copy backups off-host and set restrictive
permissions (they contain tenant data and audit records).

### 6.2 Postgres (`afstack` and `agentfield` databases)

```bash
mkdir -p backups && chmod 700 backups
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh exec -T postgres \
  pg_dump -U afstack -Fc afstack > "backups/afstack-$(date -u +%Y%m%dT%H%M%SZ).dump"
UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh exec -T postgres \
  pg_dump -U afstack -Fc agentfield > "backups/agentfield-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Restore only into a matched stack version after quiescing runtime/customer-app/gateway, using
`pg_restore --clean --if-exists` (or into a fresh database) and validating migrations/schema.
Once production Postgres credentials replace the hardcoded dev credentials (section 3.2), adapt
`pg_dump -U` to the production superuser role.

No production backup has been taken and no restore drill has been executed.

## 7. Operations, security, and limitations

- **Secret management:** keep env files mode 600 on the host and in a secret manager; never
  commit `.env`/`.umba`; never print keys/tokens; rotate `AF_STACK_AUTH_SECRET`,
  Postgres passwords and provider keys on a documented schedule. Gateway encryption key rotation
  is manual/not automated.
- **Audit logging:** JSONL at `/data/audit.jsonl`, mode 0600, 10 MiB single rotation (`.1`),
  redacts sensitive fields and strips query strings; it is local only — ship/secure/retain it
  externally for production forensics. No audit export API/alerting exists.
- **Rate limiting:** process-local fixed windows (API/auth/desktop-auth) with `Retry-After` and
  `x-ratelimit-*` headers; not distributed. Add edge/WAF rate limiting at the reverse proxy.
- **Reverse proxy/trust:** a misconfigured `UMBA_TRUST_PROXY=true` or proxy that passes
  client-supplied `X-Forwarded-For` lets clients evade per-IP limits.
- **Single instance / availability:** one gateway + one Postgres on one host; no HA, no
  multi-replica, no zero-downtime deploy; plan a maintenance window and backups before upgrades.
- **Security testing:** independent penetration testing is **NOT IMPLEMENTED**; see
  [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md). No WAF, monitoring or alerting was executed in this
  environment.
- **BackAI hardening gaps:** the pinned BackAI stack is Beta/pre-alpha, retains dev-oriented
  Postgres credentials in its Compose file, has no idempotency keys and lacks production
  hardening; the missing production credential override must be closed before go-live.
- **TLS/compliance:** TLS, HSTS, certificate renewal, firewall/host hardening and data-retention
  policy are operator-owned and not supplied by this repo.

## 8. Rollback

1. Announce maintenance; stop ingress traffic at the reverse proxy (return maintenance response
   or remove DNS routing) to prevent partial writes.
2. Stop the stack: `UMBA_DEPLOY_PROFILE=prod umba/scripts/deploy.sh stop gateway runtime customer-app`.
3. Restore the previous known-good application/Compose revision (and image tag) and env files
   from the deployment record; keep the **same** `UMBA_PROVIDER_ENCRYPTION_KEY` associated with
   the restored data.
4. Restore gateway data with `backup.ts restore` (gateway stopped, empty target unless `--force`
   is intentional) and Postgres dumps with `pg_restore`; run `backup.ts verify` on the gateway
   backup before restoring.
5. Start `postgres`, `runtime`, `customer-app`, `gateway`; verify `/healthz`, `/readyz`,
   `/api/umba/health`, logs, audit log writes, and a desktop sign-in smoke test.
6. Re-enable ingress only after verification passes; record the incident/rollback reason and
   take fresh backups.

Rollback has not been drilled in this environment. A database backup taken before the upgrade
is mandatory because BackAI migrations run at boot.
