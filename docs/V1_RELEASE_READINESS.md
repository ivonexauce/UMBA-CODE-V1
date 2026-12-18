# UMBA CODE V1 Release Readiness

## Verdict

**No-Go for production/public release as-is; Ready for review and development/pilot evaluation with documented blockers.** The desktop-first implementation, gateway auth broker, plugins, deployment profiles, branding and documentation are implemented and verified to the extent this host permits. The release is blocked by the upstream auto-updater feed, unverified native desktop builds/installers/OS credential stores, BackAI's Beta/pre-alpha maturity and hardening gaps, and unexecuted full-stack/Kubernetes runtime deployment and backup/restore.

No incomplete integration below is marked complete.

## What was delivered on `desktop-first`

- Desktop account lifecycle plugin (`packages/desktop/plugins/umba-account`) with system-browser BackAI handoff, PKCE S256, polling, OS secure-store token persistence (fail-closed), refresh/rotation, logout/revoke, token-free window UI.
- Gateway desktop-auth compatibility adapter (`umba/gateway/src/desktop-auth.ts` + routes/tables/config) and branded browser pages (`/desktop-auth/authorize`, `/desktop-auth/callback`, `/api/desktop-auth/*`), plus valid bearer auth for `/api/umba/*` with no cookie fallback on invalid bearer. No BackAI endpoints were invented; BackAI remains the identity source.
- Optional desktop Docker/Kubernetes lifecycle plugin (`packages/desktop/plugins/umba-lifecycle`) with allow-listed actions, previews/explanations, explicit confirmation, typed `production` confirmation, no socket/kubeconfig credential handling, credential-free manifest/values generation.
- Branding: navy/cream/gold artwork and icons, README banners, desktop theme rename/tokens, web/PWA/favicon/console/auth palette, installer/build/package metadata, English locale strings, Rust user-visible titles/links/copy; internal identifiers preserved; updater feed risk flagged rather than silently changed.
- Deployment: Compose `base`/`dev`/`prod` profiles with hardening, `deploy/k8s/umba-code.yaml`, Helm chart `deploy/charts/umba-code`, `.env.example`, wrapper/profile logic.
- Tests: 4 new Bun test files (`umba/tests/`: account 32, branding 11, deploy 9, lifecycle 21 = 73) plus gateway desktop-auth tests 14 (gateway total 44), combined 117 passing; desktop guardrails 14/14.
- Docs: seven required V1 reports, UI evidence index + 4 screenshots, reconciled existing docs. UI limitation (no native desktop screenshots/build) documented.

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
| `docs/evidence/v1-ui-audit/README.md` + 4 PNGs | Present (1600×1200 RGB viewport screenshots) |
| Existing docs reconciled (`README.md`, `KNOWN_LIMITATIONS.md`, `SECURITY.md`, `DEPLOYMENT.md`, `UMBA_CODE_V1_ARCHITECTURE.md`, `BRANDING_CHANGES.md`, `LOCAL_DEVELOPMENT.md`, `NOTICE`) | Updated in this change set |

## Verification evidence (2026-12-18)

| Check | Command / method | Result |
| --- | --- | --- |
| Bun tests (combined) | `cd umba && bun test` | **117 pass, 0 fail, 1362 `expect()` calls, 9 files** (~1.23 s). Breakdown: `umba/tests` 73 tests / 4 files / 1166 expects (~0.85 s); `umba/gateway/test` 44 tests / 5 files / 196 expects (~0.60 s). |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | `guardrails: ok (14/14 passed in 27.8s)` (arch-check, file-size warnings only, folder shape, dialog-size, tables/plugins/i18n, etc.). |
| Compose config | `UMBA_DEPLOY_PROFILE=base|dev umba/scripts/deploy.sh config --quiet`; `UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com umba/scripts/deploy.sh config --quiet` | All exit 0. Prod missing/non-HTTPS error and missing BackAI source error validated by `desktop-deploy.test.ts` with fake binaries/stubs. |
| Helm lint | `helm lint deploy/charts/umba-code` | 1 chart linted, 0 failed (informational `Chart.yaml: icon is recommended`). |
| Helm template | `helm template umba-code deploy/charts/umba-code` | Exit 0, templates rendered. |
| Kubernetes client dry-run | `kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml` | ServiceAccount, ConfigMap, PVC, Deployment, Service created in dry-run only. No cluster resources applied. |
| Live gateway + browser flow | Gateway from source `127.0.0.1:8088` + local BackAI runtime 8080/customer-app 34000 + mock LLM 4320 | Health `{"status":"ok","backai":true}`; `/` 200; authorize 200; browser sign-up with test account → callback "Account verified"; wrong PKCE verifier `400 INVALID_GRANT`; correct exchange `200` Bearer (`expires_in 900`); code replay `400`; session `200`; bearer `/api/umba/me` `200`; invalid bearer `401 INVALID_TOKEN`; refresh rotation `200`; old refresh reuse `401`; logout `200`; session after logout `401`; wrong client `400`. |
| UI audit screenshots | In-app browser viewport captures against live gateway | 4 PNGs 1600×1200 RGB saved `docs/evidence/v1-ui-audit/` (see evidence README). Full-page captures rejected due to stitching duplication artifact. |

### Platform / surface verification matrix

| Platform / surface | Status | Evidence / notes |
| --- | --- | --- |
| macOS arm64 host: Bun tests, gateway from source, browser UI audit | Verified | Commands/results above; in-app browser screenshots; Docker Compose/Helm/kubectl available (Docker Compose v5.7.1, Helm v4.3.0, kubectl context `kind-umba-code`). |
| macOS arm64 native desktop app (Rune) | **Not built/run/verified** | Blocked by missing Rune dependency fetch/web bundle, no `pwsh`, constrained host (8 GiB RAM, ~14 GiB free disk); only guardrails/source/unit tests. |
| Windows native desktop / installer / WebView/OS keychain | **Not built/tested** | Installer metadata/scripts/icons updated in source; no Windows host/build/package verification; no signed installer. |
| Linux native desktop / packages (deb/rpm/AppImage) | **Not built/tested** | Packaging script/metadata updated in source; no Linux desktop build/install verification. |
| Linux gateway image (arm64) | Previously recorded, not rebuilt this pass | Earlier V1 docs record `deploy/Dockerfile.gateway` build with cross-compiled engine and `umba --version` assertion (≈919 MB). This pass validated config only. Linux x64 binary/image not rebuilt/tested here. |
| Docker full stack `up` (base/dev/prod) | **Not executed end-to-end** | Config renders and tests pass; local BackAI containers + gateway from source were used for live flow. Full Compose build/up not completed on this host; prod/dev overlays not launched. |
| BackAI image rebuild | **Not completed on this host** | Earlier attempt ran >40 minutes on BackAI runtime Go build; prebuilt images from pinned checkout used locally. |
| Kubernetes live deployment (kind or other) | **Not executed** | kind cluster exists but only client dry-run/lint/template performed; no namespace/resources applied, no ingress/TLS/PVC rollout test. |
| Backups/restore, TLS/reverse proxy, SSO/social/2FA/email verification | **Not executed** | Documented/upstream-supported but not run in V1. |
| Full monorepo `bun run check` | Verified | `bun run check` from the repository root → 35/35 turbo tasks successful (lint + typecheck) in 8.22s. `bun run lint:changed origin/main` → 0 problems (no changed `.ts/.tsx` files under `packages/ui`). |

## Blockers (must resolve before release / production)

1. **Updater feed/trust (release blocker).** `packages/desktop/features/updater/src/config.rs` still defaults to `const DEFAULT_SERVICE_URL: &str = "https://opencode.ai/update";` with upstream trust policies/signing identifiers. Copy was rebranded and the risk documented, but signing keys/feed infrastructure are external. Until an UMBA-owned signed feed/trust root exists, public builds must disable or override auto-update so an upstream build cannot be applied to a UMBA CODE install.
2. **Native desktop build, packaging and OS integration unverified.** No macOS/Windows/Linux native app, installer, code-signing/notarization, OS keychain integration, window rendering, or updater flow was built/run/packaged or screenshotted here. Native desktop UI and UX are not release-verified. The repository's `packages/desktop/AGENTS.md` also forbids automated Rust tests there, so JS plugin tests and guardrails are the only automated verification.
3. **BackAI Beta/pre-alpha production readiness.** BackAI's own README marks Beta/pre-alpha; known rough edges include no idempotency keys, missing standard rate-limit headers, boot-time migrations, incomplete workload-module auto-mounting and remote job handlers, Go SDK stub. The pinned minimal Compose uses the dev-oriented BackAI compose with internal-only but unrotated Postgres superuser `afstack`/`afstack`; TLS/reverse proxy, backups/restore, monitoring/WAF and production credential rotation are not executed. Details in `V1_BACKAI_AUTHENTICATION.md`.
4. **Full deployment runtime not exercised.** Full Compose stack build/start failed to complete on the constrained host; Kubernetes/Helm artifacts are only linted/templated/client-dry-run validated; no ingress/TLS, persistent volume binding, rollout/rollback, backup/restore, or failure-injection tests.
5. **Gateway single-instance & residual security gaps.** Local SQLite registry + local engines on one ReadWriteOnce volume; plaintext workspace engine keys/passwords in SQLite mode 0600; no distributed rate limiting/audit/metrics export; desktop-auth throttle is in-memory and trusts forwarded headers; cookie-route CSRF not independently tested; no independent penetration test; `UMBA_PROVIDER_ENCRYPTION_KEY` rotation not automated; symlink escape/container escape untested.
6. **UI evidence scope.** Only browser surfaces (console sign-in + gateway desktop-auth pages) have screenshots; native desktop UI cannot be screenshot-verified on this host. Localized non-English locales/localized READMEs remain upstream-branded.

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
