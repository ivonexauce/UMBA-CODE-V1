# UMBA CODE V1 Architecture

UMBA CODE is a **desktop-first** native AI-powered software development environment by UMBA Consulting Engineers. It is a minimal rebrand and integration of upstream OpenCode (the coding engine and Rune desktop product) with one external open-source SaaS foundation, **BackAI**, used for account registration, authentication/identity, and session lifecycle. The engine is not reimplemented, the desktop experience is preserved, and the SaaS backend is not vendored into this repository.

See [`V1_PRODUCT_ARCHITECTURE_AUDIT.md`](V1_PRODUCT_ARCHITECTURE_AUDIT.md) for the requirement-to-implementation audit and [`V1_DESKTOP_UI_REPORT.md`](V1_DESKTOP_UI_REPORT.md) for the desktop branding/UI report.

## System shape

```text
UMBA CODE Desktop (OpenCode Desktop / Rune — preserved upstream product)
  ├─ existing sessions, agents, tools, terminal, editor, settings, updater
  ├─ plugin: umba-account (contract 1.21, capabilities: network + secrets)
  │    ├─ app half: PKCE S256, state, system-browser handoff, polling,
  │    │           token exchange/refresh/logout, OS secure credential store
  │    └─ window half: Settings › UMBA Account UI; never receives tokens
  └─ plugin: umba-lifecycle (contract 1.21, capability: process)
       ├─ app half: allow-listed Docker/Compose/Kubernetes/Helm argv plans
       └─ window half: previews, explanations, confirmation dialogs
                 │                                  │
   system browser (UMBA Account page)         gateway 127.0.0.1:8088 (HTTPS proxy in prod)
        │  GET /desktop-auth/authorize             │
        └─► gateway browser handoff ◄──────────────┘
              ├─ /api/auth/* ──► BackAI customer-app (Better Auth sign-up/in/session)
              ├─ /api/desktop-auth/* (poll, token, session, revoke, logout)
              └─ /api/umba/* ──► BackAI runtime (whoami, models, keys, entitlements)

UMBA Console (retained web/control-plane surface at gateway `/`)
   │  cookie or desktop bearer auth
   ▼
UMBA gateway (Bun, umba/gateway, container port 8088)
  • serves console static files and branded desktop-auth pages
  • proxies /api/auth/* to BackAI customer-app (Better Auth)
  • resolves tenant identity via BackAI runtime /api/v1/auth/whoami
  • implements the desktop authorization-code + PKCE compatibility broker
  • enforces tenant/workspace/project/session ownership
  • stores workspace/project registry and desktop-auth tables in SQLite
  • spawns one UMBA engine per workspace, dropping to a per-workspace
    Linux UID (setpriv) when running as root
  • proxies files, git, sessions, prompts, permissions, diffs
        │ Docker network (ports internal, host gateway bound to 127.0.0.1)
        ▼
BackAI minimal profile (Compose `base`, default)
  • customer-app:3000  Better Auth sign-up/in/out/session
  • runtime:8080       whoami, models, /me/keys, /api/v1/llm,
                       billing/entitlements, usage ledger
  • postgres:5432      RLS, tenants, users, cost events
  • LLM upstream / remote `llm-chat-v1` gateway
    (local dev: deterministic mock LLM in umba/dev/mock-llm.ts)
        │
        ▼
UMBA CODE engine (compiled OpenCode CLI, `umba serve`, loopback random port)
  • sessions, agents, tools, terminal, file edits, git
  • workspace-scoped HOME/cwd; random Basic Auth password
  • provider "backai" pointed at BackAI gateway with workspace tenant key
```

The gateway remains a single-instance Bun service. Docker Compose (`deploy/`) is the primary single-host deployment with `base`/`dev`/`prod` profiles; a Kubernetes manifest and Helm chart are advanced, optional, gateway-only artifacts that preserve the single-replica constraint (see [`V1_DOCKER_LIFECYCLE.md`](V1_DOCKER_LIFECYCLE.md) and [`V1_KUBERNETES_LIFECYCLE.md`](V1_KUBERNETES_LIFECYCLE.md)).

## Responsibilities and boundary

| Concern | Owner | Notes |
| --- | --- | --- |
| Desktop UI, sessions, agents, tools, terminal, editor | OpenCode Desktop / Rune | Preserved upstream product; only branding and two plugins added |
| Account registration, sign-in, sessions/cookies | BackAI customer-app (Better Auth) | Gateway only relays `/api/auth/*`; never stores passwords |
| Desktop OAuth-like handshake (PKCE/state/code/token) | UMBA gateway compatibility broker (`desktop-auth.ts`) | BackAI has no native OAuth2/PKCE authorization server; only real BackAI endpoints are used underneath |
| Desktop tokens at rest | OS secure credential store (`Secrets`) | App half of `umba-account`; window half and snapshots never contain tokens |
| Tenant identity | BackAI runtime `/api/v1/auth/whoami` | Verified server-side on every `/api/umba/*` request for cookie or bearer |
| Users, tenants, API keys, scopes | BackAI | Workspace engine keys minted via `POST /api/v1/me/keys` with `llm:read`, `llm:write` |
| Model catalog and authorization | BackAI | Gateway reads `/api/v1/llm/models`; unauthorized model IDs rejected with `MODEL_NOT_ALLOWED` |
| Prompts → model calls → usage/cost | BackAI LLM gateway | Engine uses OpenAI-compatible provider pointed at `${BACKAI_RUNTIME_URL}/api/v1/llm`; BackAI attributes events to tenant |
| Plans, entitlements, usage views | BackAI | Console Account panel displays `/api/v1/billing/entitlements?tenant=<id>` |
| Model-provider credentials | UMBA gateway SQLite (`settings_enc`) | AES-256-GCM encrypted at rest with `UMBA_PROVIDER_ENCRYPTION_KEY`; separate from BackAI account auth and never sent through the desktop identity flow |
| Workspaces, projects, file/Git/session UX | UMBA gateway + console | Gateway owns mapping tables and filesystem layout; workspace cloud sync not implemented in V1 |
| Coding agent loop, tools, file edits, terminal, git | OpenCode engine | Unmodified core behaviour; only configuration and branding differ |
| Docker / Kubernetes developer assistance | `umba-lifecycle` desktop plugin | Optional, allow-listed argv only, explicit confirmation, no socket/credential UI |

No custom agent orchestration, control plane, IDE framework, or second AI engine is introduced. BackAI's dashboard, AgentField control plane, LiteLLM sidecar, MinIO, SupportDesk agent, and browser sidecar are excluded from the minimal profile (moved to an explicit `umba-excluded` Compose profile).

## Desktop plugins

| Plugin | Path | Contract / capabilities | Purpose |
| --- | --- | --- | --- |
| `umba-account` | `packages/desktop/plugins/umba-account/` | contract `1.21`; capabilities `network`, `secrets`; `plugin.toml` | Settings › UMBA Account sign-in via system browser, PKCE/state polling, token exchange/refresh/revocation, OS secure credential store, token-free window snapshots. |
| `umba-lifecycle` | `packages/desktop/plugins/umba-lifecycle/` | contract `1.21`; capability `process`; `plugin.toml` | Optional Settings › Lifecycle page with allow-listed Docker/Compose and Kubernetes/Helm actions, previews/explanations, explicit confirmation, typed `production` for prod-sensitive targets, credential-free manifest/values generation. |

Both plugins are hot-reloadable CommonJS JavaScript under `packages/desktop/plugins/`, split into an app-half controller and a window-half UI. The pure planner modules (`docker.js`, `k8s.js`, `guard.js`, `auth.js`) contain no Electron/OS bindings and are exercised by Bun tests under `umba/tests` (desktop policy in `packages/desktop/AGENTS.md` prohibits automated Rust tests there).

## Desktop authentication broker

BackAI does not expose native OAuth 2.0 Authorization Code + PKCE endpoints. Rather than inventing non-existent BackAI endpoints, the gateway plays a small compatibility adapter role:

1. `GET /desktop-auth/authorize` validates the public client (`umba-code-desktop`), exact registered redirect (`${UMBA_PUBLIC_URL}/desktop-auth/callback`), PKCE `S256` challenge, and `state`; stores a pending flow (`desktop_auth_flows`) with TTL and renders a branded browser page.
2. The browser signs in/creates an account through existing BackAI Better Auth routes relayed under `/api/auth/*`.
3. `POST /api/desktop-auth/approve` (same-origin; requires a sanitized BackAI session cookie verified with runtime `whoami`) approves the flow with `{tenantId, userId}`, stores an encrypted copy of the BackAI session cookie and the SHA-256 hash of a one-time `umba_ac_` code, and redirects to `/desktop-auth/callback?code=...&state=...`.
4. The desktop plugin polls `GET /api/desktop-auth/poll?state=...` for `approved` + code, then exchanges at `POST /api/desktop-auth/token` with `grant_type=authorization_code` and its PKCE verifier. The gateway validates bindings/hash/expiry, marks the code used once, creates a session (`desktop_auth_sessions`), and returns opaque `umba_at_` access (900 s default) and `umba_rt_` refresh (30 days default) tokens plus sanitized account info; only SHA-256 token hashes are stored (`desktop_auth_tokens`).
5. `/api/umba/*` accepts either the bearer access token or browser cookie; an invalid bearer returns `401 INVALID_TOKEN` with no cookie fallback. Refresh rotates the pair and revokes the session on reuse or invalid BackAI session; logout/revoke clear sessions and best-effort call BackAI sign-out.

Full protocol, lifetimes, security properties, and BackAI readiness assessment are in [`V1_BACKAI_AUTHENTICATION.md`](V1_BACKAI_AUTHENTICATION.md).

## Data and storage layout

Gateway data directory (`UMBA_DATA_DIR`, default `./data` locally, `/data` in the container):

```text
$UMBA_DATA_DIR/
  umba.sqlite                 workspace/project registry + provider settings + desktop-auth tables (mode 0600, WAL)
  logs/engine-<workspace>.log engine stdout/stderr
  workspaces/<workspace-id>/
    home/                     per-workspace HOME/XDG dirs for the engine
    tmp/                      per-workspace TMPDIR
    projects/<project-slug>/  isolated git repository (README + initial commit)
```

SQLite tables:

- `workspaces(id, tenant_id, name, created_at, slot, engine_key, engine_password)` — `slot` maps to engine UID `UMBA_ENGINE_UID_BASE + slot`; `engine_key` is the BackAI tenant API key used by that workspace's engine; `engine_password` is a random 48-hex-character engine Basic Auth password.
- `projects(id, workspace_id, tenant_id, name, slug, created_at)` — unique slug per workspace.
- `provider_settings(...)` / `settings_enc` — per-workspace provider configuration and AES-256-GCM encrypted provider keys (`encryptSecret`/`decryptSecret`).
- `desktop_auth_flows`, `desktop_auth_sessions`, `desktop_auth_tokens` — pending browser handoff flows, desktop sessions (encrypted BackAI session cookie), and hashed opaque tokens.

The console never receives `engine_key` or `engine_password`; provider secrets are returned masked (`***<last4>`). Desktop access/refresh tokens are stored by the desktop app in the OS credential store and by the gateway only as hashes.

## Request flows

1. **Desktop account sign-in**: Settings › UMBA Account → Sign in opens the system browser at `/desktop-auth/authorize?...`; Better Auth sign-up/sign-in happens through the gateway proxy to BackAI customer-app; the plugin polls, exchanges PKCE, and stores tokens in `Secrets` (see broker section above).
2. **Console sign-up / sign-in**: console posts to `/api/auth/sign-up/email` or `/api/auth/sign-in/email`; gateway proxies `/api/auth/*` to BackAI customer-app and relays `Set-Cookie`.
3. **Session bootstrap**: `GET /api/umba/me` → gateway resolves identity from cookie or desktop bearer, strips operator cookies, calls BackAI `whoami`, returns tenant/user IDs and entitlements. `GET /api/umba/models` returns BackAI's model list and the picked default. `GET /api/umba/workspaces` auto-provisions a `Default workspace` for a tenant with none, minting a BackAI tenant key for the engine.
4. **Project creation**: `POST /api/umba/workspaces/:ws/projects` creates the DB row and `git init`s the project directory with a README and initial commit.
5. **Engine start**: first project operation starts `umba serve --hostname 127.0.0.1 --port <free port>` with a generated v2 config (`providers.backai` using `@opencode/ai/providers/openai-compatible`, `baseURL = BACKAI_RUNTIME_URL/api/v1/llm`, `apiKey = workspace.engine_key`, models from the BackAI catalog; default model; `update: disable`; `share: disabled`). The engine runs in the workspace directory with workspace-scoped HOME/XDG/TMPDIR and `OPENCODE_SERVER_PASSWORD`.
6. **Sessions, messages, prompts, permissions**: every session route first loads the tenant-scoped workspace and project, then calls `GET /api/session/:id` on the engine and rejects with 404 unless the session's `location.directory` equals or is inside the project directory. Prompts, interrupts, model changes, permission replies, and diffs are relayed to the engine.
7. **Files and Git**: `GET .../files`, `.../files/content?path=`, `.../git/status`, `.../git/diff` validate the relative path (no `..`, absolute paths, or control characters) and query the engine with `location[directory]` pinned to the project directory.
8. **API keys**: `/api/umba/keys` relays list/create/revoke to BackAI `/api/v1/me/keys` with scopes `["llm:read","llm:write"]`.
9. **Provider management**: workspace provider CRUD (`/api/umba/workspaces/:ws/providers...`) stores provider settings/keys encrypted in gateway SQLite, isolates by tenant/workspace, returns masked secrets, and restarts workspace engines when active providers change. Provider secrets do not flow through BackAI identity endpoints.

## Desktop lifecycle plugin boundary

`umba-lifecycle` runs only allow-listed actions through `Process.RunAsync` with validated argv (no shell interpolation, no arbitrary flags):

- Docker/Compose: version/info/ps/images/volumes/networks/inspect/container logs/compose config/ps/logs (read-only), build/run/compose build/up/stop/down/remove container/volume/network (confirmed; destructive annotated; `compose-down` omits `--volumes` so named volumes persist).
- Kubernetes/Helm: kubectl/helm versions, context/cluster info, namespaces/deployments/pods/services/events/logs/rollout status/validate/helm lint/helm template (read-only/local), scale/rollback/apply/helm upgrade (explicit confirmation).
- Mutating actions against production-looking targets (environment `production` or prod-like context/namespace names) require typing `production` exactly. Kubeconfig/credential contents are never edited or displayed; Docker socket exposure is absent; helper manifest/Helm-values generators emit credential-free output with a separate-secrets comment.

## Console UI

`umba/gateway/console` is a build-free vanilla ES module single-page app: auth tabs (sign in / create account), workspace selector and creation, project list and creation, sessions tab (session list, chat transcript with tool calls and permissions, model selector, prompt composer), files tab (browse + read-only preview), git tab (status + working diff), API keys modal, provider management, and account modal (tenant/user IDs, plan/entitlements JSON, authorized models, sign out). It renders with DOM text nodes only (no `innerHTML`), uses no inline scripts/styles, and is served with a strict Content-Security-Policy. The console is a retained web surface, not the primary product interface.

## Repository layout (UMBA additions)

```text
packages/desktop/plugins/
  umba-account/       app.js, auth.js, flow.js, init.js, plugin.toml, locales/en.json
  umba-lifecycle/     app.js, flow.js, docker.js, k8s.js, guard.js, init.js, plugin.toml, locales/en.json
umba/
  gateway/            Bun gateway, console, desktop-auth broker + gateway tests
  dev/mock-llm.ts     deterministic local BackAI remote-protocol mock LLM (dev/test only)
  scripts/            fetch-backai.sh, deploy.sh, e2e-gateway.sh
  tests/              Bun tests for desktop plugins, branding, deploy/K8s/Helm (umba/tests)
deploy/
  compose.yaml        base overlay over pinned BackAI compose (minimal profile)
  compose.dev.yaml    optional dev overlay (source watch mounts, loopback ports, mock LLM)
  compose.prod.yaml   optional production hardening overlay (HTTPS URL requirement, read-only rootfs, cap drop, log rotation)
  Dockerfile.gateway  gateway + Linux engine binary image
  .env.example        deployment variables
  k8s/umba-code.yaml  optional hardened single-replica Kubernetes manifest
  charts/umba-code/   optional Helm chart (gateway only)
docs/                 V1 reports, UI audit evidence, upstream/branding/dev/deploy/security/limitations docs
```

Branding changes touch upstream asset/string files (enumerated in `BRANDING_CHANGES.md`); the upstream engine core stays structurally intact.

## Deployment profiles

| Profile | Selection | Content |
| --- | --- | --- |
| `base` (default) | unset or `UMBA_DEPLOY_PROFILE=base` | Minimal stack: `postgres`, `runtime`, `customer-app`, `gateway`; internal BackAI ports/volumes reset (no Docker socket); gateway published on `127.0.0.1:${UMBA_PORT:-8088}`; other BackAI services under `umba-excluded`. |
| `dev` | `UMBA_DEPLOY_PROFILE=dev` | Adds gateway source watch mounts, loopback BackAI ports, and `mock-llm`; explicitly not for shared/production use. |
| `prod` | `UMBA_DEPLOY_PROFILE=prod` | Requires `UMBA_PUBLIC_URL` as an `https://` origin; gateway read-only rootfs, tmpfs `/tmp`, `no-new-privileges`, drop `ALL` + minimal six caps for `setpriv` engine UID switching; JSON log rotation. TLS terminated by operator reverse proxy. |

Kubernetes manifest and Helm chart package only the gateway (advanced, optional; BackAI and ingress/TLS external) with identical securityContext/probes and `replicas: 1` / `Recreate` / ReadWriteOnce persistence. See `V1_KUBERNETES_LIFECYCLE.md`.

## Delivery lifecycle (Create → Develop → Build/test → Containerize → Orchestrate → Deploy/operate)

- **Create**: upstream OpenCode source at the pinned commit is imported as the root snapshot of a clean single-root `main` history (UMBA commits authored by `ivonexauce`); full upstream history is retained locally on the `upstream-history` branch and the `upstream` remote (`anomalyco/opencode`), not on `origin`.
- **Develop**: branding is applied in place; the desktop account/lifecycle plugins, gateway desktop-auth broker, console, deploy profiles, Kubernetes/Helm artifacts, scripts and tests are added under `packages/desktop/plugins/`, `umba/` and `deploy/`.
- **Build/test**: the engine is compiled with Bun (`packages/cli`), the gateway runs with Bun, desktop plugins/branding/deploy are tested under `umba/tests`, gateway unit tests under `umba/gateway/test` (combined `cd umba && bun test`: 131 tests across 10 files), desktop workspace guardrails (`cd packages/desktop && bash scripts/guardrails.sh`, 14/14), and `umba/scripts/e2e-gateway.sh` exercises the API journey against a running stack.
- **Containerize**: `deploy/Dockerfile.gateway` packages Bun, git, util-linux (`setpriv`), the gateway source/broker/console, and a Linux engine binary (no Docker CLI/socket); BackAI services use the pinned upstream Dockerfiles/images.
- **Orchestrate**: primary is the Docker Compose overlay (`deploy/compose.yaml` + `compose.dev.yaml`/`compose.prod.yaml`) using `!reset`/`!override` to drop privileged mounts and host port exposure; advanced optional Kubernetes manifest (`deploy/k8s/umba-code.yaml`) and Helm chart (`deploy/charts/umba-code`, validated with `helm lint`/`helm template` and `kubectl --dry-run=client`; not live-deployed in V1).
- **Deploy/operate**: `umba/scripts/fetch-backai.sh` and `umba/scripts/deploy.sh` prepare and run the selected profile; TLS, backups/restore, monitoring and secret rotation are documented in `DEPLOYMENT.md` and the `V1_*` reports (not all executed in V1; see `V1_RELEASE_READINESS.md`).
