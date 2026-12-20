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
| BackAI URLs (`UMBA_BACKAI_*` / config) | — | Runtime and customer-app endpoints. |

## HTTP surface

- `GET /` and `/console/*` — retained web console (strict CSP, no inline scripts).
- `GET /desktop-auth/authorize`, `/desktop-auth/callback`, `POST /api/desktop-auth/approve|deny|token|...`,
  `GET /api/desktop-auth/flow` — desktop account broker (PKCE S256, one-time codes, token rotation;
  rate-limited).
- `/api/auth/*` — relay to BackAI Better Auth (cookie auth). Mutations require exact same-origin.
- `GET /api/umba/health` — unauthenticated health probe reporting `{status, backai}` only.
- `/api/umba/*` — authenticated API (bearer or cookie). Cookie-authenticated mutations require
  `Origin === UMBA_PUBLIC_URL` (`403 ORIGIN_NOT_ALLOWED` otherwise); bearer requests are exempt.
  Routes (see `umba/gateway/src/api.ts`):
  - `me`, `models`, `keys`, `keys/:keyId`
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
- Engine isolation: one engine per workspace, loopback random port, random Basic Auth password,
  workspace-scoped env/config; on Linux as root runs under a unique unprivileged UID (`setpriv`).

## Testing

```bash
cd umba && bun test                 # gateway + desktop plugin tests (148 pass)
cd umba/gateway && bun test         # gateway suite only
umba/scripts/e2e-gateway.sh         # API E2E against a running gateway
```

## Known limitations

Single instance, in-memory rate limiting on desktop-auth routes only, no gateway-wide
distributed rate limiting/metrics/audit export, SQLite storage, no per-workspace container
resource limits, symlink escape and independent penetration testing not performed. See
[`SECURITY.md`](SECURITY.md) and [`V1_SECURITY_REPORT.md`](V1_SECURITY_REPORT.md).
