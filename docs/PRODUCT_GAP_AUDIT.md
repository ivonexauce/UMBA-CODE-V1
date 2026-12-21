# UMBA CODE — Product Gap Audit

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Audit date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `32e61c75578a0c5df907769e1794c985c28fa257`
**Baseline commits referenced:** upstream OpenCode `e5d6b2769452a1043975da2828190c829e465f56`; BackAI `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`; CI run `50728204710` success; production-hardening baseline `b6769025af`
**Status:** source-level gap audit complete; gateway defects fixed + regression suite committed; residual gaps classified

## 1. Method and vocabulary

Every customer-facing area was audited against real source/UI/backend/config/tests, not docs alone. Classifications:

| Classification | Meaning |
| --- | --- |
| IMPLEMENTED AND VERIFIED | Code present and exercised by tests/CI/live probes with real evidence |
| IMPLEMENTED BUT NOT VERIFIED | Code present; not exercised against real credentials/live deployment |
| PARTIALLY IMPLEMENTED | Exists in source but missing a required production step |
| UI ONLY | Surface/copy present; no working backend behaviour |
| PLACEHOLDER | Stub or honest "not available" statement; no behaviour |
| NOT IMPLEMENTED | Required capability absent |
| BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | Cannot proceed without external credentials, infra, or human approval |

Evidence paths are cited per area. The customer journey is: website → download → install → launch → UMBA Account → real model connection → project → coding task → restart/persistence.

## 2. Gateway fixes implemented in this branch (uncommitted)

Source: `umba/gateway/src/{engine.ts,api.ts,db.ts}` + new test `umba/gateway/test/working-product.test.ts`; verified `176 pass, 0 fail, 2065 expect() calls, 15 files` (baseline `162 pass / 14 files`); `git diff --check` clean.

| Fix | File | What changed | Customer impact |
| --- | --- | --- | --- |
| Credential-keyed bounded BackAI catalog cache | `engine.ts` | `catalogCache` is now a `Map` keyed by sha256 of sanitized `apiKey` or `cookie`; 30s TTL; max 100 entries (evicts oldest); exported `resetBackaiModelCatalogCache()` | Workspace engine keys and operator cookies no longer share a single stale catalog; prevents cross-tenant/model-catalog confusion |
| `mergeModelCatalog` + `normalizeExtra` | `engine.ts` | New exported helpers; later groups replace earlier duplicate model IDs; `extraModels` normalized to full `NormalizedModel` shape | Predictable catalog precedence (BackAI → extra → workspace); extra models get correct capabilities/cost defaults |
| `resolveModels`/`startEngine` include extra + workspace models | `engine.ts` | `resolveModels` merges `[backai, extraModels, workspaceModels]`; `startEngine` builds config from `mergeModelCatalog(backai, extraModels, workspaceModels)` | Extra models and active workspace providers are actually configured into the engine |
| `engineConfigContent` default from routable models only | `engine.ts` | Default model selected from routable models (BackAI or active workspace provider IDs); sets `model` as `${providerID}/${id}`; injects `backai/default` placeholder **only** when zero routable models | No fabricated fallback models in empty-workspace/provider sessions; engine stays startable with an explicit placeholder |
| `resolveModelRef` accepts active workspace providers for extra models | `engine.ts` | Resolves extra models backed by an active workspace provider; rejects orphans | Session model selection honors extra models tied to active providers |
| Malformed percent-encoding → 400 VALIDATION_FAILED | `api.ts` | `matchRoute` wraps `decodeURIComponent` in try/catch; throws `HttpError(400, "VALIDATION_FAILED")` inside the existing try | Malformed route segments rejected cleanly instead of uncaught errors |
| `createProject` row cleanup on dir failure | `api.ts` | When `createProjectDir` fails, the inserted project row is deleted via `deleteProject` | No orphaned project rows when project directory creation fails |
| `files/write` path validation before engine start | `api.ts` | Rejects empty/root/absolute/traversal paths with 400 `VALIDATION_FAILED` before `ensureEngine` | Path-confinement enforced early; no engine started for invalid writes |
| Recursive secret masking + PATCH preservation | `api.ts` | `isSecretSettingKey`/`maskSecretValue`/`maskSettings`/`preserveMaskedSecrets` handle nested objects/arrays; expanded secret-key tokens (`authorization`, `credential(s)`, `cookie(s)`, `passphrase`, `signature`, `private`, `certificate`, `bearer`, …); short secrets `≤8` chars mask as `***`, longer as `***`+last4 | Provider API keys/secrets never echoed in API responses; PATCH merges new secrets while preserving previously masked values |
| `deleteProject` + `is_active` parenthesization | `db.ts` | Added `deleteProject(workspaceId, projectId)`; fixed `(patch.is_active ?? existing.is_active) ? 1 : 0` operator precedence | Project cleanup available; provider activation toggle no longer mis-evaluates |

**Residual risk from this branch:** tests run against a local in-memory gateway with `Bun.serve` mock BackAI; no real BackAI/live provider check; symlink escape via engine file APIs remains untested at the engine level (gateway lexical validation only); no independent penetration test.

## 3. Gap audit by customer-journey area

### 3.1 Website / Download Centre

**Source:** `services/website/` on candidate `website-release-phase2` @ `7cad05dc6f` (read-only; live `feature/umba-code-website` @ `b9e9eb7816` on Hostinger); `docs/WEBSITE_RELEASE_COMPARISON.md`; live probes `docs/evidence/working-product/website-live-probes.log`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Public site (home, about, download, docs, models, developers, free-ai, pricing, legal) | IMPLEMENTED AND VERIFIED | Candidate: 66 pass, typecheck clean 42 files, build 42 HTML (41 routes + 404), browser tests pass 3 viewports; live `https://code.umbaconsulting.com/` HTTP 200 with strict CSP/HSTS/security headers |
| Download Centre queries GitHub Releases live | IMPLEMENTED BUT NOT VERIFIED | `src/lib/releases.ts` + `Download.tsx` implement live Releases queries + device OS/arch detection + asset sorting; no GitHub Releases/tags published yet → "Coming soon" shown honestly; live provider keys not exercised |
| Release asset integrity (SHA-256 + signed manifest) | PARTIALLY IMPLEMENTED | CI `SHA256SUMS` captured for run `50728204710` (17 files, all verified); Ed25519 signed manifest template + `sign-release-manifest.py` exist but **no `UMBA_UPDATE_SIGNING_KEY`/feed/keys**; download page shows checksums where provided |
| Signed production installers | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | All CI artifacts unsigned/dev (macOS ad-hoc, Windows no cert table, Linux unsigned); no protected `release` environment, no Apple/Windows/Linux signing credentials; see `PRODUCTION_READINESS_REPORT.md` §3 |
| Candidate vs live diff validated | IMPLEMENTED AND VERIFIED | `git diff b9e9eb7816..7cad05dc6f` = 1 commit, 111 files, +442/−254; local links all resolve; new bundle `index-BYgbPM_p.js` referenced, old removed; CSP hash unchanged; no server/package/deps/CSP/htaccess change |
| Website deployment to Hostinger | AWAITING HUMAN APPROVAL | Candidate local only; Hostinger auto-deploys on push to `feature/umba-code-website`; `UMBA_GATEWAY_ORIGIN` unset → `/api/*` returns `503 GATEWAY_NOT_CONFIGURED`; no push/merge/deploy authorized |
| `GET /api/umba/usage` rendered in console | UI ONLY | Endpoint exists in gateway source; website console copy says "exists but not rendered here"; usage page explicit unavailable state |

### 3.2 Download → install → launch (desktop installers)

**Source:** `docs/DOWNLOADS.md`, `docs/INSTALLATION.md`, `docs/RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`, release artifacts from CI `50728204710`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Cross-platform builds (macOS arm64/x64, Linux x64/arm64, Windows x64) | IMPLEMENTED AND VERIFIED | CI run `50728204710`: all 5 build jobs + checksums success; 17 artifacts, SHA-256-verified; DMGs `hdiutil verify` valid; ZIP/tar contents SHA-256-identical; setup embeds exact tar.zst |
| Artifact download + integrity inspection | IMPLEMENTED AND VERIFIED | Full bundle downloaded; Windows setup.exe PE inspected (cert_table_size 0, unsigned); macOS apps ad-hoc signed (`Signature=adhoc`, `TeamIdentifier=not set`, `spctl` rejected, no stapled ticket); Linux/Windows unsigned |
| macOS Developer ID signing + notarization | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | `sign-macos` job exists, fail-closed, wired to protected `release` env; skipped (`sign=false`); 0 local codesigning identities; no protected environment/secrets |
| Windows Authenticode signing | NOT IMPLEMENTED | No signing job in `deploy-release.yml`; Windows PE files certificate table size 0; no Azure Trusted Signing account/profile/OIDC |
| Linux package signing | NOT IMPLEMENTED | AppImage/deb/rpm/tar.zst unsigned; integrity via checksums only; no GPG/repo signing |
| Ed25519 update manifest signing + feed | PARTIAL / BLOCKED | Signing script + manifest template + updater-trust 5 tests exist; updater fails closed; no key/feed/public keys/compile-time vars; only macOS-arm64 manifest template |
| Draft release publication | BLOCKED / NOT EXECUTED | `publish` job exists, gated on protected `release` + signing key + signed macOS marker; skipped (`publish=false`); 0 GitHub environments/secrets/variables |
| Interactive install/launch/first-run (native desktop) | NOT VERIFIED | Prior phase recorded macOS arm64 native build + offscreen scene renders; interactive clicks, OS keychain, WebView, signed installers not verified on this host |

### 3.3 UMBA Account / first-run auth

**Source:** `docs/AUTHENTICATION.md`, `docs/V1_BACKAI_AUTHENTICATION.md`, `packages/desktop/plugins/umba-account/`, `umba/gateway/src/desktop-auth.ts`, `umba/gateway/test/desktop-auth.test.ts`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Desktop Account sign-in (system browser, PKCE S256, state) | IMPLEMENTED BUT NOT VERIFIED | Gateway broker + plugin implemented; desktop-auth unit tests pass (approve → code → exchange → tokens); real browser handoff against deployed production gateway absent |
| Token storage in OS secure credential store | IMPLEMENTED BUT NOT VERIFIED | Plugin app half designed for `Secrets`; tests use injected doubles; interactive keychain dialogs not exercised |
| Access/refresh token rotation, revocation, logout | IMPLEMENTED BUT NOT VERIFIED | Unit-tested behavior (900s access / 30-day refresh, rotate-on-refresh, revoke on reuse, logout clears sessions); live production flow absent |
| Web console sign-up/sign-in via BackAI Better Auth | IMPLEMENTED BUT NOT VERIFIED | `/api/auth/*` relay to customer-app; cookie sanitization; origin enforcement; unit-tested in `security.test.ts`; no live production endpoint |
| Exact-Origin CSRF enforcement on cookie mutations | IMPLEMENTED AND VERIFIED | `403 ORIGIN_NOT_ALLOWED` for missing/cross-origin; bearer exempt; regression tests in `security.test.ts` |
| Rate limiting (desktop-auth 240/min, auth 120/min, umba 600/min) | IMPLEMENTED AND VERIFIED | Process-local fixed window, `429 RATE_LIMITED` + `Retry-After` + `x-ratelimit-*` headers; `hardening.test.ts` |
| OAuth/social, SSO/OIDC/SAML, 2FA/MFA, email verification, password reset | NOT IMPLEMENTED | BackAI has no native OAuth/PKCE; gateway is compatibility adapter; not tested end-to-end |
| Live Stripe billing/entitlements | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | Entitlements response shape documented; no Stripe keys configured; billing module in BackAI overlay needs real values |

### 3.4 Real model connection

**Source:** `docs/MODEL_PROVIDERS.md`, `docs/SAAS_INTEGRATION.md`, `docs/BACKAI_INTEGRATION.md`, `umba/gateway/src/{engine.ts,backai.ts,api.ts}`, gateway tests.

| Capability | Classification | Evidence |
| --- | --- | --- |
| BackAI model catalog (`GET /api/v1/llm/models`) | IMPLEMENTED BUT NOT VERIFIED | `resolveBackaiModels` + credential-keyed cache + 30s TTL + max 100 entries; tested with `Bun.serve` mock BackAI runtime; real BackAI not live |
| OpenAI-compatible provider (`backai`) to BackAI `/api/v1/llm` | IMPLEMENTED BUT NOT VERIFIED | Engine config generates `providers.backai` with `openai-compatible` package, `baseURL`, workspace `engine_key`; model allowlist enforcement (`MODEL_NOT_ALLOWED`); mock LLM round-trip verified in prior E2E |
| Workspace provider management (CRUD, encrypted settings, masked secrets) | IMPLEMENTED AND VERIFIED | Provider CRUD routes; AES-256-GCM `settings_enc`; `***<last4>` masking; recursive masking/PATCH preservation tested in `working-product.test.ts`; `is_active` toggle fixed |
| Extra models (`UMBA_EXTRA_MODELS`) | IMPLEMENTED AND VERIFIED | `normalizeExtra`, catalog merge, `resolveModelRef` for active providers; tested |
| Default model selection from routable models only | IMPLEMENTED AND VERIFIED | `engineConfigContent` picks `${providerID}/${id}` from BackAI/active providers; `backai/default` placeholder only when zero routable models; no fabricated fallbacks |
| Real LLM provider keys (OpenAI/Anthropic/etc.) | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | Provider CRUD/masking/encryption verified with local BackAI/mock LLM; no real third-party provider keys exercised |
| `UMBA_LLM_ADAPTER=remote` to operator LLM gateway | IMPLEMENTED BUT NOT VERIFIED | Wired in BackAI overlay; mock `umba/dev/mock-llm.ts` for dev; production remote URL/token operator-supplied |
| Model attribution / usage ledger (`suite_cost_events`) | IMPLEMENTED BUT NOT VERIFIED | Gateway usage ledger + BackAI meters proxied; verified in prior local E2E (tenant cost events accumulated); real BackAI production not verified |

### 3.5 Project → coding task → restart/persistence

**Source:** `docs/UMBA_CODE_V1_ARCHITECTURE.md`, `docs/API_GATEWAY.md`, `umba/gateway/src/{api.ts,db.ts,engine.ts}`, `packages/core`, `packages/desktop`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Workspace auto-provisioning (`Default workspace`) + engine key minting | IMPLEMENTED BUT NOT VERIFIED | `GET /api/umba/workspaces` auto-provisions + mints BackAI tenant key; tested locally; no live BackAI |
| Project creation (DB row + `git init` + README + initial commit) | IMPLEMENTED BUT NOT VERIFIED | `POST /api/umba/workspaces/:ws/projects`; row-cleanup-on-dir-failure fix + tested; real git project flow not run end-to-end |
| Sessions/messages/prompt/model/interrupt/permission | IMPLEMENTED BUT NOT VERIFIED | Routes proxied to engine; tenant/workspace/project/session ownership checked; engine HTTP API contract documented; no live coding-task run |
| Files/git (list, content, write, status, diff) with path confinement | IMPLEMENTED AND VERIFIED | `safeRelativePath` rejects `..`/absolute/control chars; `files/write` rejects invalid paths before engine start (400); tested |
| Engine per-workspace, loopback random port, random Basic Auth password | IMPLEMENTED BUT NOT VERIFIED | `startEngine` spawns `umba serve` in workspace dir with scoped HOME/XDG/TMPDIR; Linux UID drop (`setpriv`) when root; not run against real container |
| Persistence (SQLite `umba.sqlite`, WAL, mode 0600; audit log JSONL) | IMPLEMENTED BUT NOT VERIFIED | Schema + backup/restore CLI (`VACUUM INTO` + SHA-256 manifest) present; backup/restore drill not executed |
| Restart / resume persistence | PARTIALLY IMPLEMENTED | Sessions/messages durable in SQLite; engine restarts per workspace; Session execution claims / recovery model documented in Core; no live restart-persistence customer test |
| Symlink escape via engine file APIs | NOT IMPLEMENTED (untested) | Gateway path validation is lexical; engine-level symlink escape not tested or blocked |
| Per-workspace container CPU/memory/PID limits | NOT IMPLEMENTED | Linux root containers use per-workspace unprivileged UID + 0700 dirs; no Compose resource limits |

### 3.6 Console / capability surfaces

**Source:** `umba/gateway/console/`, `docs/UMBA_CODE_V1_ARCHITECTURE.md`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Console: auth, workspaces, projects, sessions, files, git, API keys, providers, account | IMPLEMENTED BUT NOT VERIFIED | Vanilla ES module SPA; strict CSP; DOM text only; no inline scripts; real console flow not run against deployed gateway |
| Usage page (gateway endpoint exists, not rendered) | UI ONLY | `GET /api/umba/usage` implemented; console copy says not rendered yet; explicit unavailable state |
| Agents/commands/skills/MCP/config surfaces | IMPLEMENTED BUT NOT VERIFIED | Routes present; real MCP servers/agents not exercised |
| Full upstream web UI (terminal, rich editor, plugin/integration UI) | NOT IMPLEMENTED | Not reproduced in V1 console; see `KNOWN_LIMITATIONS.md` |

### 3.7 Backend / infra / deployment

**Source:** `docs/DEPLOYMENT.md`, `docs/DOCKER_DEPLOYMENT.md`, `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`, `deploy/`, `umba/scripts/deploy.sh`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Docker Compose base/dev/prod profiles | IMPLEMENTED BUT NOT VERIFIED | `deploy.sh config` renders base/dev/prod; prod requires HTTPS `UMBA_PUBLIC_URL`; full Compose `up` not executed (Docker CLI/daemon absent on this host) |
| Gateway container hardening (read-only rootfs, caps, no Docker socket, JSON log rotation) | IMPLEMENTED BUT NOT VERIFIED | Compose/K8s specs document it; live kind probe verified health/readonly rootfs/caps/probes in prior phase; production run not executed |
| Kubernetes manifest + Helm chart (gateway-only, single-replica) | IMPLEMENTED BUT NOT VERIFIED | `helm lint` 0 failed, `helm template` exit 0, kubectl client dry-run 5 resources; live kind deployment verified 1/1 Ready in prior phase; ingress/TLS external |
| HTTPS reverse proxy / DNS / TLS | NOT IMPLEMENTED | Operator-provided; no production origin exists; Caddy example documented only |
| WAF/edge rate limiting, monitoring/alert shipping, off-host backups | NOT IMPLEMENTED | Process-local limits only; no WAF, no alerting, no backup drill |
| Backup/restore | PARTIALLY IMPLEMENTED | `backup.ts` create/verify/restore with SHA-256 manifest; excludes `.encryption-key`; drill not executed |

### 3.8 Security / hardening

**Source:** `docs/SECURITY.md`, `docs/SECURITY_REASSESSMENT.md`, `docs/PENTEST_SCOPE.md`, `docs/API_GATEWAY.md`.

| Capability | Classification | Evidence |
| --- | --- | --- |
| Encrypted provider settings + workspace keys at rest (`enc:v1:`) | IMPLEMENTED AND VERIFIED | AES-256-GCM/HKDF per-record keys; `UMBA_PROVIDER_ENCRYPTION_KEY` required in production; migration of legacy plaintext rows; masking tested |
| Default shell/external-directory approval | IMPLEMENTED AND VERIFIED | `permission.test.ts`: shell + external-directory default to `ask`; `.env` reads require approval |
| Audit log (redacted, mode 0600, 10 MiB rotation) | IMPLEMENTED AND VERIFIED | `hardening.test.ts` covers redaction/mode/metrics/health/backup |
| Independent penetration test | NOT IMPLEMENTED | Scope + evidence package ready in `PENTEST_SCOPE.md`; no external tester engaged |
| Workspace isolation caveats | PARTIALLY IMPLEMENTED | Linux UID isolation only when root + Linux; symlink escape untested; no independent validation |

## 4. Consolidated gap summary by journey stage

| Journey stage | Overall classification | Key verified items | Key gaps / blockers |
| --- | --- | --- | --- |
| Website | IMPLEMENTED AND VERIFIED (site); AWAITING HUMAN APPROVAL (deploy) | 66 pass, typecheck, build, browser viewports, live CSP/headers | Candidate not pushed; `/api/*` 503 until gateway + `UMBA_GATEWAY_ORIGIN` |
| Download | IMPLEMENTED BUT NOT VERIFIED (live Releases query honest "Coming soon") | Release asset sorting/detection code present | No releases published; unsigned dev artifacts only |
| Install | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | Builds verified across 5 platforms | No signing (macOS/Windows/Linux), no protected release env |
| Launch | NOT VERIFIED | Native macOS build + offscreen renders recorded prior | Interactive install/launch/keychain/WebView not verified |
| UMBA Account | IMPLEMENTED BUT NOT VERIFIED | PKCE/S256 broker, rotation, origin enforcement, rate limits unit-tested | No live production auth endpoint; OAuth/SSO/2FA absent |
| Real model connection | IMPLEMENTED BUT NOT VERIFIED | BackAI catalog cache, provider CRUD, model allowlist, extra models tested with mock BackAI | No real provider keys/live BackAI |
| Project → coding task | IMPLEMENTED BUT NOT VERIFIED | Project CRUD + row cleanup, files/write validation, session/routes | No live coding-task or restart-persistence customer test |
| Restart/persistence | PARTIALLY IMPLEMENTED | SQLite durable sessions/messages; backup CLI present | Restore drill not executed; symlink escape untested |
| Infra/deployment | IMPLEMENTED BUT NOT VERIFIED | Compose config renders; K8s/Helm linted; container hardening documented | Docker absent locally; no TLS/proxy/WAF/monitoring/backups on prod |
| Security/hardening | IMPLEMENTED BUT NOT VERIFIED (code); NOT IMPLEMENTED (external pentest) | Encryption, approval defaults, rate limits, audit, origin enforcement tested | Independent pentest NOT IMPLEMENTED; signing blocked |

## 5. Verified completion vs proposed/blocked work in this branch

**Verified and committed in `working-product-mvp` (@ `32e61c7557`):**
- Gateway fixes listed in §2; regression suite `working-product.test.ts` (18 tests): engine config workspace/extra/placeholder/`resolveModelRef`, credential-isolated catalog cache via `Bun.serve` mock BackAI, nested/short secret masking + PATCH preservation via API, malformed URI 400, project row cleanup on dir failure, `files/write` rejection, provider `is_active` updates, desktop bearer token → workspace → project → engine → session flow, `resolveModels` three-group merge precedence, BackAI-unavailable 502.
- Full `umba` suite: **180 pass, 0 fail, 2082 expect() calls, 15 files** (baseline 162 pass / 14 files).
- `git diff --check` clean; gateway oxlint clean.

**Proposed (not implemented in this branch):**
- Website doc drift fix (`WEBSITE_HOSTINGER_DEPLOYMENT.md` old JS filename + 64 tests) — out of scope, website worktree must stay clean.
- Linux signing decision/policy; Windows `sign-windows` job wiring; Ed25519 multi-platform manifest + feed; root `THIRD_PARTY_NOTICES.md`.

**Blocked (external credentials/approval/infra):**
- macOS Developer ID + notarization; Windows Authenticode/Azure Trusted Signing; Linux signing; Ed25519 key/feed; protected `release` environment; draft release publish; production BackAI/gateway/TLS/Postgres/secrets; real LLM provider keys; Stripe; independent penetration test; website deployment approval.

## 6. Conclusion

The product is **source-complete for the OpenCode-derived engine, desktop shell, gateway, console, and website**, with the gateway defects from this branch fixed and regression-tested. The customer journey cannot be verified end-to-end without external credentials and infrastructure (signing identities, protected release environment, production BackAI/gateway/TLS, real LLM provider keys, Stripe, and an independent penetration test). All such work is classified BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL or NOT IMPLEMENTED and must not be represented as complete.
