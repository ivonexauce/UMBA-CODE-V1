# Security

This document describes the security model of UMBA CODE V1, what the gateway and deployment enforce, and what remains unverified. It is not a substitute for an independent security review.

## Trust boundaries

- **Browser / UMBA Console**: untrusted. The console is a static single-page app served by the gateway; all authorization is enforced server-side. Hiding UI controls is never used as a security control.
- **UMBA gateway** (`umba/gateway`): the policy enforcement point between browser clients and both the SaaS backend (BackAI) and the coding engine. It verifies identity with BackAI on every `/api/umba/*` request and checks tenant/workspace/project/session ownership before proxying to an engine.
- **BackAI** (`postgres`, `runtime`, `customer-app`): owns users, credentials, sessions/cookies, tenants, API keys, model catalog, LLM gateway, usage/cost ledger, plans/entitlements. Only the gateway is published to the host; BackAI services are reachable only on the Docker Compose network.
- **UMBA engine** (rebranded OpenCode CLI): executes agent sessions, tools, shell commands, file edits, terminal, and Git operations inside the project/workspace directory. It is spawned per workspace by the gateway on a loopback-only random port with a random Basic Auth password.
- **LLM upstream**: reached only through BackAI's LLM gateway (`/api/v1/llm`) using the workspace's scoped tenant key.

## Authentication

- Sign-up, sign-in, sign-out, and session retrieval use BackAI customer-app Better Auth endpoints under `/api/auth/*` (email + password in V1 tests). The gateway relays these requests to `BACKAI_CUSTOMER_APP_URL` with a header allowlist (`cookie`, `content-type`, `accept`, `accept-language`, `origin`, `referer`, `user-agent`, `x-forwarded-*`), `redirect: manual`, a 20 s timeout, and returns only `content-type`, `location`, and `Set-Cookie` headers. The gateway never sees or stores passwords.
- The browser holds the Better Auth session cookie on the gateway origin. The console uses `fetch(..., { credentials: "same-origin" })`; it stores only UI selection IDs (workspace, project, session, model) in `localStorage` — no tokens or secrets.
- Every `/api/umba/*` request is authenticated server-side:
  1. The `Cookie` header is sanitized (`sanitizeCookie`): only cookie parts that are not `backai-operator.*` / `__Secure-backai-operator.*` are forwarded, so operator console cookies cannot be replayed into the tenant API.
  2. The gateway calls BackAI runtime `GET /api/v1/auth/whoami` with the sanitized cookie (15 s default timeout).
  3. `401`/`403`/missing `authenticated`/`tenant_id`/`user_id` → `401 UNAUTHENTICATED`; backend network failure or 5xx → `503 SAAS_UNAVAILABLE`. Requests are never processed without a tenant identity.
- `GET /api/umba/health` is unauthenticated by design (container health probe); it calls BackAI runtime `whoami` with a 2.5 s timeout and reports only `{status, backai}`.
- Sign-out is proxied to BackAI; the cookie is cleared by Better Auth. No separate gateway session store exists.

## Authorization and tenant isolation

- **Workspace ownership**: `loadWorkspace` queries SQLite by `(tenant_id, workspace_id)`. A workspace ID belonging to another tenant returns `404 WORKSPACE_NOT_FOUND` (no existence leak).
- **Project ownership**: `loadProject` loads the tenant-scoped workspace, then loads the project and additionally checks `project.tenant_id === identity.tenantId`; mismatches return `404 PROJECT_NOT_FOUND`.
- **Session ownership**: every session route calls `verifySession(engine, projectDirectory, sid)`, which validates the session ID format (`^[A-Za-z0-9_-]{4,96}$`), loads the session from the engine, and requires the session's `location.directory` to equal the project directory or be inside it. A session that belongs to another project in the same tenant (or does not exist) returns `404 SESSION_NOT_FOUND`. The session list filters the engine's session list to sessions located in the project directory.
- **Project creation**: project slugs are derived with `slugify` (lowercase alphanumerics and hyphens, max 40 chars, unique per workspace) and directories are created by the gateway under the workspace root, never from raw user path input.
- **Model authorization**: session creation and model change require the requested model ID to be in the BackAI model catalog (`GET /api/v1/llm/models`, using the user's cookie with a fallback to the workspace key); otherwise `400 MODEL_NOT_ALLOWED`. Independently, the engine's generated configuration only defines the `backai` provider with the catalog's models and the workspace's scoped tenant key, so the engine cannot call any model outside the workspace's catalog even if a gateway check is bypassed. If the catalog fetch fails for a model change, the gateway forwards to the engine, which rejects unknown models itself.
- **API keys**: `/api/umba/keys` proxies list/create/revoke to BackAI `/api/v1/me/keys` with the user's cookie. Created keys request only `["llm:read","llm:write"]`; key IDs for deletion must be UUIDs. Key secrets are returned by BackAI once to the signed-in user for display/copy and are not logged or persisted by the gateway.
- **Workspace engine keys**: when a tenant gets its first workspace, the gateway mints a BackAI tenant key named `umba-engine-<workspaceId>` with scopes `["llm:read","llm:write"]` and stores it in `workspaces.engine_key` in `umba.sqlite` (mode 0600). It is never returned by an API response or log line; it is only passed to that workspace's engine process via `OPENCODE_CONFIG_CONTENT`.
- **Entitlements**: `/api/umba/me` includes `entitlements` fetched from BackAI `/api/v1/billing/entitlements?tenant=<tenantId>` with the user's cookie. Displaying plan/entitlements is informational; model allowlisting is the enforcement point implemented in the gateway.

## Input validation and request hardening

- JSON bodies are parsed by `readJson`: rejects bodies over the limit (1 MiB default, 4 MiB for prompts; 413 `PAYLOAD_TOO_LARGE`), rejects non-object JSON (400 `INVALID_JSON`), and returns `{}` for empty bodies.
- Strings: `requireString` trims and enforces length bounds; `optionalString` enforces max length; agent names must match `^[A-Za-z0-9_-]+$`; prompt text is limited to `UMBA_MAX_PROMPT_CHARS` (default 100,000) and must be non-empty.
- Paths: `/files`, `/files/content` and related routes validate paths with `safeRelativePath`: rejects absolute paths (`/`, `\`), any `..` segment (both `/` and `\` separators), control characters, and paths over 1024 characters; `.` segments and duplicate separators are normalized. Path segments are URL-encoded individually for engine requests. Traversal is rejected with `400 VALIDATION_FAILED`.
- Git diff mode is restricted to `working`, `branch`, or `committed`; other diff parameters are truncated to 200 chars.
- Message pagination `limit` is clamped to 1..200.
- Unknown routes return `404 NOT_FOUND`; unknown methods on known paths fall through to 404 (no directory listing or file system serving beyond the explicit static map).

## Browser / HTTP hardening (console and gateway)

- Static file serving is an explicit allowlist map (`/`, `/assets/styles.css`, `/assets/app.js`, etc.) — no general filesystem serving.
- All console and static responses include:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `X-Frame-Options: DENY`
- API JSON responses set `Cache-Control: no-store`.
- The console renders with DOM text nodes (`document.createTextNode` / textContent) and attaches events with `addEventListener`; it contains no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, or inline event-handler attributes. Unit tests in `umba/gateway/test/console.test.ts` guard these invariants and the CSP-compatible self-hosted assets.
- The gateway emits no CORS headers (no `Access-Control-Allow-Origin`), so browsers block cross-origin reads of API responses. There is no custom CSRF-token layer on `/api/umba/*`; state-changing requests rely on the Better Auth session cookie's browser SameSite behavior and the JSON content type. CSRF behavior was not independently penetration-tested.

## Deployment hardening

- **Port exposure**: only the `gateway` service publishes a port, and by default only on `127.0.0.1:${UMBA_PORT:-8088}:8088` (`UMBA_BIND_ADDR=127.0.0.1`). The compose overlay uses `ports: !reset []` on `postgres`, `runtime`, and `customer-app`, so BackAI internal ports (3000, 8080/9090, 5432) are not published to the host.
- **No Docker socket**: the overlay resets `runtime` volumes (`volumes: !reset []`), dropping BackAI's base mounts including `/var/run/docker.sock`, app config, and workload modules. The gateway image contains no Docker CLI or socket. BackAI's sandbox adapter is set to `e2b` with no E2B key so BackAI starts cleanly without a sandbox; project commands run in the UMBA engine instead.
- **TLS**: the gateway has no TLS listener. Production deployment requires an operator-supplied reverse proxy terminating HTTPS on the same host and forwarding to `127.0.0.1:${UMBA_PORT}`; set `UMBA_PUBLIC_URL=https://…` so Better Auth issues cookies for the HTTPS origin (`BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS` in the overlay). Do not expose the gateway port directly to the internet. TLS/reverse-proxy deployment was not executed in V1 tests.
- **Secrets**: `.umba/backai/.env` and `deploy/.env` are gitignored; `fetch-backai.sh` creates the BackAI env file with mode 600 and generates random `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, and `AF_STACK_APP_DB_PASSWORD`. Keep `deploy/.env` mode 600 as well. Never commit either file.
- **Database roles**: BackAI runtime connects with the restricted `afstack_app` role (random `AF_STACK_APP_DB_PASSWORD`) and enforces Postgres row-level security for multi-tenancy; the runtime refuses to start as a role that bypasses RLS when multi-tenancy is enabled. The pinned BackAI compose still defines the Postgres superuser role `afstack` with the upstream development password `afstack`; in the V1 overlay Postgres is internal-only (no host port), but operators should change the superuser password before first initialization for hardened production use (not automated in V1; see `DEPLOYMENT.md`).
- **Logging**: gateway logs are structured JSON to stdout/stderr with workspace/project IDs and error messages; prompt text, cookies, API keys, and engine passwords are not logged by gateway code. Engine stdout/stderr goes to `/data/logs/engine-<workspaceId>.log`. BackAI services log to Docker. Review logs before enabling debug modes or exposing them externally.

## Engine and workspace isolation

- Each workspace gets a dedicated engine process spawned as `umba serve --hostname 127.0.0.1 --port <random free port>` with:
  - a random 48-hex-character Basic Auth password (`randomBytes(24)`) passed via `OPENCODE_PASSWORD`/`OPENCODE_SERVER_PASSWORD`; all gateway→engine calls send `Authorization: Basic ...`;
  - workspace-scoped `HOME`, `XDG_*`, and `TMPDIR` directories (`workspaces/<ws>/{home,tmp}`);
  - `OPENCODE_CONFIG_CONTENT` containing only the BackAI provider with the workspace engine key and catalog models, `update: "disable"`, `share: "disabled"`.
- **Linux container UID isolation**: when the gateway runs as root on Linux (the Docker image default), `canSwitchUid()` is true. Workspace directories are recursively owned by UID/GID `UMBA_ENGINE_UID_BASE + slot` (unique slot per workspace, default base 20000) with mode `0700`, and the engine process is started through `setpriv --reuid <uid> --regid <uid> --clear-groups`. Each workspace engine therefore runs as a different unprivileged UID and cannot read other workspaces' directories (0700) or the gateway's SQLite registry (owned by root, mode 0600). `setpriv` comes from `util-linux`, installed in `deploy/Dockerfile.gateway`.
- **Non-Linux / non-root development**: on macOS or when the gateway is not root, UID switching does not apply and engines run as the gateway user (mitigated only by directory permissions and workspace path scoping). This is a development limitation; real multi-tenant deployment must use the Docker image/root configuration or equivalent OS isolation.
- **Engine command execution**: an agent's shell/terminal tools run commands as the engine process user inside the workspace environment. The engine is the coding agent and is intentionally powerful within its workspace/container; the container boundary, per-workspace UID, and gateway path validation are the isolation controls. Docker resource limits (CPU/memory/PIDs) are not configured in V1 compose.
- **Symlinks**: the gateway validates file paths lexically (`safeRelativePath`) and pins engine requests to the project directory, but it does not resolve symlinks itself. Symlink handling by the engine's file read/list API was not tested for escape outside the workspace; treat projects created by tenants as tenant-controlled content. For untrusted tenants, add filesystem-level confinement (separate bind mounts/volumes per workspace or engine sandboxing) before hostile multi-tenant hosting.

## Security-relevant verification performed in V1

Executed against the local BackAI + gateway + engine + mock LLM stack (`umba/scripts/e2e-gateway.sh`, 18 checks, plus manual curl/browser verification):

- anonymous request → `401 UNAUTHENTICATED`;
- cross-tenant workspace access → `404 WORKSPACE_NOT_FOUND`;
- cross-tenant session prompt → `404` (tenant B cannot reach tenant A's workspace/project/session);
- same-tenant cross-project session access → `404 SESSION_NOT_FOUND` (verified in earlier curl pass);
- unauthorized model ID at session creation and model change → `400 MODEL_NOT_ALLOWED`;
- path traversal `path=../../` on file listing → `400 VALIDATION_FAILED`;
- file and git routes succeed only for the owning tenant's project;
- workspace engine keys minted with `llm:read` + `llm:write` scopes, listed via BackAI `/api/me/keys` response, never returned by gateway APIs;
- Compose config rendering verified: internal services have no host ports, runtime has no volumes (no Docker socket), gateway published only on `127.0.0.1:${UMBA_PORT}`;
- console static invariants unit-tested (17 tests total across `umba/gateway/test`), including CSP-compatible assets and absence of HTML injection sinks;
- compiled engine binary version/help branding verified after rebuild (see `UPSTREAM_OPENCODE.md`).

Not verified / out of scope in V1: independent penetration test, CSRF testing, TLS/reverse-proxy setup, real multi-tenant load, symlink escape testing, container breakout testing, OAuth/social login/2FA/email-verification flows, live billing/Stripe, BackAI dashboard/AgentField/LiteLLM/MinIO paths, Docker resource limits. See `KNOWN_LIMITATIONS.md`.
