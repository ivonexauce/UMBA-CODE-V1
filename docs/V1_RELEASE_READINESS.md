# UMBA CODE V1 Release Readiness

## Verdict

**No-Go for production/public release as-is; Ready for review and development/pilot evaluation with documented blockers.** The desktop-first implementation, Phase 2 auth/security hardening, updater trust controls, gateway broker, plugins, deployment profiles, branding and documentation are implemented. This pass built the real native Rune desktop app and rendered its scenes, and ran live Docker gateway and Kubernetes deployment probes. The release is still blocked by the absence of a UMBA signed updater feed, unverified native installers/OS credential stores/interactive auth, BackAI's Beta/pre-alpha maturity and hardening gaps, and unexecuted full-stack/TLS/backup-restore runtime tests.

No incomplete integration below is marked complete.

## What was delivered on `desktop-first`

- Desktop account lifecycle plugin (`packages/desktop/plugins/umba-account`) with system-browser BackAI handoff, PKCE S256, polling, OS secure-store token persistence (fail-closed), refresh/rotation, logout/revoke, token-free window UI.
- Gateway desktop-auth compatibility adapter (`umba/gateway/src/desktop-auth.ts` + routes/tables/config) and branded browser pages (`/desktop-auth/authorize`, `/desktop-auth/callback`, `/api/desktop-auth/*`), plus valid bearer auth for `/api/umba/*` with no cookie fallback on invalid bearer. No BackAI endpoints were invented; BackAI remains the identity source.
- Optional desktop Docker/Kubernetes lifecycle plugin (`packages/desktop/plugins/umba-lifecycle`) with allow-listed actions, previews/explanations, explicit confirmation, typed `production` confirmation, no socket/kubeconfig credential handling, credential-free manifest/values generation.
- Branding: Phase 2 navy `#14243A` / cream `#F7F5F0` / gold `#B49A63` / blue `#245B8F` artwork, icons, README banners, desktop theme tokens, web/PWA/favicon/console/auth palette, installer/build/package metadata, English locale strings, Rust user-visible titles/links/copy; internal identifiers preserved.
- Security Phase 2: production config fail-closed (HTTPS, required encryption key, bounds), HKDF per-record secret encryption, strict Bearer with no cookie fallback, trusted-proxy-aware rate limiting, proxy Origin/body limits, degraded health, and updater fail-closed with UMBA-only feed/signing trust.
- Deployment: Compose `base`/`dev`/`prod` profiles with hardening, `deploy/k8s/umba-code.yaml`, Helm chart `deploy/charts/umba-code`, `.env.example`, wrapper/profile logic; real Docker gateway probe and live kind deployment verified.
- Tests: `umba/tests` 73 (account 32, branding 11, deploy 9, lifecycle 21) plus gateway 58 (desktop-auth 15, security 13, providers 13, http 10, backai 4, console 3), combined 131 passing / 1750 expects / 10 files; desktop guardrails 14/14; updater trust crate 3 passing; root `bun run check` 35/35.
- Docs: seven required V1 reports, UI evidence index + 4 browser screenshots, `docs/evidence/v1-phase2/` with native scene renders, Docker/Kubernetes runtime evidence and raw check outputs, plus this Phase 2 completion report.

## Required documentation checklist

| Document | Status |
| --- | --- |
| `docs/V1_PRODUCT_ARCHITECTURE_AUDIT.md` | Present |
| `docs/V1_BACKAI_AUTHENTICATION.md` | Present |
| `docs/V1_DESKTOP_UI_REPORT.md` | Present |
| `docs/V1_DOCKER_LIFECYCLE.md` | Present |
| `docs/V1_KUBERNETES_LIFECYCLE.md` | Present |
| `docs/V1_SECURITY_REPORT.md` | Present |
| `docs/V1_RELEASE_READINESS.md` | Present (this file) |
| `docs/V1_PHASE2_COMPLETION_REPORT.md` | Present (Phase 2 audit, classifications, evidence, blockers) |
| `docs/evidence/v1-ui-audit/README.md` + 4 PNGs | Present (1600×1200 RGB viewport screenshots) |
| `docs/evidence/v1-phase2/` | Present (native desktop scenes/tree, Docker + Kubernetes runtime probes, raw checks, cleanup record) |
| Existing docs reconciled (`README.md`, `KNOWN_LIMITATIONS.md`, `SECURITY.md`, `DEPLOYMENT.md`, `UMBA_CODE_V1_ARCHITECTURE.md`, `BRANDING_CHANGES.md`, `LOCAL_DEVELOPMENT.md`, `NOTICE`) | Updated in this change set |

## Verification evidence (2026-12-18)

| Check | Command / method | Result |
| --- | --- | --- |
| Bun tests (combined) | `cd umba && bun test` | **131 pass, 0 fail, 1750 `expect()` calls, 10 files** (~10 s). Breakdown: `umba/tests` 73 tests / 4 files / 1230 expects; `umba/gateway/test` 58 tests / 6 files / 520 expects. Raw output: `docs/evidence/v1-phase2/bun-tests.txt`. |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | `guardrails: ok (14/14 passed)` (arch-check, file-size warnings only, folder shape, dialog-size, tables/plugins/i18n, etc.). |
| Updater trust crate | `cd umba/tests/updater-trust && cargo test` | 3 pass / 0 fail: signed-target verification/tamper rejection, disabled mode, monotonic downgrade/equivocation. |
| Root checks | `bun run check`; `bun run lint:changed origin/main` | 35/35 turbo tasks successful; lint-changed exit 0. |
| Compose config | BackAI base + `deploy/compose.yaml` + `deploy/compose.prod.yaml` with HTTPS `UMBA_PUBLIC_URL` and 32-byte key | Exit 0. Prod HTTPS/key validation and fail-closed behavior also covered by `desktop-deploy.test.ts` / `security.test.ts`. |
| Helm lint / template | `helm lint deploy/charts/umba-code`; `helm template umba-code deploy/charts/umba-code` | 1 chart linted, 0 failed (informational `Chart.yaml: icon is recommended`); template exit 0. |
| Kubernetes client dry-run / live | dry-run created 5 resources; live kind deployment verified 1/1 rollout, health 200, strict 401, read-only rootfs, no SA token, six caps, NoNewPrivs 1; cleaned up | `docs/evidence/v1-phase2/kubernetes/`. |
| Live Docker gateway probe | Real `umba-gateway` container with current source/console mounted read-only | `healthy`; health 200 `{"status":"ok","backai":true}`; CSP/HSTS/X-Frame-Options/nosniff/Permissions-Policy; Basic+cookie → 401 `INVALID_TOKEN`, cookie-only → 401 `UNAUTHENTICATED`; invalid authorize params → 400; read-only rootfs, six caps, no-new-privileges. `docs/evidence/v1-phase2/docker-gateway/`. |
| Live Kubernetes deployment | kind namespace `umba-code`, derived current-source gateway image | 1/1 Ready, pod healthy, PVC Bound 20Gi RWO, Service ClusterIP, health 200, invalid bearer 401, read-only rootfs, no service-account token, CapEff `0xeb`, NoNewPrivs 1, port-forward via Service 200; resources cleaned up. `docs/evidence/v1-phase2/kubernetes/`. |
| Live gateway + browser flow | Gateway from source `127.0.0.1:8088` + local BackAI runtime 8080/customer-app 34000 + mock LLM 4320 | Health `{"status":"ok","backai":true}`; `/` 200; authorize 200; browser sign-up with test account → callback "Account verified"; wrong PKCE verifier `400 INVALID_GRANT`; correct exchange `200` Bearer (`expires_in 900`); code replay `400`; session `200`; bearer `/api/umba/me` `200`; invalid bearer `401 INVALID_TOKEN`; refresh rotation `200`; old refresh reuse `401`; logout `200`; session after logout `401`; wrong client `400`. |
| Native desktop build/render | `OPENCODE_RUNE_BUNDLE_I18N=1 cargo build -p opencode-desktop --no-default-features --features knobs` then `--snap`/`--tree` on the real binary | Build `BUILD_RC=0`; 7 real 1440×900 fixture scenes and a live element tree confirm navy UI, "UMBA CODE Dev" window title, "UMBA Account"/"Docker & Kubernetes Lifecycle" settings entries, disabled-updater copy. `docs/evidence/v1-phase2/native-desktop/`. |
| UI audit screenshots | In-app browser viewport captures + native Rune offscreen scenes | 4 browser PNGs 1600×1200 in `docs/evidence/v1-ui-audit/`; 7 native PNGs in `docs/evidence/v1-phase2/native-desktop/`. Browser full-page captures rejected due to stitching duplication artifact. |

### Platform / surface verification matrix

| Platform / surface | Status | Evidence / notes |
| --- | --- | --- |
| macOS arm64 host: Bun tests, gateway from source, browser UI audit | Verified | Commands/results above; in-app browser screenshots; Docker Compose/Helm/kubectl available (Docker Compose v5.7.1, Helm v4.3.0, kubectl context `kind-umba-code`). |
| macOS arm64 native desktop app (Rune) | Verified (build + offscreen render) | Real binary built (`BUILD_RC=0`) and rendered home/session/settings/connect/streaming/usage scenes; element tree confirms branding strings. Interactive clicks, OS keychain and updater UI untested. |
| Windows native desktop / installer / WebView/OS keychain | **Not built/tested** | Installer metadata/scripts/icons updated in source; no Windows host/build/package verification; no signed installer. |
| Linux native desktop / packages (deb/rpm/AppImage) | **Not built/tested** | Packaging script/metadata updated in source; no Linux desktop build/install verification. |
| Linux gateway image (arm64) | Previously recorded, not rebuilt this pass | Earlier V1 docs record `deploy/Dockerfile.gateway` build with cross-compiled engine and `umba --version` assertion (≈919 MB). This pass validated config only. Linux x64 binary/image not rebuilt/tested here. |
| Docker full stack `up` (base/dev/prod) | **Not executed end-to-end** | Config renders and tests pass; local BackAI containers + gateway from source were used for live flow. Full Compose build/up not completed on this host; prod/dev overlays not launched. |
| BackAI image rebuild | **Not completed on this host** | Earlier attempt ran >40 minutes on BackAI runtime Go build; prebuilt images from pinned checkout used locally. |
| Kubernetes live deployment (kind) | Verified (gateway only) | Real deployment in namespace `umba-code`: 1/1 rollout, bound RWO PVC, health 200, strict 401, read-only rootfs, no SA token, six caps, NoNewPrivs 1, Service port-forward 200; cleaned up after evidence. No ingress/TLS or BackAI in-cluster deployment. |
| Backups/restore, TLS/reverse proxy, SSO/social/2FA/email verification | **Not executed** | Documented/upstream-supported but not run in V1. |
| Full monorepo `bun run check` | Verified | `bun run check` from the repository root → 35/35 turbo tasks successful (lint + typecheck). `bun run lint:changed origin/main` exit 0. Raw output in `docs/evidence/v1-phase2/checks.txt`. |

## Blockers (must resolve before release / production)

1. **Updater feed/trust (release blocker; Phase 2 source hardened).** `packages/desktop/features/updater/src/config.rs` no longer has a default feed (the upstream `https://opencode.ai/update` default was removed). Production builds require compile-time `UMBA_UPDATE_FEED_URL`, `UMBA_UPDATE_ED25519_PUBLIC_KEYS`, and OS signing identity (`UMBA_UPDATE_MAC_TEAM_ID` / `UMBA_UPDATE_WINDOWS_PUBLISHERS`), reject upstream hosts, and require signatures + monotonic sequence. Without an UMBA-owned signed feed/keys auto-updates stay disabled, so publishing an UMBA signed feed remains a release blocker; signing keys/feed infrastructure are external to this repository.
2. **Native packaging/OS integration partially unverified.** The real macOS arm64 Rune binary was built (`BUILD_RC=0`) and offscreen scenes rendered; installers/code-signing/notarization, OS keychain dialogs, interactive native clicks, updater UI, and Windows/Linux builds remain unexercised on this host. `packages/desktop/AGENTS.md` forbids automated Rust tests there; JS plugin tests, guardrails and updater trust tests are the automated verification.
3. **BackAI Beta/pre-alpha production readiness.** BackAI's own README marks Beta/pre-alpha; known rough edges include no idempotency keys, missing standard rate-limit headers, boot-time migrations, incomplete workload-module auto-mounting and remote job handlers, Go SDK stub. The pinned minimal Compose uses the dev-oriented BackAI compose with internal-only but unrotated Postgres superuser `afstack`/`afstack`; TLS/reverse proxy, backups/restore, monitoring/WAF and production credential rotation are not executed. Details in `V1_BACKAI_AUTHENTICATION.md`.
4. **Full deployment runtime partly exercised.** Full Compose stack build/start failed to complete on the constrained host (BackAI runtime Go build >40 min terminated); real Docker gateway container and live kind deployment probes verified health/strict-auth/container-hardening, but no ingress/TLS, PVC rollout/rollback, backup/restore, or failure-injection tests were run. BackAI not deployed in-cluster.
5. **Gateway single-instance & residual security gaps.** Local SQLite registry + local engines on one ReadWriteOnce volume; plaintext workspace engine keys/passwords in SQLite mode 0600; no distributed rate limiting/audit/metrics export; desktop-auth throttle is in-memory and trusts forwarded headers; cookie-route CSRF not independently tested; no independent penetration test; `UMBA_PROVIDER_ENCRYPTION_KEY` rotation not automated; symlink escape/container escape untested.
6. **UI evidence scope.** Four browser viewport PNGs (console sign-in, desktop-auth sign-in/create-account, verified callback) plus seven real native Rune 1440×900 offscreen scene renders and a live element tree exist under `docs/evidence/`. Interactive native surfaces and full-page browser captures were not produced (stitching duplication). Localized non-English locales/localized READMEs remain upstream-branded.

## BackAI production-readiness summary

- **Maturity**: Beta per README, project status pre-alpha; fast-moving APIs and documented rough edges (rate-limit headers, idempotency, boot migrations, workload modules, remote Python/TS job handlers, Go SDK stub).
- **Auth**: Better Auth email/password + OIDC/SAML SSO in customer-app/dashboard; runtime `whoami`; shared Postgres auth with `suite_operators` gating and multi-tenancy RLS. **No native OAuth Authorization Code/PKCE server**, so the gateway compatibility broker remains required unless BackAI adds one.
- **Session lifecycle**: desktop tokens are gateway-issued opaque access/refresh tokens mapped to BackAI identity/session cookie encrypted at rest; rotation/reuse detection/logout/revocation verified in tests and live API flow. BackAI account deletion/password reset/email verification/2FA/real SSO not exercised.
- **Security posture**: upstream provides KMS-backed secret vault, bcrypt API key secrets, session defaults, RLS, sandbox adapter guidance, audit/webhook/tiered backup docs and hardening checklist. Our minimal deployment generates auth/KMS/app-DB secrets, strips operator cookies, resets Docker socket/volumes and internal ports, and sets E2B sandbox adapter with no key (disabled). Yet default Postgres superuser remains, production TLS/reverse proxy/backup/restore/WAF/monitoring are not executed, and upstream debug logs may expose bearer prefixes.
- **DB/reliability/ops**: upstream provides external Postgres/S3 production recipes (`docker-compose.prod.yml` with Caddy TLS, non-root runtime, 2 runtime replicas; Helm/Fly/Railway/Render recipes) and tiered backup/restore documentation/scripts, but our V1 minimal stack is single-host Compose with local Postgres, and no backup restore/monitoring run was exercised.
- **Assessment**: acceptable for V1 development/pilot with explicit hardening; **not production-ready as shipped**. Required before production: move BackAI to stable release, rotate/remove default DB superuser and use external managed Postgres/S3, set real `AF_STACK_AUTH_SECRET`/`AF_STACK_KMS_KEY`/`UMBA_PROVIDER_ENCRYPTION_KEY`, TLS reverse proxy/WAF, monitoring/alerting/log retention, executed backup/restore drills, stronger rate limiting/audit, and independent security review.

## Recommendation and next steps

1. Keep this PR scoped to the desktop-first V1 code/docs; do **not** auto-merge or tag a production release.
2. Resolve updater feed/signing (disable auto-update or stand up UMBA-owned signed feed) and sign/verify native builds per OS; execute native desktop UI QA and OS keychain tests on macOS, Windows and Linux.
3. Harden BackAI deployment (superuser rotation/external DB, secrets management, backup/restore drills, TLS/WAF/monitoring) and track its stability; keep the gateway broker contract stable for future migration to native BackAI OAuth/PKCE if added.
4. Run full Docker Compose build/up (base/dev/prod) and live Kubernetes/Helm deployment/rollback tests in a CI/staging environment; add gateway audit/metrics, robust rate limiting and key rotation; perform an independent security review/pentest.
5. Update release notes/PR body with the feature flag/updater decision, verified commands and remaining blockers; commit/push `desktop-first` as `ivonexauce <84311415+ivonexauce@users.noreply.github.com>` and open the PR against `main` without merging.

## Branch/commit process

- Branch: `desktop-first` created from `main` (`78bd910eb3e16fe8c86a51f8ca8b805f30572e4a`).
- Commit author: `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`.
- No history rewrite, force-push, branch/tag deletion, or contributor attribution changes.
- Runtime data (`umba/data/`, `umba/gateway/data/`), local `.umba/`, and `deploy/.env` are excluded from the commit.
