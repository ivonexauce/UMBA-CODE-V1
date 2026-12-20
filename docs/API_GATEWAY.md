# API Gateway

The UMBA Gateway lives in `umba/gateway` (Bun/TypeScript, SQLite). It is the policy
enforcement point between desktop/web clients, BackAI and the workspace coding engines.

## Configuration

Key environment variables (`umba/gateway/src/config.ts`):

| Variable | Default | Notes |
| --- | --- | --- |
| `UMBA_ENV` / `NODE_ENV` | `development` | `production` enables fail-closed validation. |
| `UMBA_HOST` / `UMBA_PORT` | `0.0.0.0` / `8088` | Bind address/port (Compose publishes loopback only). |
| `UMBA_PUBLIC_URL` | `http://localhost:8088` | Exact origin; must be `https://` in production. |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | dev key file | Base64 32-byte AES key; required in production. |
| `UMBA_DATA_DIR` | `./data` | SQLite DB, workspaces, logs, dev key file. |
| `UMBA_BIN` | `umba` | Engine executable. |
| `UMBA_TRUST_PROXY` | `false` | Trust right-most `x-forwarded-for` / `cf-connecting-ip`. |
| `UMBA_DEFAULT_MODEL` | — | Optional default model ID. |
| `UMBA_EXTRA_MODELS` | — | Optional additional catalog entries. |
| `UMBA_DISABLE_MODELS_FETCH` | `true` | Do not fetch remote model metadata. |
| `UMBA_MAX_PROMPT_CHARS` | `100000` | Prompt size limit. |
| `UMBA_ENGINE_UID_BASE` | `20000` | Linux per-workspace UID base. |
| `UMBA_ENGINE_READY_TIMEOUT_MS` | `60000` | Engine startup timeout. |
| `UMBA_DESKTOP_*` | see [`AUTHENTICATION.md`](AUTHENTICATION.md) | Desktop auth client/redirect/TTLs. |
| `UMBA_API_RATE_LIMIT_PER_MINUTE` | `600` | Per-client and per-tenant fixed-window limit on `/api/umba/*`. |
| `UMBA_AUTH_RATE_LIMIT_PER_MINUTE` | `120` | Per-client limit on `/api/auth/*` relay. |
| `UMBA_DESKTOP_AUTH_RATE_LIMIT_PER_MINUTE` | `240` | Per-client limit on desktop-auth flow endpoints. |
| `UMBA_AUDIT_LOG` | `<UMBA_DATA_DIR>/audit.jsonl` | Append-only JSONL audit log (mode `0600`, rotates at 10 MiB to `.1`, redacted, query strings stripped). |
| `UMBA_METRICS_TOKEN` | — | Bearer/`x-metrics-token` required for `GET /metrics` (minimum 16 chars). Unset exposes `/metrics` only to loopback clients. |
| BackAI URLs (`UMBA_BACKAI_*` / config) | — | Runtime and customer-app endpoints. |

## HTTP surface

- `GET /` and `/console/*` — retained web console (strict CSP, no inline scripts).
- `GET /desktop-auth/authorize`, `/desktop-auth/callback`, `POST /api/desktop-auth/approve|deny|token|...`,
  `GET /api/desktop-auth/flow` — desktop account broker (PKCE S256, one-time codes, token rotation;
  rate-limited).
- `/api/auth/*` — relay to BackAI Better Auth (cookie auth). Mutations require exact same-origin.
- `GET /healthz` — liveness probe (`{status:"ok"}`, independent of BackAI).
- `GET /readyz` — readiness probe (`200` when BackAI runtime is healthy, `503 degraded` otherwise).
- `GET /api/umba/health` — unauthenticated health probe reporting `{status, backai}` only.
- `GET /metrics` — Prometheus text metrics (requests, auth failures, rate-limited requests, audit write
  failures, uptime, in-memory rate-limit window count); requires `UMBA_METRICS_TOKEN` when set,
  otherwise loopback only.
- `/api/umba/*` — authenticated API (bearer or cookie). Cookie-authenticated mutations require
  `Origin === UMBA_PUBLIC_URL` (`403 ORIGIN_NOT_ALLOWED` otherwise); bearer requests are exempt.
  Requests are rate-limited per client IP and per tenant; `429 RATE_LIMITED` responses include
  `Retry-After`, `x-ratelimit-limit`, `x-ratelimit-remaining`, and `x-ratelimit-reset`.
  Routes (see `umba/gateway/src/api.ts`):
  - `me`, `models`, `keys`, `keys/:keyId`
  - `usage?days=N` — gateway-observed usage counters (prompts, prompt characters, sessions created,
    retained 90 days) plus real BackAI `/api/v1/billing/meters` data when available; when BackAI
    billing is unavailable it reports `{available:false, reason}` instead of fabricating meters.
  - `workspaces`, `workspaces/:ws/projects`, `.../:projectId`
  - `.../files`, `.../files/content`, `.../files/write`, `.../git/status`, `.../git/diff`
  - `.../sessions` (create/list/get/patch/delete), `.../messages`, `.../prompt`, `.../model`,
    `.../interrupt`, `.../permission`, `.../diff`, `.../agent`
  - `workspaces/:ws/providers` CRUD
  - `.../agents`, `.../commands`, `.../skills`, `.../mcp` (list/put/delete), `.../config` (get/patch)

Every `/api/umba/*` request resolves identity first: a bearer header must be a valid desktop
access token (no cookie fallback on invalid token); otherwise the sanitized cookie is verified
with BackAI `whoami`. Tenant/workspace/project/session ownership is checked before any engine
or BackAI call.

## Security properties (Phase 4 hardening)

- Default build-agent permissions now require approval for `shell` and `external_directory`
  (and `.env` reads), enforced at the execution boundary (`permission.assert`).
- Workspace `engine_key`/`engine_password` are stored AES-256-GCM encrypted (`enc:v1:`) and
  legacy plaintext rows are migrated at startup; API responses never return them.
- Cookie-authenticated mutations on `/api/auth/*` and `/api/umba/*` require an exact same-origin
  `Origin` header; missing/cross-origin is rejected 403. Regression tests: `umba/gateway/test/security.test.ts`.
- Request hardening: JSON body limits (1 MiB / 4 MiB prompts), path traversal checks, git diff mode
  allowlist, provider/key validation, strict CSP and security headers, no CORS headers.
- Process-local fixed-window rate limiting on desktop-auth, auth proxy, and authenticated API
  routes, with trusted-proxy client extraction only when `UMBA_TRUST_PROXY=true`. Tests:
  `umba/gateway/test/hardening.test.ts`.
- Audit logging for mutations, denied/failed API/desktop-auth/auth-proxy calls, and desktop-auth
  authorize reads: mode `0600`, JSONL, 10 MiB rotation, secrets/passwords/tokens redacted, query
  strings and control characters stripped.
- Gateway usage ledger (`gateway_usage_events` in SQLite, 90-day retention) records prompt/session
  activity per tenant/workspace; BackAI billing meters are proxied only when BackAI returns them.
- Backup/restore CLI (`umba/gateway/src/backup.ts`): consistent `VACUUM INTO` SQLite snapshot plus
  workspaces/audit log, SHA-256 manifest + integrity verification, refuses path traversal/tampered
  manifests, restores only into empty or explicitly `--force` target, deliberately excludes
  `.encryption-key` (must be backed up separately in a secret manager).
- Engine isolation: one engine per workspace, loopback random port, random Basic Auth password,
  workspace-scoped env/config; on Linux as root runs under a unique unprivileged UID (`setpriv`).

## Testing

```bash
cd umba && bun test                 # gateway + desktop plugin tests (162 pass)
cd umba/gateway && bun test         # gateway suite only
umba/scripts/e2e-gateway.sh         # API E2E against a running gateway
```

## Backup and restore

```bash
# Stop the gateway or quiesce writes, then snapshot (default data dir: UMBA_DATA_DIR or ./data)
bun umba/gateway/src/backup.ts create /secure/backups/gateway-$(date +%Y%m%d)
bun umba/gateway/src/backup.ts verify /secure/backups/gateway-$(date +%Y%m%d)
# Restore into an empty directory, or pass --force to replace the target
bun umba/gateway/src/backup.ts restore /secure/backups/gateway-$(date +%Y%m%d) /restore/data
```

Store `UMBA_PROVIDER_ENCRYPTION_KEY` separately; backups intentionally omit the dev key file and
`.encryption-key`.

## Known limitations

Single instance, process-local in-memory rate limiting (not distributed), no log/metrics shipping
or alerting configured, SQLite storage, no per-workspace container resource limits, symlink escape
protection, and independent penetration testing not performed. See
[`SECURITY.md`](SECURITY.md) and [`V1_SECURITY_REPORT.md`](V1_SECURITY_REPORT.md).
