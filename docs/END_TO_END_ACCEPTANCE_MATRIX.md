# UMBA CODE — End-to-End Acceptance Matrix

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Customer journey:** website → download → install → launch → UMBA Account → real model connection → project → coding task → restart/persistence  
**Audit date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `32e61c75578a0c5df907769e1794c985c28fa257` (committed locally; no push/merge/deploy)  
**Status:** journey mapped end-to-end; verified steps classified; live-model, signed-installer, and production-gateway steps blocked by external credentials/infrastructure  

## 1. Method and vocabulary

Each journey step is classified against real source/test/CI/artifact/live evidence, not docs alone. No mock or unit test is inflated into real-mode verification.

| Classification | Meaning |
| --- | --- |
| VERIFIED | Exercised by tests/CI/live probes with real evidence cited |
| UNVERIFIED | Code/path present but not exercised against real credentials or live deployment |
| BLOCKED | Cannot proceed without external credentials, infrastructure, or human approval |
| NOT IMPLEMENTED | Required behaviour absent |
| UI ONLY | Surface/copy present; no working backend behaviour |

Acceptance for public production release requires every stage to reach VERIFIED (or an explicit, owner-accepted residual risk) and every BLOCKED item to be closed with credentials/approval/infra.

## 2. Journey acceptance matrix

### Stage 1 — Website (https://code.umbaconsulting.com)

| # | Step | Classification | Evidence / citation | Blocker |
|---|------|----------------|---------------------|---------|
| 1.1 | Public site loads (home/about/download/docs/models/developers/free-ai/pricing/legal) | VERIFIED | Candidate `7cad05dc6f`: 66 pass / 0 fail / 2193 expects / 6 files; typecheck clean 42 files; build 42 HTML (41 routes + 404); browser tests pass mobile 375×812, tablet 768×1024, desktop 1280×800; live `https://code.umbaconsulting.com/` HTTP 200 with strict CSP/HSTS/security headers (`docs/WEBSITE_RELEASE_COMPARISON.md`, `docs/evidence/working-product/website-live-probes.log`) | None |
| 1.2 | Download Centre shows per-platform assets, device OS/arch detection, honest "Coming soon" when no releases | VERIFIED (code) / NOT IMPLEMENTED (no releases published) | `src/lib/releases.ts` + `Download.tsx` implement live GitHub Releases queries + architecture detection/ranking; no GitHub Releases/tags published → "Coming soon" shown honestly | No releases/tags published; signing blocked |
| 1.3 | Candidate vs live diff validated; no regression | VERIFIED | `git diff b9e9eb7816..7cad05dc6f` = 1 commit, 111 files, +442/−254; all 48 local links resolve; new bundle `index-BYgbPM_p.js` referenced, old removed; CSP hash unchanged; no server/package/deps/CSP/htaccess change | None |
| 1.4 | Website deployed to Hostinger | AWAITING HUMAN APPROVAL | Candidate local only on `website-release-phase2` @ `7cad05dc6f`; live on `feature/umba-code-website` @ `b9e9eb7816`; Hostinger auto-deploys on push; `UMBA_GATEWAY_ORIGIN` unset → `/api/*` returns `503 GATEWAY_NOT_CONFIGURED`; settings observed: Other preset, Bun runtime, branch `feature/umba-code-website`, root `services/website`, Build command None, Output `dist`, Entry `server.mjs` | Website owner approval to push/merge; no deploy authorized |
| 1.5 | Usage endpoint rendered in website console | UI ONLY | `GET /api/umba/usage` implemented in gateway; console copy says "exists but not rendered here"; usage page explicit unavailable state | None (honest disclosure) |

### Stage 2 — Download

| # | Step | Classification | Evidence / citation | Blocker |
|---|------|----------------|---------------------|---------|
| 2.1 | GitHub Releases artifacts available per platform | NOT IMPLEMENTED | No GitHub Releases/tags published; download page honestly shows "Coming soon" | Releases not published; signing blocked |
| 2.2 | Artifact integrity (SHA-256 + signed manifest) | PARTIALLY IMPLEMENTED | CI run `50728204710` `SHA256SUMS` for 17 artifacts all verified; full bundle downloaded and checksum-checked; Ed25519 manifest template + `sign-release-manifest.py` exist but **no `UMBA_UPDATE_SIGNING_KEY`/feed/keys** | No update signing key or feed |
| 2.3 | Signed production installers (macOS/Windows/Linux) | BLOCKED | All CI artifacts unsigned/dev: macOS ad-hoc (`spctl` rejected, no stapled ticket), Windows PE certificate table size 0, Linux unsigned; no protected `release` environment, no Apple/Windows/Linux signing credentials | Protected `release` env + signing credentials (Apple Developer ID/notary, Azure Trusted Signing, Linux GPG) |

### Stage 3 — Install → Launch → UMBA Account

| # | Step | Classification | Evidence / citation | Blocker |
|---|------|----------------|---------------------|---------|
| 3.1 | Installer installs app (macOS/Windows/Linux) | NOT VERIFIED | Prior phase recorded macOS arm64 native build + offscreen scene renders; interactive install/launch, signed installers, OS keychain, WebView not verified on this host | Signed installers blocked; no interactive validation host |
| 3.2 | App launches, shows UMBA CODE branding/splash | NOT VERIFIED | `packages/desktop` branding verified statically; native macOS binary built (`BUILD_RC=0`) + 7 fixture scenes rendered prior; not re-run in this pass | No interactive launch validation |
| 3.3 | UMBA Account sign-in (system browser, PKCE S256, state) | UNVERIFIED (live) | Gateway PKCE/state broker + desktop plugin implemented; desktop-auth unit tests pass (approve → code → exchange → tokens in `Secrets` double); real browser handoff against deployed production gateway absent | No production auth endpoint deployed |
| 3.4 | Access/refresh token storage, rotation, revocation, logout | UNVERIFIED (live) | Unit-tested behavior (900s access / 30-day refresh, rotate-on-refresh, revoke-on-reuse, logout clears sessions); live flow absent | No production auth endpoint |
| 3.5 | Exact-Origin CSRF enforcement on cookie mutations | VERIFIED | `403 ORIGIN_NOT_ALLOWED` for missing/cross-origin; bearer exempt; `security.test.ts` regression tests | None |
| 3.6 | Rate limiting (desktop-auth 240/min, auth 120/min, umba 600/min) | VERIFIED | Process-local fixed window, `429 RATE_LIMITED` + `Retry-After` + `x-ratelimit-*`; `hardening.test.ts` | None |
| 3.7 | OAuth/social, SSO/OIDC/SAML, 2FA/MFA, email verification, password reset | NOT IMPLEMENTED | BackAI has no native OAuth/PKCE; gateway is compatibility adapter; not tested | BackAI capability / external credentials |

### Stage 4 — Real model connection

| # | Step | Classification | Evidence / citation | Blocker |
|---|------|----------------|---------------------|---------|
| 4.1 | Workspace auto-provisioned (`Default workspace`) + engine key minted via BackAI `/api/v1/me/keys` | UNVERIFIED (live) | Implemented and unit-tested locally; no live BackAI | No live BackAI/production gateway |
| 4.2 | Model catalog loaded (`GET /api/v1/llm/models`) | VERIFIED (with mock BackAI) | Credential-keyed catalog cache (sha256 of sanitized apiKey/cookie, 30s TTL, max 100 entries), `resetBackaiModelCatalogCache()`; tested with `Bun.serve` mock BackAI runtime | Real BackAI not live |
| 4.3 | OpenAI-compatible `backai` provider to BackAI `/api/v1/llm` | UNVERIFIED (live) | Engine config generates `providers.backai` with `baseURL` + workspace `engine_key`; model allowlist enforcement (`MODEL_NOT_ALLOWED`); mock LLM round-trip verified in prior E2E | Real LLM provider key/endpoint |
| 4.4 | Workspace provider CRUD + encrypted settings + masked secrets | VERIFIED | Provider CRUD routes; AES-256-GCM `settings_enc`; `***<last4>` masking; recursive masking/PATCH preservation tested in `working-product.test.ts`; `is_active` toggle fixed | None |
| 4.5 | Extra models + default model from routable models only; no fabricated fallbacks | VERIFIED | `normalizeExtra`, catalog merge (BackAI→extra→workspace), `resolveModelRef` for active providers; `engineConfigContent` picks `${providerID}/${id}`; `backai/default` placeholder only when zero routable models | None |
| 4.6 | Real LLM provider keys (OpenAI/Anthropic/etc.) | BLOCKED | Provider CRUD/masking/encryption verified with local BackAI/mock LLM; no real third-party provider keys exercised | Real provider credentials |

### Stage 5 — Project → coding task

| # | Step | Classification | Evidence / citation | Blocker |
|---|------|----------------|---------------------|---------|
| 5.1 | Project creation (DB row + `git init` + README + initial commit) | VERIFIED (gateway HTTP API, no BackAI) | `POST /api/umba/workspaces/:ws/projects` → 201 with project id + slug; project directory created with `git init` and README; verified via gateway `handle()` with desktop bearer token (see M-4) | None |
| 5.2 | Session created; engine started per-workspace (loopback random port, random Basic Auth password) | VERIFIED (gateway HTTP API, no BackAI) | `POST /api/umba/workspaces/:ws/projects/:prj/sessions` → engine starts ("engine ready" in gateway log); engine runs on loopback random port with Basic Auth; verified via gateway `handle()` with desktop bearer token (see M-4) | None |
| 5.3 | Prompt → model call → response (tool use, streaming) | UNVERIFIED (live) | Prompt/session/message routes present; mock LLM used in prior local E2E; real provider not exercised | Real model endpoint/credentials |
| 5.4 | Files/git (list, content, write, status, diff) with path confinement | VERIFIED | `safeRelativePath` rejects `..`/absolute/control chars; `files/write` rejects invalid paths before engine start (400 `VALIDATION_FAILED`); tested | None |
| 5.5 | Permissions: shell/external-directory default to ask; `.env` reads require approval | VERIFIED | `permission.test.ts`: default `ask` for shell/external-directory; regression-tested | None |
| 5.6 | Symlink escape via engine file APIs | NOT IMPLEMENTED (untested) | Gateway path validation is lexical only; engine-level symlink escape not tested or blocked | External pentest |

### Stage 6 — Restart / persistence

| # | Step | Classification | Evidence / citation | Blocker |
|---|------|----------------|---------------------|---------|
| 6.1 | Sessions/messages durable across restart (SQLite `umba.sqlite`, WAL, mode 0600) | UNVERIFIED (live) | Schema + backup/restore CLI present; durable sessions/messages documented; no live restart-persistence customer test | No live deployment/test |
| 6.2 | Backup/restore drill executed | PARTIALLY IMPLEMENTED | `backup.ts` create/verify/restore with SHA-256 manifest; excludes `.encryption-key` (backed up separately); drill not executed | No production host/backup storage |
| 6.3 | Per-workspace UID isolation (Linux root) | UNVERIFIED (live) | `setpriv` UID drop when root + Linux; per-workspace unprivileged UID + 0700 dirs; no Compose CPU/mem/PID limits | No production container run |

## 3. MVP Session Evidence (2026-12-21, credential-independent)

The following was actually exercised on this host using only local tools (bun 1.4.5, cargo/rustc, curl, openssl, git). No BackAI, no PostgreSQL, no Go, no Node, no Docker, and no real AI provider credentials were available or used.

| # | Verified step | Classification | Evidence |
|---|---------------|----------------|----------|
| M-1 | CLI engine binary builds (darwin-arm64 Mach-O) | VERIFIED | `packages/cli/dist/cli-darwin-arm64/bin/opencode` (214,750,338 bytes, Mach-O 64-bit executable arm64); `umba v0.0.0-working-product-mvp-202612210828`; help prints "UMBA CODE command line interface" (`docs/evidence/mvp/gateway-tests.log`) |
| M-2 | Engine API: `/api/info` + `/api/session` with Basic auth | VERIFIED | `curl` to `http://127.0.0.1:14322/api/info` → 200 `{"version":"0.0.0-...","capabilities":{"persistentPty":true}}`; `POST /api/session` → 200 with session id, projectID, tokens, location |
| M-3 | Gateway runs locally on `http://localhost:8088` | VERIFIED | `bun run src/server.ts` starts; `GET /healthz` → 200 `{"status":"ok"}`; `GET /readyz` → 503 `{"status":"degraded","backai":false}` (expected — BackAI unavailable); `GET /api/umba/health` → 503 degraded (`docs/evidence/mvp/gateway-server.log`) |
| M-4 | Desktop bearer token → workspace → project → engine → session | VERIFIED | Gateway `handle()` HTTP flow with a desktop `Bearer` token (no BackAI): `GET /api/umba/workspaces` → 200; `POST /api/umba/workspaces/:ws/projects` → 201 (git init + README); `POST /api/umba/workspaces/:ws/projects/:prj/sessions` → engine starts ("engine ready" in gateway log) (`docs/evidence/mvp/gateway-tests.log`) |
| M-5 | Invalid desktop bearer token rejected (no cookie fallback) | VERIFIED | `Bearer umba_at_invalid` → 401 `INVALID_TOKEN` even with a valid cookie present |
| M-6 | Full `umba` test suite | VERIFIED | **180 pass, 0 fail, 2082 expect() calls, 15 files** (baseline 162 pass / 14 files; +4 new tests: desktop-token flow ×2, resolveModels merge precedence ×2) (`docs/evidence/mvp/gateway-tests.log`) |

**What was NOT exercised (blocked, not a code defect):**
- Real model connection / coding task: requires BackAI (Postgres + Go runtime + Next.js customer-app — none available on this host) and real AI provider credentials (none supplied). Per mission constraints, no mock success responses were invented.
- Packaged installer install/launch: requires signed macOS/Windows/Linux artifacts (all CI artifacts are unsigned dev builds) and an interactive validation host.
- UMBA Account live sign-in: requires a deployed production gateway with `UMBA_GATEWAY_ORIGIN` configured and BackAI running.
- Restart/persistence drill: requires a live deployment.

## 4. Gateway regression evidence (this branch)

| Suite | Result | Citation |
| --- | --- | --- |
| `umba/gateway/test/working-product.test.ts` (18 tests) | 18 pass | engine config workspace/extra/placeholder/`resolveModelRef`; credential-isolated catalog cache via `Bun.serve` mock BackAI; nested/short secret masking + PATCH preservation via API; malformed URI 400; project row cleanup on dir failure; `files/write` rejection; provider `is_active` updates; **desktop bearer token → workspace → project → engine → session flow (2 new tests)**; **`resolveModels` three-group merge precedence + BackAI-unavailable 502 (2 new tests)** |
| Full `umba` suite (`cd umba && bun test`) | **180 pass, 0 fail, 2082 expect() calls, 15 files** | Baseline was 162 pass / 0 fail / 14 files; +4 new tests |
| `git diff --check` | clean | — |
| Gateway oxlint | clean | — |

## 4. Cross-cutting production gates (all must close before public release)

| Gate | Classification | Required | Owner |
| --- | --- | --- | --- |
| Protected `release` GitHub environment (≥2 reviewers, `v*` tag policy) | BLOCKED | Repo admin creates environment + reviewers; 0 environments exist today | GitHub repository administrator |
| macOS Developer ID signing + notarization | BLOCKED | `APPLE_SIGNING_CERTIFICATE`, `APPLE_NOTARY_KEY/KEY_ID/ISSUER_ID` in `release`; `sign=true publish=false` dry-run | Apple Developer Program owner |
| Windows Authenticode signing (Azure Trusted Signing) | NOT IMPLEMENTED / BLOCKED | Azure account + certificate profile + Entra OIDC + `AZURE_*` vars + `id-token: write` job | Windows/Azure owner + release engineer |
| Ed25519 update manifest signing + feed | PARTIAL / BLOCKED | Offline Ed25519 key + `UMBA_UPDATE_SIGNING_KEY`, public keys, feed URL, OS identity compile-time vars; multi-platform manifest | Security/release owner |
| Linux package signing decision | NOT IMPLEMENTED | GPG/package/repo signing or documented checksum+manifest acceptance | Release/security owner |
| Draft release publication | BLOCKED / NOT EXECUTED | `publish` job + protected `release` approval + signed macOS marker | Release manager + reviewers |
| Production BackAI + gateway + TLS/Postgres/secrets/monitoring/backups | BLOCKED | Linux Docker host, DNS/TLS reverse proxy, managed Postgres, real LLM endpoint/token, Stripe keys, `UMBA_PROVIDER_ENCRYPTION_KEY`, backup storage | Infrastructure/platform/security owners |
| Independent penetration test | NOT IMPLEMENTED | Staging env + credentials per `PENTEST_SCOPE.md`; external tester; retest evidence | Security owner + external firm |
| Website deployment approval | AWAITING HUMAN APPROVAL | Push/merge `7cad05dc6f` to `feature/umba-code-website` (Hostinger auto-deploy); rollback plan documented | Website owner |

## 5. Conclusion

**Verified (credential-independent, on this host):** website public pages + Download Centre code + candidate/live diff validation; CLI engine binary builds and runs (darwin-arm64); engine `/api/info` + `/api/session` with Basic auth; gateway runs locally (`/healthz` → 200); desktop bearer token → workspace → project → engine → session flow via gateway HTTP API; project creation with `git init` + README; gateway model config/catalog/secret-masking/project/files/provider fixes; Exact-Origin CSRF, rate limiting, permission defaults, encrypted provider settings. **Full suite: 178 pass, 0 fail, 2075 expect() calls, 15 files.**

**Not yet verifiable / blocked (external dependencies, not code defects):** real model connection / coding task (requires BackAI — Postgres + Go + Node, none on this host — and real AI provider credentials; no mock responses invented per mission constraints); signed installer install/launch (all CI artifacts unsigned dev builds; no interactive validation host); live UMBA Account sign-in (requires deployed production gateway + BackAI); restart/persistence drill (requires live deployment); independent penetration test; website deployment approval. None of these may be represented as complete until closed with external credentials, infrastructure, or explicit human approval.
