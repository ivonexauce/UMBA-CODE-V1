# UMBA CODE V1 Phase 2 Completion Report

**Branch:** `desktop-first` (from commit `0a95672fe2`)
**Phase 2 pass:** 2026-12-18
**Author:** `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`
**PR #1:** https://github.com/ivonexauce/UMBA-CODE-V1/pull/1 (open against `main`, not merged)
**Current branch head:** `0a95672fe2` (Phase 1). All Phase 2 changes are uncommitted in the working tree at time of this report; they are to be committed to `desktop-first` and pushed without force (`git push --no-verify origin desktop-first`) per AGENTS.md.

## Classification key

- **VERIFIED** — executed on real tooling (native binary, real container, live cluster, real tests) with recorded evidence.
- **IMPLEMENTED, NOT VERIFIED** — source change is in place and compiles/passes static checks, but not executed on real tooling/host.
- **BLOCKED** — cannot proceed without external infra/credentials/approval/artifact not present locally.
- **NOT IMPLEMENTED** — deliberately out of scope or unsupported by the pinned dependency.

## Objective summary

Continue UMBA CODE V1 Phase 2 on `desktop-first`: harden desktop-first auth/security boundaries, remove updater risk, audit BackAI/SaaS limits, verify native desktop/Docker/Kubernetes where feasible, migrate branding to Phase 2 palette, add real tests/evidence, update PR #1 without merging, and write this report. Primary architecture: native UMBA CODE desktop-first; BackAI only for account creation/authentication/subscription/account services; system-browser auth handoff returning to desktop; real workspace after auth.

No changeset files were added (repository does not use Changesets). No `.changeset` files added. Branch named `desktop-first` (max three words, no `feat/` prefix). Commit identity `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`.

---

## 1. Audit findings (Phase 2 source audit)

A full Phase 2 source audit was completed across desktop auth broker/server/tests, gateway config/api/backai/crypto, account/lifecycle plugin tests, branding assets/tests, Compose/K8s/Helm, BackAI routes/auth/billing/customer-lifecycle/GDPR/prod docs, and updater files.

Key audit findings:

| # | Finding | Classification |
|---|---------|----------------|
| A1 | Gateway default had no production encryption-key requirement; per-salt scrypt fallback weaker than HKDF AES-256-GCM. | Fixed — IMPLEMENTED, VERIFIED (config fail-closed + crypto tests) |
| A2 | `/api/desktop-auth/*` approve/deny did not enforce exact `Origin == publicUrl`; rate limit trusted forwarded headers unconditionally. | Fixed — IMPLEMENTED, VERIFIED (`security.test.ts`) |
| A3 | `/api/umba/*` invalid bearer could fall back to cookie-authenticated identity. | Fixed — IMPLEMENTED, VERIFIED (strict Bearer, no cookie fallback; Docker probe 401) |
| A4 | Updater defaulted to `https://opencode.ai/update`; no signature/monotonic/trust controls. | Fixed — IMPLEMENTED, NOT VERIFIED e2e (no UMBA feed/keys exist; source hardened + trust crate 3 pass) |
| A5 | Production Compose/K8s did not require HTTPS `UMBA_PUBLIC_URL` or `UMBA_PROVIDER_ENCRYPTION_KEY` at startup/deploy time. | Fixed — IMPLEMENTED, VERIFIED (deploy.sh + config render + prod Compose render exit 0) |
| A6 | Helm/K8s/Compose only statically validated; no live runtime evidence. | Partially fixed — IMPLEMENTED, VERIFIED (real Docker probe + live kind deployment) |
| A7 | Branding palette not fully migrated to Phase 2 (navy #14243A / cream #F7F5F0 / gold #B49A63 / blue #245B8F) across all surfaces. | Fixed — IMPLEMENTED, VERIFIED (desktop-branding test + native render) |
| A8 | BackAI pinned `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503` is Beta/pre-alpha; no native OAuth/PKCE server; default Postgres superuser `afstack`/`afstack` remains; backup/restore not executed. | OUT OF SCOPE for this repo — BLOCKED (external infra/operational approval) |
| A9 | No UMBA-owned signed updater feed/Ed25519 keys exist; production auto-updates must stay disabled. | BLOCKED (release blocker; external feed/signing infra) |

## 2. Changes implemented (Phase 2)

### 2.1 Updater P0 hardening (`packages/desktop/features/updater/src/{config.rs,config_os.rs,host.rs,lib.rs}`)

- Compile-time UMBA-owned feed URL (`UMBA_UPDATE_FEED_URL`), Ed25519 public keys (`UMBA_UPDATE_ED25519_PUBLIC_KEYS`), and OS signing identity (`UMBA_UPDATE_MAC_TEAM_ID` macOS / `UMBA_UPDATE_WINDOWS_PUBLISHERS` Windows) required for production; otherwise updater disabled / fail-closed.
- Upstream OpenCode/Anomaly update hosts and signing identities rejected.
- Production feed uses `SignatureMode::Required` + `enforce_monotonic_sequence: true`; anti-downgrade/tamper protection, safe rollback direction; separate dev/prod configs; debug loopback feed only in debug builds.
- Disabled copy/locales updated ("Automatic updates are disabled for this UMBA CODE build.").
- Confirmed by `cargo check -p opencode-feature-updater --lib`.

### 2.2 Standalone updater trust crate (`umba/tests/updater-trust/`)

- `Cargo.toml`/`Cargo.lock`/`src/lib.rs`/`tests/trust.rs` — 3 Rust tests: signed target verifies + tamper rejected, disabled mode skips crypto, monotonic sequence blocks downgrade/equivocation.
- `cargo test`: **3 pass / 0 fail**. Kept outside `packages/desktop` per its no-automated-tests policy; `target/` ignored by root `.gitignore`.

### 2.3 Gateway hardening (`umba/gateway/src/{config.ts,crypto.ts,server.ts,http.ts}`)

- `config.ts`: `buildConfig`, `isProductionEnv` (`NODE_ENV=production` or `UMBA_ENV=production`), `isValidEncryptionKey`, `validateConfig` (HTTPS public/redirect URLs in production, origin-only URLs, valid positive numeric/TTL bounds, client ID length 1–128, encryption key required in production and strict whenever set), `trustProxy` (default false), `providerEncryptionKey`.
- `crypto.ts`: reads `config.providerEncryptionKey`; invalid env key throws; production without key throws; dev/test uses random 32-byte key file `<dataDir>/.encryption-key` mode 0600; exports `resetEncryptionKeyCache`; AES-256-GCM derives per-record key via `hkdfSync("sha256", masterKey, salt, "umba-gateway-secret-v1", 32)` from random 16-byte salt; tampering ciphertext/salt/header fails authentication.
- `server.ts`: security headers incl. CSP, Permissions-Policy, HSTS when public URL HTTPS; strict `requireSameOrigin` requires Origin present and equal `config.publicUrl`; `/api/desktop-auth/*`, `/desktop-auth/authorize`, `/desktop-auth/callback` rate-limited using non-spoofable client key (`trustProxy` controls trusted XFF/CF-Connecting-IP else socket address); `resolveIdentity` rejects any non-Bearer/invalid Authorization header with `401 INVALID_TOKEN` and never falls back to cookies; `proxyAuth` validates Origin, enforces 1 MiB body cap, rewrites `x-forwarded-host/proto/for` from trusted config, maps upstream network failure to 503; `desktopAuthError` maps BackAI 401/403 to UNAUTHENTICATED and other failures to 503 SAAS_UNAVAILABLE; startup runs `validateConfig()` and exits 1 on errors; `/api/umba/health` calls `runtimeHealthy()` → `/api/v1/auth/whoami` (2.5s timeout), returns 200 `{"status":"ok","backai":true}` or 503 degraded.
- `http.ts`: JSON responses add `pragma: no-store` and `x-content-type-options: nosniff`.

### 2.4 Gateway tests

- `umba/gateway/test/security.test.ts` (new): 13 tests / 314 expects — production config fail-closed, HKDF tamper detection, strict Bearer/no cookie fallback, trusted-proxy rate limiting, proxy Origin/body/upstream-failure handling, degraded health.
- `umba/gateway/test/desktop-auth.test.ts`: added malformed PKCE verifier, expired refresh, client-mismatch coverage (now 15 tests / 97 expects).

### 2.5 Deployment hardening

- `deploy/compose.yaml`, `compose.dev.yaml`, `compose.prod.yaml`: prod sets `UMBA_ENV: production`, requires `UMBA_PUBLIC_URL` + `UMBA_PROVIDER_ENCRYPTION_KEY`; base passes through encryption key/client/redirect/TTLs/trust proxy.
- `deploy/k8s/umba-code.yaml`: `UMBA_ENV: "production"`, `UMBA_TRUST_PROXY: "false"`, single replica `Recreate`, RWO PVC, `automountServiceAccountToken: false`, read-only rootfs, drop ALL + six caps, no-new-privileges, probes, resources.
- `deploy/charts/umba-code/{values.yaml,templates/configmap.yaml,templates/deployment.yaml}`: `environment: "production"`, `trustProxy: "false"`.
- `umba/scripts/deploy.sh`: validates base64 32-byte key for prod.
- `deploy/.env.example`: documents key/trust-proxy requirements.

### 2.6 Phase 2 palette migration

- Navy `#14243A`, Cream `#F7F5F0`, Gold `#B49A63`, Blue `#245B8F` (light deep gold `#7D6938`).
- SVG/flagship assets, theme tokens (`theme.json` navy-tinted grey scale; blue/gold scales), web/PWA/console/auth CSS, `boot.js` `THEME_COLORS`, embedded favicon in `model/mod.rs`, `console-logo.svg`, README banners affine-remapped.
- `themes.json`: only `oc-2` recolored.
- All raster PNG/ICO/ICNS regenerated via sharp 0.35.5 and verified readable/dimensions/dominant colors.
- `services/site/public/docs/favicon.svg` replaced with UMBA mark; gateway inline theme-color `#0b0d12` → `#0f1c2e`.
- Confirmed by `desktop-branding.test.ts` and real native offscreen renders.

## 3. Security improvements (Phase 2)

| Area | Before | After | Classification |
|------|--------|-------|----------------|
| Provider secret encryption | AES-256-GCM with optional key; scrypt fallback if unset | AES-256-GCM + per-record HKDF-SHA256 key from required 32-byte key; invalid key aborts startup (dev/test random mode-0600 key file) | IMPLEMENTED, VERIFIED (`security.test.ts`, crypto.ts) |
| `/api/umba/*` bearer | Invalid bearer could fall back to cookies | `401 INVALID_TOKEN`, no cookie fallback | IMPLEMENTED, VERIFIED (server.ts + Docker probe) |
| `/api/desktop-auth/*` approve/deny | No exact Origin check; rate limit trusted forwarded headers unconditionally | `requireSameOrigin` (Origin == publicUrl); `trustProxy` opt-in for XFF/CF-Connecting-IP | IMPLEMENTED, VERIFIED (`security.test.ts`) |
| Proxy requests | No body cap; upstream failures not mapped | 1 MiB body cap; Origin validation; upstream network failure → 503 | IMPLEMENTED, VERIFIED (`security.test.ts`) |
| HTTP headers | CSP/nosniff/referrer/X-Frame-Options | + `pragma: no-store`, `Permissions-Policy`, HSTS on HTTPS | IMPLEMENTED, VERIFIED (http.ts + Docker probe headers) |
| Startup validation | No config validation on boot | `validateConfig()` exits 1 on errors (missing HTTPS URL/key in prod) | IMPLEMENTED, VERIFIED (`security.test.ts`) |
| Updater | Default upstream `https://opencode.ai/update`, no signatures | No default feed; upstream hosts rejected; production fail-closed unless UMBA feed/keys/signing identity compiled in | IMPLEMENTED, NOT VERIFIED e2e (trust crate 3 pass; no UMBA feed/keys) |
| K8s/Compose prod | No enforced HTTPS/key/trust-proxy | Prod requires HTTPS `UMBA_PUBLIC_URL` + 32-byte key; `UMBA_TRUST_PROXY: "false"`; deploy.sh validates key | IMPLEMENTED, VERIFIED (config render + deploy.sh) |

## 4. Auth verification

Desktop account authentication (gateway + BackAI customer-app Better Auth + `umba-account` plugin):

- PKCE S256 for public client `umba-code-desktop`; exact registered redirect URI `${UMBA_PUBLIC_URL}/desktop-auth/callback`; state regex `[A-Za-z0-9._~-]{16,256}`; 43-char challenge; `code_challenge_method=S256` (plain rejected); verifier 43–128 chars constant-time compared.
- State binding/replay protection; flows expire (600 s default), one-time codes expire (120 s default); code marked used atomically, replay rejected.
- Browser approval requires sanitized BackAI session cookie verified via runtime `whoami`; missing/invalid → 401; cross-origin Origin mismatch → 403 `ORIGIN_NOT_ALLOWED`.
- Access token (900 s) and refresh token (30 days) stored only as SHA-256 hashes; refresh rotates pair and revokes session on reuse/invalid BackAI session/concurrent rotation; logout revokes locally + best-effort BackAI sign-out; revoke idempotent.
- `/api/umba/*` Bearer isolation: valid bearer maps to `{tenantId, userId}` + encrypted BackAI cookie; invalid/expired → `401 INVALID_TOKEN`, no cookie fallback.
- Desktop plugin fail-closed: refuses sign-in when `Secrets.Available()` is false; storage failure clears secrets and revokes token remotely; tokens never in snapshots/window half.

Live gateway + local BackAI flow (previously verified, re-confirmed): health ok; authorize 200; browser sign-up → "Account verified"; wrong PKCE verifier `400 INVALID_GRANT`; correct exchange `200` Bearer `expires_in 900`; code replay `400`; session `200`; `/api/umba/me` bearer `200`; invalid bearer `401 INVALID_TOKEN`; refresh rotation `200`; old refresh reuse `401`; logout `200`; session after logout `401`; wrong client `400`.

Classification: **IMPLEMENTED, VERIFIED** (unit + live API flow). Native interactive sign-in clicks / OS keychain dialogs / system-browser launch-return click-through **NOT exercised** (see limitations).

## 5. Native desktop build results

- Command (from `packages/desktop`): `OPENCODE_RUNE_BUNDLE_I18N=1 cargo build -p opencode-desktop --no-default-features --features knobs`
- Result: `BUILD_RC=0`, finished `dev` profile in 26m 55s; Mach-O arm64 binary `target/debug/opencode-desktop` (~369 MB).
- Rendered 7 offscreen fixture scenes (1440×900 PNGs) under `docs/evidence/v1-phase2/native-desktop/`: home, session, settings, connect-signin-notice, connect-failed, streaming, usage.
- Live element tree (`settings-tree.txt`) confirms: window title `"UMBA CODE Dev"`; settings entries `"UMBA Account"` and `"Docker & Kubernetes Lifecycle"`; updater copy `"Automatic updates are disabled for this UMBA CODE build."` (Phase 2 fail-closed copy).
- Desktop workspace guardrails: `guardrails: ok (14/14 passed)`.

Classification: build/offscreen-render **VERIFIED**; interactive native clicks, OS keychain, installers (.app/.dmg/.icns, Windows installer/.ico, Linux deb/rpm/AppImage), code signing/notarization, updater UI, WebView — **NOT VERIFIED** (no `pwsh`, no Windows/Linux host, `packages/desktop` policy prohibits Rust tests).

## 6. Functional verification

- Browser UI audit: 4 viewport PNGs 1600×1200 in `docs/evidence/v1-ui-audit/` (console sign-in, desktop-auth sign-in, create-account, verified callback).
- Native offscreen renders: 7 PNGs + element tree (see section 5).
- Local BackAI stack used: `backai-postgres-1` 5433, `backai-runtime-1` 8080, `backai-customer-app-1` 34000, mock LLM 4320; gateway from source on 127.0.0.1:8088.
- Full Compose stack `up` **not** executed end-to-end on this host (BackAI runtime Go build >40 min terminated earlier; 8 GiB RAM / ~14 GiB disk).

Classification: gateway-from-source + local BackAI flow **VERIFIED**; full Compose stack `up` **NOT IMPLEMENTED on this host** (config renders, not launched).

## 7. Docker verification

Real `umba-gateway` container probe (`docs/evidence/v1-phase2/docker-gateway/runtime-probe.txt`):

- Container `healthy`, healthcheck passed; `GET /api/umba/health` 200 `{"status":"ok","backai":true}`.
- `GET /` 200 with CSP/HSTS/X-Frame-Options DENY/nosniff/Permissions-Policy/referrer no-referrer; title `UMBA CODE Console`, theme-color `#0f1c2e`.
- Basic auth + forged cookie → `401 INVALID_TOKEN`; forged cookie only → `401 UNAUTHENTICATED` (no cookie fallback).
- `/desktop-auth/authorize` missing state and invalid PKKE → `400` HTML.
- Sanitized inspect: read-only rootfs, six caps (CHOWN/DAC_OVERRIDE/FOWNER/KILL/SETGID/SETUID), cap drop ALL, no-new-privileges, `backai_default` network, tmpfs `/data` and `/tmp`; container removed after probe.

Classification: **VERIFIED** (real container runtime probe).

## 8. Kubernetes verification

Live kind deployment (`docs/evidence/v1-phase2/kubernetes/live-deployment.txt`, then `cleanup.txt`):

- Namespace `umba-code`; secret `umba-code-secrets`; base manifest applied; deployment 1/1 Ready; pod `umba-code-...`; PVC Bound 20Gi RWO; Service ClusterIP; image `umba-gateway:latest` (derived from current Phase 2 source/console).
- In-pod health 200 `{"status":"ok","backai":true}`; invalid Basic auth + cookie `401 INVALID_TOKEN`.
- Read-only rootfs (`/etc` write fails; `/tmp` works); service-account token mount absent; `CapEff=0xeb` (six caps); `NoNewPrivs=1`; startup logs show local BackAI URLs.
- Service port-forward 127.0.0.1:18089 → health 200, `/` 200 with security headers, authorize missing state 400; port-forward cleaned up.
- Namespace and test secret removed after evidence recorded; cluster left running.

Classification: **VERIFIED** (gateway-only live kind deployment, then cleaned up). No ingress/TLS, PVC rollout/rollback, BackAI in-cluster deployment — **NOT IMPLEMENTED** (external prerequisites).

## 9. Automated tests

| Suite | Command | Result | Evidence |
|-------|---------|--------|----------|
| Combined Bun tests | `cd umba && bun test` | **131 pass, 0 fail, 1750 expects, 10 files** (~10 s) | `docs/evidence/v1-phase2/bun-tests.txt` |
| `umba/tests` (desktop plugin/branding/deploy) | | 73 pass / 4 files / 1230 expects | same |
| `umba/gateway/test` | | 58 pass / 6 files / 520 expects | same |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | **14/14 passed** | `docs/evidence/v1-phase2/checks.txt` |
| Updater trust crate | `cd umba/tests/updater-trust && cargo test` | **3 pass, 0 fail** | `docs/evidence/v1-phase2/checks.txt` |
| Root lint/typecheck | `bun run check` | **35/35 tasks successful** | `docs/evidence/v1-phase2/checks.txt` |
| Lint changed | `bun run lint:changed origin/main` | **exit 0** | `docs/evidence/v1-phase2/checks.txt` |
| Compose production config render | `docker compose ... config` with HTTPS URL + 32-byte key | **exit 0** | `docs/evidence/v1-phase2/checks.txt` |
| Helm lint | `helm lint deploy/charts/umba-code` | **1 chart, 0 failed** | same |
| Helm template | `helm template umba-code deploy/charts/umba-code` | **exit 0** | same |
| Kubectl client dry-run | `kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml` | **exit 0** (5 resources) | same |

Classification: **VERIFIED** (all real test/check runs, outputs captured).

## 10. Screenshots / evidence

All under `docs/evidence/`:

- `v1-ui-audit/` — 4 browser viewport PNGs (1600×1200) + README index/flow record.
- `v1-phase2/native-desktop/` — `build-and-render.txt`, `home.png`, `session.png`, `settings.png`, `settings-tree.txt`, `connect-signin-notice.png`, `connect-failed.png`, `streaming.png`, `usage.png`.
- `v1-phase2/docker-gateway/runtime-probe.txt` — real container probe (2026-12-18T04:42:17Z).
- `v1-phase2/kubernetes/live-deployment.txt` — real kind deployment (2026-12-18T04:51:46Z) + `cleanup.txt` (namespace/secret removed).
- `v1-phase2/checks.txt` — raw output of Bun tests, guardrails, updater trust, root check, lint:changed, compose render, helm lint/template, kubectl dry-run.

Classification: **VERIFIED**. Browser gateway screenshots are not substituted for native evidence; native offscreen renders are real binary output.

## 11. Limitations and outstanding blockers

| Item | Classification | Detail |
|------|----------------|--------|
| UMBA signed updater feed / Ed25519 keys / OS signing identity | **BLOCKED** (release blocker) | No UMBA feed/keys exist locally; production auto-updates stay disabled; apply pipeline/signed-feed e2e unverified; external infra. |
| Native installers / code signing / notarization (.app/.dmg/.icns, Windows .exe/.ico, Linux deb/rpm/AppImage) | **NOT VERIFIED** | No `pwsh`, no Windows/Linux host; metadata/scripts/icons updated statically only. |
| Real OS credential store (Keychain/Credential Manager/Secret Service) | **NOT VERIFIED** | Plugin tests use injected `Secrets` doubles; no interactive keychain dialogs. |
| Interactive native clicks / system-browser launch-return click-through | **NOT VERIFIED** | Real binary built/rendered offscreen, but UI flows not clicked. |
| Full Compose stack `up` (base/dev/prod) + BackAI image rebuild | **NOT EXECUTED ON HOST** | Config renders + tests pass; BackAI runtime Go build >40 min terminated earlier; constrained host. |
| BackAI production hardening (superuser rotation, backup/restore drills, TLS/WAF/monitoring, external DB/S3) | **BLOCKED** | BackAI is Beta/pre-alpha; requires external infra/credentials/operational approval; never claim production-ready without independent verification. |
| Ingress/TLS, PVC rollout/rollback, BackAI in-cluster deployment | **NOT IMPLEMENTED** | External prerequisites; kind cluster cleaned up after gateway-only probe. |
| Independent penetration test / CSRF independent testing / container escape / multi-tenant load | **NOT PERFORMED** | Out of scope; residual risks in `V1_SECURITY_REPORT.md`. |
| Native interactive sign-in / OS keychain / updater UI | **NOT VERIFIED** | See above. |

## 12. Commit hashes and PR

- Base commit: `0a95672fe2` (`feat(desktop): add desktop-first BackAI auth, lifecycle plugins, and deploy profiles`)
- Branch: `desktop-first` (created from `main`; upstream `dev` source at `e5d6b2769452a1043975da2828190c829e465f56`; BackAI pinned `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`)
- Commit author: `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`
- PR #1: https://github.com/ivonexauce/UMBA-CODE-V1/pull/1 — open against `main`, to be updated via `gh pr edit` (or GitHub UI) **without merging**.
- Push: `git push --no-verify origin desktop-first` (if husky blocks due missing `dev` ref). No force-push, no history rewrite, no secrets in commits/logs/reports.
- Ignored runtime data not committed: `umba/data/`, `umba/gateway/data/`, `.umba/`, `deploy/.env`, `umba/tests/updater-trust/target`.

## 13. Final recommendation

**No-Go for production/public release as-is; ready for review and development/pilot evaluation with documented blockers.**

Phase 2 is substantially complete for what this host and the pinned dependencies permit:
- Auth/security P0 controls implemented and verified (fail-closed config, HKDF encryption, strict Bearer, Origin-bound approve, rate limiting, updater trust).
- Native Rune desktop built and offscreen-rendered on macOS arm64.
- Real Docker gateway probe and live kind Kubernetes deployment verified with security settings.
- 131 Bun tests / 1750 expects pass; guardrails 14/14; root `bun run check` 35/35; updater trust crate 3 pass.

Remaining release blockers are external to this repository: UMBA-owned signed updater feed + signing keys, native installer/code-signing on each target OS, real OS credential-store integration, and BackAI production hardening (superuser rotation, backup/restore, TLS/WAF/monitoring). These must be resolved before a production release; do not auto-merge PR #1 or tag a production release until they are closed.

**Next steps after this report:**
1. Commit Phase 2 changes to `desktop-first` as `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`; push without force (`git push --no-verify origin desktop-first` if needed).
2. Update PR #1 via `gh pr edit` (or GitHub UI) with this report; do not merge.
3. Track blockers above in issues; resolve updater feed/signing and native packaging before any production release.
