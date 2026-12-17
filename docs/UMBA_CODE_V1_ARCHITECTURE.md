# UMBA CODE V1 Architecture

UMBA CODE is a minimal rebrand of upstream OpenCode (the coding engine) paired with one external open-source SaaS backend, BackAI, for identity, tenancy, API keys, model catalog/authorization, usage attribution, and entitlements. The engine is not reimplemented and the SaaS backend is not vendored into this repository.

## System shape

```
Browser (UMBA Console)
   │  HTTPS (reverse proxy in production)
   ▼
┌──────────────────────────────────────────────────────────────────────┐
│ UMBA gateway  (Bun, umba/gateway, container port 8088)               │
│  • serves console static files                                       │
│  • proxies /api/auth/* to BackAI customer-app (Better Auth)          │
│  • resolves tenant identity via BackAI runtime /api/v1/auth/whoami   │
│  • enforces tenant/workspace/project/session ownership               │
│  • stores workspace/project registry in SQLite (/data/umba.sqlite)   │
│  • spawns one UMBA engine per workspace, dropping to a per-          │
│    workspace Linux UID (setpriv) when running as root                │
│  • proxies files, git, sessions, prompts, permissions, diffs         │
└───────┬──────────────────────────────────┬───────────────────────────┘
        │ Docker network                   │ 127.0.0.1:<random port> per engine
        ▼                                  ▼
┌───────────────────────────────┐   ┌──────────────────────────────────┐
│ BackAI minimal profile        │   │ UMBA CODE engine                 │
│  • customer-app:3000          │   │ (compiled OpenCode CLI,          │
│    Better Auth sign-up/in/out │   │  `umba serve`)                   │
│  • runtime:8080               │   │  • sessions, agents, tools,      │
│    whoami, models, /me/keys,  │   │    terminal, file edits, git     │
│    LLM gateway (/api/v1/llm), │   │  • workspace-scoped HOME/cwd     │
│    billing/entitlements,      │   │  • Basic auth with per-workspace │
│    usage ledger               │   │    random password               │
│  • postgres:5432              │   │  • provider "backai" pointed at  │
│    RLS, tenants, cost events  │   │    BackAI gateway with the       │
└───────────────┬───────────────┘   │    workspace tenant API key      │
                │ remote / litellm  └──────────────────────────────────┘
                ▼
        LLM upstream / remote llm-chat-v1 gateway
        (local dev: deterministic mock LLM in umba/dev/mock-llm.ts)
```

Container deployment lives in `deploy/`; local development runs the same gateway from source.

## Responsibilities and boundary

| Concern | Owner | Notes |
| --- | --- | --- |
| Sign-up, sign-in, sessions/cookies | BackAI customer-app (Better Auth) | Gateway only relays `/api/auth/*` and never stores passwords |
| Tenant identity | BackAI runtime `/api/v1/auth/whoami` | Verified server-side on every `/api/umba/*` request |
| Users, tenants, API keys, scopes | BackAI | Workspace engine keys are minted through `POST /api/v1/me/keys` with `llm:read`, `llm:write` |
| Model catalog and authorization | BackAI | Gateway reads `/api/v1/llm/models`; unauthorized model IDs are rejected with `MODEL_NOT_ALLOWED` |
| Prompts → model calls → usage/cost | BackAI LLM gateway | Engine uses an OpenAI-compatible provider pointed at `${BACKAI_RUNTIME_URL}/api/v1/llm`; BackAI attributes events to the tenant |
| Plans, entitlements, usage views | BackAI | Console Account panel displays `/api/v1/billing/entitlements?tenant=<id>` |
| Workspaces, projects, file/Git/session UX | UMBA gateway + console | Gateway owns mapping tables and filesystem layout |
| Coding agent loop, tools, file edits, terminal, git | OpenCode engine | Unmodified core behaviour; only configuration and branding differ |
| Tenant/workspace/project/session authorization | UMBA gateway | Backend enforcement, not dependent on UI state |

No custom agent orchestration, control plane, IDE framework, or second AI engine is introduced. BackAI's dashboard, AgentField control plane, LiteLLM sidecar, MinIO, and browser sidecar are not part of the minimal profile.

## Data and storage layout

Gateway data directory (`UMBA_DATA_DIR`, default `./data` locally, `/data` in the container):

```
$UMBA_DATA_DIR/
  umba.sqlite                 workspace/project registry (mode 0600, WAL)
  logs/engine-<workspace>.log engine stdout/stderr
  workspaces/<workspace-id>/
    home/                     per-workspace HOME/XDG dirs for the engine
    tmp/                      per-workspace TMPDIR
    projects/<project-slug>/  isolated git repository (README + initial commit)
```

SQLite tables:

- `workspaces(id, tenant_id, name, created_at, slot, engine_key, engine_password)` — `slot` is unique and maps to engine UID `UMBA_ENGINE_UID_BASE + slot`; `engine_key` is the BackAI tenant API key used by that workspace's engine; `engine_password` is a random 48-hex-character engine Basic Auth password.
- `projects(id, workspace_id, tenant_id, name, slug, created_at)` — unique slug per workspace.

The console never receives `engine_key` or `engine_password`. API keys shown in the API keys panel come from BackAI `/api/v1/me/keys` on demand.

## Request flows

1. **Sign-up / sign-in**: console posts to `/api/auth/sign-up/email` or `/api/auth/sign-in/email`. Gateway proxies `/api/auth/*` to BackAI customer-app and relays `Set-Cookie`. The cookie belongs to the gateway origin.
2. **Session bootstrap**: `GET /api/umba/me` → gateway strips operator cookies, calls BackAI `whoami`, returns tenant/user IDs and entitlements. `GET /api/umba/models` returns BackAI's model list and the picked default. `GET /api/umba/workspaces` auto-provisions a `Default workspace` for a tenant with none, minting a BackAI tenant key for the engine.
3. **Project creation**: `POST /api/umba/workspaces/:ws/projects` creates the DB row and `git init`s the project directory with a README and initial commit.
4. **Engine start**: first project operation starts `umba serve --hostname 127.0.0.1 --port <free port>` with a generated v2 config (`providers.backai` using `@opencode/ai/providers/openai-compatible`, `baseURL = BACKAI_RUNTIME_URL/api/v1/llm`, `apiKey = workspace.engine_key`, models from the BackAI catalog; default model; `update: disable`; `share: disabled`). The engine runs in the workspace directory with workspace-scoped HOME/XDG/TMPDIR and `OPENCODE_SERVER_PASSWORD`.
5. **Sessions, messages, prompts, permissions**: every session route first loads the tenant-scoped workspace and project, then calls `GET /api/session/:id` on the engine and rejects with 404 unless the session's `location.directory` equals or is inside the project directory. Prompts, interrupts, model changes, permission replies, and diffs are relayed to the engine.
6. **Files and Git**: `GET .../files`, `.../files/content?path=`, `.../git/status`, `.../git/diff` validate the relative path (no `..`, absolute paths, or control characters) and query the engine with `location[directory]` pinned to the project directory.
7. **API keys**: `/api/umba/keys` relays list/create/revoke to BackAI `/api/v1/me/keys` with scopes `["llm:read","llm:write"]`.

## Console UI

`umba/gateway/console` is a build-free vanilla ES module single-page app: auth tab (sign in / create account), workspace selector and creation, project list and creation, sessions tab (session list, chat transcript with tool calls and permissions, model selector, prompt composer), files tab (browse + read-only preview), git tab (status + working diff), API keys modal (create/list/revoke, one-time secret display), and account modal (tenant/user IDs, plan/entitlements JSON, authorized models, sign out). It renders with DOM text nodes only (no `innerHTML`), uses no inline scripts/styles, and is served with a strict Content-Security-Policy.

## Repository layout (UMBA additions)

```
umba/
  gateway/            Bun gateway + console + unit tests
  dev/mock-llm.ts     deterministic local BackAI remote-protocol mock LLM (dev/test only)
  scripts/            fetch-backai.sh, deploy.sh, e2e-gateway.sh
deploy/
  compose.yaml        overlay for pinned BackAI compose (minimal profile)
  Dockerfile.gateway  gateway + Linux engine binary image
  .env.example        deployment variables
docs/                 this documentation set
```

Branding changes touch upstream asset/string files (enumerated in `BRANDING_CHANGES.md`); the upstream engine core stays structurally intact.

## Delivery lifecycle (Create → Develop → Build/test → Containerize → Orchestrate → Deploy/operate)

- **Create**: upstream OpenCode source at the pinned commit is imported as the root snapshot of a clean single-root `main` history (UMBA commits authored by `ivonexauce`); full upstream history is retained locally on the `upstream-history` branch and the `upstream` remote (`anomalyco/opencode`), not on `origin`.
- **Develop**: branding is applied in place; the gateway, console, deploy overlay, scripts and tests are added under `umba/` and `deploy/`.
- **Build/test**: the engine is compiled with Bun (`packages/cli`), the gateway runs with Bun, unit tests live in `umba/gateway/test`, and `umba/scripts/e2e-gateway.sh` exercises the full API journey against a running stack.
- **Containerize**: `deploy/Dockerfile.gateway` packages Bun, git, the gateway source, the console, and a Linux engine binary; BackAI services use the pinned upstream Dockerfiles.
- **Orchestrate**: the minimal profile is expressed as a Docker Compose overlay (`deploy/compose.yaml`) using the pinned BackAI compose file, with `!reset`/`!override` to drop privileged mounts and host port exposure. No Kubernetes manifests are shipped in V1; the container images are ordinary OCI images suitable for a later orchestration step (see `DEPLOYMENT.md`).
- **Deploy/operate**: `umba/scripts/fetch-backai.sh` and `umba/scripts/deploy.sh` prepare and run the stack; TLS is expected from an operator-provided reverse proxy; health, logging, persistence and backup guidance are in `DEPLOYMENT.md`.
