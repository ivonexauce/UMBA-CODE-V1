# UMBA CODE V1 Product Architecture Audit

## Baseline and objective

- **Product**: UMBA CODE, a desktop-first native AI-powered software development environment by **UMBA Consulting Engineers**.
- **Upstream engine/desktop**: OpenCode v2.6.1 pinned at `e5d6b2769452a1043975da2828190c829e465f56` (MIT), minimally rebranded; engine and desktop features are preserved, not rebuilt.
- **Identity/SaaS foundation**: BackAI pinned at `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503` (Apache-2.0), cloned locally into gitignored `.umba/backai`, never vendored into `origin`.
- **Branch**: `desktop-first`, branched from `main` at `78bd910eb3e16fe8c86a51f8ca8b805f30572e4a`. All work described here is on that branch for PR against `main`.
- **Audit date**: 2026-12-18, executed on a macOS arm64 development host (8 GiB RAM, ~14 GiB free disk at verification time; Docker Compose v5.7.1, Helm v4.3.0, kubectl context `kind-umba-code`).

The V1 objective is not a new IDE or a BackAI web console. UMBA CODE is the OpenCode Desktop product (Rune native desktop with the existing CLI/TUI/server/engine) with UMBA branding, a BackAI-backed desktop account lifecycle, and optional Docker/Kubernetes developer-lifecycle assistance. The existing gateway and UMBA Console remain in the repository as the authenticated web/control-plane surface and engine host, but the product journey centers on the desktop app.

## Requirement-to-implementation audit

| Requirement | Implementation | Verification status |
| --- | --- | --- |
| Preserve OpenCode desktop experience and features | No engine, protocol, component or navigation redesign. Changes are limited to branding assets/metadata/strings and two new plugins under `packages/desktop/plugins/`. | Source diff + `packages/desktop` guardrails (`guardrails: ok (14/14 passed in 27.8s)`). Native desktop build/render **not verified** on this host. |
| Desktop-first journey | `umba-account` plugin publishes Sign In / Cancel / Refresh / Sign Out / Retry in Settings › Account; system-browser BackAI handoff with PKCE, polling, OS secure token storage. | Plugin logic and gateway broker tested (117 Bun tests); live browser handoff + API exchange verified with status codes and screenshots. Native desktop clicks **not** exercised. |
| BackAI only for account registration, authentication, identity and session lifecycle | BackAI customer-app serves Better Auth sign-up/sign-in; gateway calls BackAI `whoami`/`authProfile` and session sign-out. Gateway-side adapter implements the OAuth-like handshake because BackAI has no native OAuth/PKCE authorization server. | Broker unit tests (14) + live sign-up verified. BackAI remains Beta/pre-alpha. |
| Account auth separate from cloud workspace sync and model provider credentials | Provider CRUD and encrypted keys stay in the gateway SQLite provider store; desktop account tokens map only to BackAI tenant/user identity; provider secrets are never sent to BackAI identity endpoints by the broker. | Code review + existing provider tests; see `V1_SECURITY_REPORT.md` and `V1_BACKAI_AUTHENTICATION.md`. |
| Branding: UMBA CODE / UMBA Consulting Engineers / navy, black, restrained gold | Palette implemented: dark navy `#0B1322`, cream `#F6F4EF`, gold `#C6A767`; light deep gold `#8C6F35`. Applied to SVG/PNG/ICO/ICNS marks, README banners, desktop theme `oc-2` (renamed `UMBA CODE`), web loading shell, PWA/console manifests, console and desktop-auth CSS, package/installer metadata, window titles, settings/about/updater fallback strings. Internal identifiers preserved. | `desktop-branding.test.ts` (11 tests), screenshot palette inspection, image dimension/readability checks. Native window/installer rendering not visually verified. |
| Docker lifecycle | Base Compose overlay (`deploy/compose.yaml`), optional dev (`compose.dev.yaml`) and prod (`compose.prod.yaml`) profiles selected by `umba/scripts/deploy.sh`; gateway image with Linux engine; desktop `umba-lifecycle` plugin Docker/Compose allow-listed actions with explanations/confirmation. | Compose config rendered for base/dev/prod; static deploy tests (9); plugin tests; Docker/Compose full stack not built/started end-to-end on this host. |
| Kubernetes lifecycle (advanced, not forced on desktop) | `deploy/k8s/umba-code.yaml` hardened single-instance manifest and `deploy/charts/umba-code` Helm chart; plugin Kubernetes/Helm allow-listed actions, manifest/values generators, typed `production` confirmation. | `helm lint`/`helm template` and `kubectl --dry-run=client` passed; no live cluster deployment. |
| Security and isolation | No Docker socket mounted or CLI in gateway image; BackAI internal ports unpublished; gateway bound to loopback; prod overlay read-only rootfs/tmpfs/cap drop/no-new-privileges; K8s securityContext mirrors minimum caps; per-workspace Linux UID via `setpriv`; tokens hashed/encrypted at rest; window half never receives tokens. | See `V1_SECURITY_REPORT.md`; live bearer/cookie checks and tests passed; independent pen test not performed. |
| Tests and docs | 117 Bun tests across 9 files; UI evidence PNGs; all seven required `docs/V1_*.md` reports plus evidence index; existing docs reconciled. | Verified counts and commands recorded in `V1_RELEASE_READINESS.md`. |
| Git workflow | Feature branch `desktop-first` from `main`; focused commit authored as `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`; push and PR to `main` without merging. | Performed after final verification (see final PR/commit record). |

## Desktop-first architecture

```text
UMBA CODE Desktop (OpenCode Desktop / Rune — preserved upstream product)
  ├─ existing sessions, agents, tools, terminal, editor, settings, updater
  ├─ plugin: umba-account (contract 1.21, capabilities network + secrets)
  │    ├─ app half: one controller per app process; PKCE S256, state, polling,
  │    │           token exchange/refresh/logout, OS credential store (`Secrets`)
  │    └─ window half: Settings › Account UI + command; never receives tokens
  └─ plugin: umba-lifecycle (contract 1.21, capability process)
       ├─ app half: allow-listed Docker/Compose/Kubernetes/Helm plans via Process.RunAsync
       └─ window half: settings, preview, explanations, confirmation dialogs
                 │                                  │
   system browser (BackAI account page)     gateway 127.0.0.1:8088 (or HTTPS)
        │  GET /desktop-auth/authorize              │
        └─► gateway browser handoff ◄───────────────┘
              ├─ /api/auth/* ──► BackAI customer-app (Better Auth sign-up/in/session)
              ├─ /api/desktop-auth/* (poll, token, session, revoke, logout)
              └─ /api/umba/* ──► BackAI runtime (whoami, models, keys, entitlements)
                                    │
                                    └─ per-workspace UMBA engine (compiled OpenCode CLI)
```

The gateway remains a single-instance Bun service. It stores workspace/project registry and desktop-auth tables in SQLite under `UMBA_DATA_DIR`, spawns one workspace-scoped engine per active workspace, and — in the Linux container running as root — drops each engine to a unique unprivileged UID with `setpriv`. BackAI's runtime, customer-app and Postgres stay internal to the Compose network.

### Key architectural decisions

1. **No BackAI OAuth server invention.** BackAI does not expose native OAuth 2.0 Authorization Code/PKCE endpoints. Instead of inventing non-existent BackAI endpoints, the gateway hosts a small compatibility adapter (`umba/gateway/src/desktop-auth.ts`) that authenticates the user through BackAI's real browser Better Auth session and then runs the authorization-code + PKCE exchange itself. This keeps the desktop plugin protocol standard-shaped and replaceable if BackAI later adds native endpoints.
2. **System-browser handoff with polling.** The existing native desktop deep-link handling has no plugin callback listener, and rebuilding the Rust desktop was not possible in this environment. The desktop opens the authorization URL in the system browser; after BackAI approval the browser returns to the gateway `/desktop-auth/callback` page, and the desktop polls `/api/desktop-auth/poll?state=...` for the one-time code before exchanging it with its PKCE verifier. No native code changes were required.
3. **Tokens only in OS secure storage.** The account app-half stores access/refresh tokens through the desktop `Secrets` service and publishes only sanitized account/session state over the contract. If secure storage is unavailable or refuses a write, the flow fails closed and revokes the freshly exchanged token; tokens never enter settings snapshots or the window half.
4. **Docker/Kubernetes as optional, allow-listed lifecycle assistance.** The lifecycle plugin does not expose arbitrary shell commands or flags. Every action resolves to a fixed argv plan validated by `guard.js`; read-only diagnostics run directly, mutating/destructive actions require explicit confirmation, and production-shaped targets (environment `production` or prod-like context/namespace names) require typing `production`. Credentials/kubeconfig content are never edited by the plugin.
5. **Compose is primary; Kubernetes/Helm is an advanced option.** The minimal stack remains single-host Docker Compose. Kubernetes manifest and Helm chart package only the gateway and assume BackAI is reachable separately; they preserve the single-replica ReadWriteOnce SQLite/engine constraint (`strategy: Recreate`, `replicas: 1`).

## Surface inventory

| Area | Files | Notes |
| --- | --- | --- |
| Desktop plugins | `packages/desktop/plugins/umba-account/{app.js,auth.js,flow.js,init.js,plugin.toml,locales/en.json}`, `packages/desktop/plugins/umba-lifecycle/{app.js,flow.js,docker.js,k8s.js,guard.js,init.js,plugin.toml,locales/en.json}` | Hot-reloadable CommonJS plugins; contract 1.21; manifest capability declarations. |
| Gateway auth broker | `umba/gateway/src/desktop-auth.ts`, `server.ts`, `db.ts`, `config.ts`, `backai.ts` | New tables `desktop_auth_flows`, `desktop_auth_sessions`, `desktop_auth_tokens`; Bearer + cookie identity resolution; branded browser pages; throttle. |
| Gateway console | `umba/gateway/console/{desktop-auth.css,desktop-auth.js}`, existing console | Shared navy/gold palette; CSP-safe DOM-only rendering. |
| Desktop branding | `packages/identity/mark*.svg`, PWA icons/manifest, web loading shell, `packages/ui` favicon icons/manifest, theme JSON, localized English catalogs, installer/build/package scripts, Rust titles/links | Upstream identifiers preserved for compatibility; updater feed risk documented. |
| Compose deployment | `deploy/compose.yaml`, `compose.dev.yaml`, `compose.prod.yaml`, `Dockerfile.gateway`, `.env.example`, `umba/scripts/{fetch-backai.sh,deploy.sh}` | Profiles `base` (default), `dev`, `prod`; excluded BackAI services moved to explicit `umba-excluded` profile. |
| Kubernetes/Helm | `deploy/k8s/umba-code.yaml`, `deploy/charts/umba-code/**` | Single-instance hardened gateway resources only. |
| Tests | `umba/tests/*.test.ts` (73 tests), `umba/gateway/test/*.test.ts` (44 tests) | Combined 117 pass, 0 fail, 1362 `expect()` calls. |
| Documentation/evidence | `docs/V1_*.md`, `docs/evidence/v1-ui-audit/*`, reconciled existing docs | Required V1 report set. |

## Verification summary

- `cd umba && bun test` → **117 pass, 0 fail, 1362 expect() calls across 9 files** (`umba/tests`: 73 tests, 4 files, 1166 expect() calls; `umba/gateway/test`: 44 tests, 5 files, 196 expect() calls).
- `cd packages/desktop && bash scripts/guardrails.sh` → **`guardrails: ok (14/14 passed in 27.8s)`** (arch check, file-size warnings only, folder shape, dialog size, tables, plugin/i18n checks, etc.).
- Compose config: `UMBA_DEPLOY_PROFILE=base|dev` and `UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com umba/scripts/deploy.sh config --quiet` each exited 0; prod HTTPS requirement and missing-BackAI error covered by tests.
- Helm: `helm lint deploy/charts/umba-code` → 1 chart linted, 0 failed (only informational icon recommendation); `helm template umba-code deploy/charts/umba-code` succeeded.
- Kubernetes: `kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml` created the ServiceAccount, ConfigMap, PVC, Deployment and Service in dry-run mode only. Nothing was applied to the `kind-umba-code` cluster.
- Full repository check: `bun run check` from the root → 35/35 turbo tasks successful (lint + typecheck) in 8.22s; `bun run lint:changed origin/main` → 0 problems.
- Live gateway run from source: health `{"status":"ok","backai":true}`; browser sign-up → verified callback; PKCE wrong-verifier rejection, one-time code, bearer `/api/umba/me`, refresh rotation, reuse rejection, logout and revoke checks all behaved as designed (details in `V1_BACKAI_AUTHENTICATION.md` and `docs/evidence/v1-ui-audit/README.md`).

## Audit findings, gaps and risks

1. **Native desktop runtime is unverified on this host.** The Rune desktop workspace cannot be built here (missing web bundle/dependency fetch, no `pwsh`, constrained memory/disk). Source, manifests, locales and pure plugin controllers are tested, and guardrails pass, but no native window, OS keychain call, installer or updater flow was executed. This is documented in `V1_DESKTOP_UI_REPORT.md` and `V1_RELEASE_READINESS.md`.
2. **Auto-updater still points at upstream OpenCode.** `packages/desktop/features/updater/src/config.rs` defaults `DEFAULT_SERVICE_URL = "https://opencode.ai/update"` with upstream trust/signing identifiers. Branding copy and release documentation were updated, but the feed cannot be manufactured locally. Until UMBA CODE operates its own signed release feed and trust root, builds must disable or override auto-update; this is a **release blocker**, not marked complete.
3. **BackAI is Beta/pre-alpha and not production-hardened as shipped.** Pinned minimal Compose uses BackAI's dev-oriented compose file with default Postgres superuser `afstack`/`afstack` (internal-only but unrotated in V1), and upstream docs list known rough edges (no idempotency keys, no standard rate-limit headers, boot-time migrations, job/SDK limitations). Backups/restore, TLS and full production hardening are documented but not executed here. See `V1_RELEASE_READINESS.md`.
4. **Full container stack build/start not completed here.** Docker Compose configs render and prior engine/gateway image builds are recorded in old docs, but rebuilding BackAI images and running the full stack under Compose was not feasible on this host (the runtime image build took >40 minutes before termination in earlier work). Verification ran against the gateway from source + locally running BackAI services + mock LLM.
5. **Kubernetes artifacts are validated statically/client-side only.** Manifest and chart cover only the gateway; they do not deploy BackAI. No live namespace, ingress, PVC binding or rollout/rollback was exercised against the kind cluster.
6. **Gateway remains single-instance.** SQLite registry + local engine processes on one volume; no HA/replica support, no distributed rate limiting, no metrics/audit export. Plaintext `engine_key` and engine Basic Auth password remain in SQLite mode 0600 (a known V1 limitation).
7. **UI evidence covers browser surfaces only.** Four 1600×1200 viewport screenshots cover Console sign-in, desktop-auth sign-in, create-account and verified callback. Native desktop UI screenshots could not be produced; full-page browser captures were avoided due to stitching duplication.

## Deliverable map

- `docs/V1_PRODUCT_ARCHITECTURE_AUDIT.md` — this audit.
- `docs/V1_BACKAI_AUTHENTICATION.md` — auth boundary, broker protocol, token lifecycle, BackAI gap and production-readiness assessment.
- `docs/V1_DESKTOP_UI_REPORT.md` — UI audit, screenshots, palette, native limitation.
- `docs/V1_DOCKER_LIFECYCLE.md` — Compose profiles, gateway image, plugin Docker actions, operations.
- `docs/V1_KUBERNETES_LIFECYCLE.md` — manifest, Helm chart, plugin Kubernetes actions, validation limits.
- `docs/V1_SECURITY_REPORT.md` — threat boundaries, controls, test evidence, unverified areas.
- `docs/V1_RELEASE_READINESS.md` — evidence matrix, platform matrix, blockers, recommendation.
- `docs/evidence/v1-ui-audit/README.md` + four PNGs — screenshots and live flow record.
