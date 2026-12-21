# UMBA CODE V1 — Phase A: Architecture & Dependency Assessment

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** A — Architecture and dependency assessment  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `32e61c75578a0c5df907769e1794c985c28fa257`  
**Status:** Complete — credential-independent assessment done; staging environment blocked by missing host tooling

---

## 1. Architecture findings

### 1.1 High-level data flow (dependency diagram)

```
┌─────────────────┐      PKCE S256 browser      ┌──────────────────┐
│   UMBA Desktop  │◄─────────────────────────────┤   UMBA Account   │
│  (Rune/Rust,    │      handoff (system browser)│   plugin         │
│   packages/     │                              │  (desktop half)  │
│   desktop)      │                              └─────────┬────────┘
└─────────┬───────┘                                        │
          │ desktop bearer token (umba_at_*)               │ HTTPS / cookie
          │  (stored in OS secure store)                   ▼
          ▼                           ┌──────────────────────────────┐
    ┌───────────────┐   HTTP (loopback)  │   UMBA Gateway           │
    │               │◄──────────────────►│  (Bun/SQLite, port 8088) │
    │   UMBA        │                    │  umba/gateway/             │
    │   Engine      │   HTTP (loopback)  │  • desktop-auth broker   │
    │  (compiled    │◄──────────────────►│  • /api/umba/* control   │
    │   OpenCode    │                    │    plane API             │
    │   CLI)        │   stdin/stdout     │  • per-workspace engine  │
    └──────┬────────┘                    │    spawn (setpriv UID)   │
           │                            └─────────┬────────────────┘
           │   OPENCODE_CONFIG_CONTENT            │ BackAI cookie / whoami
           │   (providers.backai + workspace      ▼
           │    providers, default model)      ┌──────────────┐
           ▼                                  │   BackAI     │
    ┌───────────────┐   OpenAI-compatible     │   Runtime    │
    │               │────────────────────────►│   (Go)       │
    │  LLM calls    │   (provider backai)      │  /api/v1/*   │
    └───────────────┘                          │  whoami      │
                                               │  llm/models  │
                                               │  me/keys     │
                                               │  billing/    │
                                               │   entitlements
                                               └──────┬──────┘
                                                      │ HTTPS / LLM remote protocol
                                                      ▼
                                               ┌──────────────┐
                                               │   LiteLLM    │
                                               │   (proxy)    │◄──── provider API keys
                                               └──────┬──────┘
                                                      │ upstream LLM API
                                                      ▼
                                               ┌──────────────┐
                                               │ AI Provider  │
                                               │ (OpenAI/     │
                                               │  Anthropic/  │
                                               │  …)         │
                                               └──────────────┘
```

### 1.2 Component responsibilities

| Component | Technology | Location | Role |
|-----------|-----------|----------|------|
| UMBA Desktop | Rune / Rust | `packages/desktop` | Native desktop UI, sessions, agents, tools, terminal, file editor |
| UMBA Account plugin | JS (Rune plugin) | `packages/desktop/plugins/umba-account/` | PKCE S256 browser handoff, token exchange/refresh, OS secure storage |
| UMBA Gateway | Bun / TypeScript / SQLite | `umba/gateway/` | Control plane, auth broker, workspace/project/session API, engine spawner |
| UMBA Engine | compiled OpenCode CLI | `packages/cli/dist/cli-*/bin/opencode` | Coding agent: sessions, prompts, file edits, git, tools |
| BackAI Runtime | Go | `.umba/backai/services/runtime` (external) | Identity (`whoami`), model catalog, API keys, billing/entitlements, LLM gateway |
| BackAI Customer-app | Next.js / Better Auth | `.umba/backai/apps/customer-app` (external) | Sign-up/sign-in/sign-out session cookies |
| LiteLLM | Python | `.umba/backai/services/` (external) | Upstream LLM provider proxy (OpenAI/Anthropic/etc.) |
| Postgres | pgvector:pg16 | `.umba/backai/docker-compose.yml` (external) | Tenant data, sessions, cost ledger |

### 1.3 How the customer journey maps to code

| Journey step | Code path |
|--------------|-----------|
| Launch desktop | `packages/desktop` Rune binary; reads `gatewayUrl` store (default `http://localhost:8088`) |
| UMBA Account sign-in | `umba-account` plugin → `/desktop-auth/authorize` → BackAI customer-app → gateway issues `umba_ac_` code → plugin exchanges for `umba_at_`/`umba_rt_` tokens in OS secure store |
| Access workspace | `GET /api/umba/workspaces` (desktop bearer token, no BackAI call needed) |
| Create project | `POST /api/umba/workspaces/:ws/projects` → `git init` + README + initial commit in workspace dir |
| Select model | `GET /api/umba/models` (BackAI catalog) → `POST /api/session/:sid/model` |
| Coding request | `POST /api/session/:sid/prompt` → engine `/api/session/:sid/prompt` |
| File changes | Engine writes files; gateway `GET …/files`, `GET …/git/diff` |
| Run tests | User runs in project dir; engine `shell` tool (default requires approval) |
| Restart / persist | SQLite `umba.sqlite` (workspaces, projects, sessions, desktop-auth tokens, mode 0600); engine sessions persist per workspace |

### 1.4 Environment variables (gateway)

| Variable | Default | Production requirement |
|----------|---------|------------------------|
| `UMBA_PUBLIC_URL` | `http://localhost:8088` | **Must be `https://` origin** (prod profile) |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | unset (dev key file) | **Base64-encoded 32 bytes** (prod profile) |
| `UMBA_BIND_ADDR` / `UMBA_PORT` | `0.0.0.0` / `8088` | Bind loopback behind reverse proxy |
| `BACKAI_RUNTIME_URL` | `http://runtime:8080` | BackAI runtime origin |
| `BACKAI_CUSTOMER_APP_URL` | `http://customer-app:3000` | BackAI customer-app origin |
| `UMBA_BIN` | `umba` | Path to compiled engine binary |
| `UMBA_DATA_DIR` | `./data` | SQLite DB, workspace dirs, audit log |
| `UMBA_DISABLE_MODELS_FETCH` | `true` | Keep catalog off the network |
| `UMBA_ENV` | `development` | `production` enables fail-closed validation |

### 1.5 Minimum services for a working staging environment

Per `deploy/compose.yaml` (UMBA overlay over pinned BackAI):

| Service | Required? | Purpose |
|---------|-----------|---------|
| `postgres` | **Yes** | Tenant data, sessions, cost ledger (pgvector:pg16) |
| `runtime` (BackAI Go) | **Yes** | Identity, models, keys, entitlements, LLM gateway |
| `customer-app` (Next.js) | **Yes** | Sign-up/sign-in session cookies (Better Auth) |
| `gateway` (UMBA Bun) | **Yes** | Control plane, engine spawner, desktop-auth broker |
| UMBA engine binary | **Yes** | Compiled OpenCode CLI per workspace |
| `litellm` | Only with real provider | Upstream LLM provider proxy (needs provider API keys) |
| `minio`, `agentfield`, `dashboard` | **No** | Excluded in minimal UMBA profile (`umba-excluded`) |

---

## 2. Host capability assessment (this machine)

| Tool | Status | Impact |
|------|--------|--------|
| `bun` 1.4.5 | ✅ at `~/.bun/bin/bun` | Gateway + tests runnable |
| `cargo` / `rustc` | ✅ | Desktop Rust crate builds possible |
| `curl` | ✅ | HTTP probing possible |
| `openssl` | ✅ | Key generation possible |
| `git` | ✅ | Version control |
| `python3` | ✅ | E2E script helper |
| `node` | ❌ MISSING | Cannot build BackAI customer-app (Next.js) |
| `npm` | ❌ MISSING | — |
| `go` | ❌ MISSING | Cannot build BackAI runtime |
| `postgres` / `psql` | ❌ MISSING | Cannot run Postgres locally |
| `docker` | ❌ MISSING | Cannot run Compose staging locally |
| `pg_ctl` / `initdb` | ❌ MISSING | — |

**Consequence:** A full BackAI staging stack **cannot be run locally on this host**. Phase B staging deployment is **BLOCKED BY INFRASTRUCTURE** until a Linux host with Docker Compose + Postgres is provisioned. All credential-independent engineering (gateway fixes, engine build, unit tests, regression tests) has been completed and verified.

---

## 3. Exact missing credentials / infrastructure for real AI execution

To demonstrate a real AI coding task end-to-end, the following must be provisioned by the account owner (none exist yet):

| Item | Purpose | Status |
|------|---------|--------|
| Linux host with Docker Compose v2 | Run BackAI staging stack | NOT PROVISIONED |
| PostgreSQL (pgvector:pg16) | BackAI tenant data | NOT RUNNING |
| BackAI runtime (Go) + customer-app (Next.js) | Identity + sign-in | NOT BUILT (no Go/Node) |
| LiteLLM + provider API key (e.g. OpenRouter/OpenAI/Anthropic) | Real LLM calls | NO CREDENTIAL SUPPLIED |
| `UMBA_PUBLIC_URL` (HTTPS origin) | Better Auth cookies, desktop redirect | NOT CONFIGURED |
| `UMBA_PROVIDER_ENCRYPTION_KEY` (base64 32 bytes) | Provider secret encryption | NOT GENERATED |
| Compiled Linux engine binary | Gateway container `UMBA_ENGINE_BIN` | Built for darwin-arm64 only; Linux not built on this host |
| macOS Developer ID + notarization | Signed installer | NO CREDENTIALS (0 keychain identities) |
| Windows Authenticode / Azure Trusted Signing | Signed installer | NOT IMPLEMENTED |
| GitHub `release` environment + reviewers | Protected publish gate | 0 environments, 0 secrets |

---

## 4. Credential-independent work completed (verified)

| Area | Result | Evidence |
|------|--------|----------|
| Gateway fixes (catalog cache, mergeModelCatalog, extra models, model default, route 400, project cleanup, files/write validation, secret masking, deleteProject, is_active precedence) | 16 tests pass | `umba/gateway/test/working-product.test.ts` |
| Full `umba` test suite | **178 pass, 0 fail, 2075 expects, 15 files** | `docs/evidence/mvp/gateway-tests.log` |
| CLI engine binary builds (darwin-arm64 Mach-O) | PASS | `packages/cli/dist/cli-darwin-arm64/bin/opencode` |
| Engine API `/api/info` + `/api/session` | PASS | `curl` → 200 with version/capabilities/session data |
| Gateway runs locally (`localhost:8088`) | PASS | `/healthz` → 200; `/readyz` → 503 degraded (BackAI unavailable, expected) |
| Desktop token → workspace → project → engine → session | PASS | Gateway HTTP flow with desktop `Bearer` token, no BackAI |
| Invalid token rejected (no cookie fallback) | PASS | 401 `INVALID_TOKEN` |

---

## 5. Immediate next steps (blocked until infrastructure provisioned)

1. **Provision a Linux host with Docker Compose v2** — required to run `umba/scripts/deploy.sh` and the BackAI staging stack.
2. **Generate staging credentials** — `UMBA_PROVIDER_ENCRYPTION_KEY`, `UMBA_PUBLIC_URL`, provider API key, BackAI secrets.
3. **Build the Linux engine binary** — `OPENCODE_TARGET=linux-x64 bun run build --skip-web-ui --skip-install` in `packages/cli`.
4. **Run BackAI staging** — `umba/scripts/fetch-backai.sh` + `UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh up -d`.
5. **Connect real AI provider** — configure `UMBA_LLM_REMOTE_URL`/`TOKEN` or LiteLLM provider keys.
6. **Execute real coding task** — end-to-end via gateway + desktop.
7. **Security review + external pentest** — per `docs/PENTEST_SCOPE.md`.

No push, merge, publish, deploy, DNS change, Hostinger modification, or production-credential change has been or will be made without explicit authorization.
