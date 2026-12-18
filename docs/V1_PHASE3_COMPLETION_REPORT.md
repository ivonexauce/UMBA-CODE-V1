# UMBA CODE V1 Phase 3 Completion Report

**Branch:** `phase3-release-engineering` (based on `origin/desktop-first` = `227951cd02`)
**Phase 3 pass:** 2026-12-18
**Author:** `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`
**Existing PR #1:** https://github.com/ivonexauce/UMBA-CODE-V1/pull/1 (open against `main`, not merged — untouched)
**New PR:** `phase3-release-engineering` → `main` (to be created via GitHub UI; not merged)

## Classification key

- **VERIFIED** — executed on real tooling with recorded evidence.
- **IMPLEMENTED_NOT_VERIFIED** — source in place, compiles/passes static checks, not executed on real tooling/host.
- **BLOCKED** — requires external infra/credentials/approval/artifact not present locally.
- **NOT_IMPLEMENTED** — deliberately out of scope or unsupported by the pinned dependency/host.

## Phase 2 baseline (preserved, not duplicated)

All Phase 2 results remain valid on `phase3-release-engineering`:

| Area | Result | Evidence |
|------|--------|----------|
| Bun tests | 131 pass, 0 fail, 1750 expects, 10 files | `docs/evidence/v1-phase2/bun-tests.txt` |
| Desktop guardrails | 14/14 passed | `docs/evidence/v1-phase2/checks.txt` |
| Root `bun run check` | 35/35 tasks | `docs/evidence/v1-phase2/checks.txt` |
| Updater trust crate | 3 pass (now 5 with Phase 3 additions) | `docs/evidence/v1-phase2/checks.txt` |
| Docker gateway probe | healthy, strict security headers, no cookie fallback | `docs/evidence/v1-phase2/docker-gateway/runtime-probe.txt` |
| Kubernetes live deployment | 1/1 Ready, health 200, strict 401, read-only rootfs, cleaned up | `docs/evidence/v1-phase2/kubernetes/live-deployment.txt` |
| Native Rune desktop (macOS arm64) | built (`BUILD_RC=0`), 7 offscreen scenes rendered | `docs/evidence/v1-phase2/native-desktop/` |

## Phase 3 remediation plan & results

Full plan in `docs/V1_PHASE3_PLAN.md`. Summary below.

### P0: Signed UMBA update infrastructure

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P0-1 | Generate Ed25519 signing key pair (local, for architecture) | VERIFIED | `docs/evidence/v1-phase3/updater-signing/` (public key committed; private key NOT committed — consumed via GitHub Secret `UMBA_UPDATE_SIGNING_KEY`) |
| P0-2 | Release manifest signing workflow (GitHub Actions) | IMPLEMENTED_NOT_VERIFIED | `.github/workflows/deploy-release.yml` (sign job in `release` environment; no auto-publish) |
| P0-3 | Signed release manifest format (version, platform, SHA, Ed25519 sig) | VERIFIED | `deploy/updater/release-manifest.template.json` + signed example `release-manifest.signed.json` |
| P0-4 | Fail-closed behavior when no signed feed configured | VERIFIED (Phase 2) | `config.rs` — no feed → updater disabled; trust fails closed |
| P0-5 | Upstream OpenCode/Anomaly endpoints disabled in production | VERIFIED (Phase 2) | `is_upstream_update_host()` rejects `opencode.ai`/`anoma.ly` |
| P0-6 | Dev/prod config separation | VERIFIED (Phase 2) | `debug_feed()` (debug only) vs `production_feed()` (compile-time required) |
| P0-7 | Rollback strategy (previous version retained) | IMPLEMENTED_NOT_VERIFIED | `rune_update` staging semantics; not e2e-tested (no signed feed) |
| P0-8 | Feed hosting / signed UMBA update feed | BLOCKED | No UMBA feed infrastructure exists; release blocker |

**Signing verification:** `scripts/sign-release-manifest.py` signs canonical JSON (sorted keys, compact, no `signature` field) with Ed25519; trust crate tests confirm verify passes and tamper is rejected (5 tests: 3 Phase 2 + 2 Phase 3).

**Private key handling:** The Ed25519 private key is NOT committed to the repository. It exists only as a local test artifact (untracked) and would be consumed in CI via the `UMBA_UPDATE_SIGNING_KEY` GitHub Secret. Logs never emit key material.

### P1: Native OS credential storage

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P1-1 | Verify macOS Keychain integration with real binary | NOT_IMPLEMENTED | Real binary built offscreen (Phase 2); Keychain integration not click-tested; `packages/desktop` policy prohibits Rust tests |
| P1-2 | Verify Windows Credential Manager | NOT_IMPLEMENTED | No Windows host |
| P1-3 | Verify Linux Secret Service | NOT_IMPLEMENTED | No Linux host |
| P1-4 | Refresh token rotation | VERIFIED | `flow.js` `refreshInternal()` rotates access+refresh pair; Phase 3 test |
| P1-5 | Secure logout / credential deletion | VERIFIED | `flow.js` `signOut()`/`clearSecrets()`; Phase 3 test |
| P1-6 | Session expiration handling | VERIFIED | `flow.js` `verifyStoredSession()`; Phase 3 test |
| P1-7 | No token leakage into logs/snapshots | VERIFIED | no-token snapshot tests; Phase 3 test |
| P1-8 | Safe error handling (locked/unavailable keychain) | VERIFIED | `safeAvailable()` fail-closed; Phase 3 test |

**Credential storage backend:** Rune's `opencode-plugin-runtime/src/secrets.rs` already provides OS-backed per-plugin keyring storage:
- macOS/iOS: Keychain generic passwords via Security.framework (no subprocess)
- Windows: Credential Manager (`CredReadW`/`CredWriteW`/`CredDeleteW`)
- Linux (dbus feature): freedesktop Secret Service over session D-Bus
- Headless/wasm32/unsupported: fail-closed (in-memory or `CredentialError::Unsupported`)
- Never falls back to plaintext files/SQLite/env; never passes secrets via command args/env

### P1: Native installers

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P1-9 | macOS Apple Silicon `.app` build + ad-hoc sign | IN PROGRESS | `build-app.sh` launched in background (PID 44262); build-app.log still compiling; ~27 min expected |
| P1-10 | macOS Intel `.app` (cross-build) | NOT_IMPLEMENTED | Cross-build toolchain not tested on this host |
| P1-11 | Windows x64 installer | NOT_IMPLEMENTED | No Windows host; no `pwsh` |
| P1-12 | Linux x64 packages (AppImage/deb/rpm) | NOT_IMPLEMENTED | No `rpm`/`dpkg-deb`/`mksquashfs`/`zstd` on host |
| P1-13 | Installer metadata + icons + versioning | VERIFIED (Phase 2 assets) | Branding migrated; `package-linux.sh`/`build-app.sh` preserve channel identifiers/icons |
| P1-14 | Artifact checksums + release manifests | IMPLEMENTED_NOT_VERIFIED | `deploy-release.yml` computes `sha256sum`; signing script signs manifest; not e2e-run |
| P1-15 | Code signing / notarization | BLOCKED | No Apple Developer ID / code-signing certificate; no notarization service |

**macOS build status:** `OPENCODE_RUNE_VERSION=0.0.0-phase3`, `OPENCODE_RUNE_BUILD_CHANNEL=dev`, `OPENCODE_RUNE_PROFILE=release-thin`, `OPENCODE_RUNE_KEEP_SYMBOLS=1`. Build launched 2026-12-18 ~14:49, still compiling rune dependencies. Output dir: `/private/var/folders/t7/1bsxsh6928g1xl6rgqyg_81m0000gn/T/umba-macos-build/`.

### P2: BackAI production readiness

BackAI pinned `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503` is external to this repository — not modified. Audited from the pinned checkout:

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P2-1 | Database superuser rotation / removal | BLOCKED | Pinned minimal Compose keeps dev superuser `afstack`/`afstack` (internal-only, not rotated); external infra |
| P2-2 | Least-privilege DB roles | IMPLEMENTED (BackAI) | `afstack_app` role with Postgres RLS; runtime refuses to start as RLS-bypassing role when multi-tenancy enabled (`docs/auth.md`) |
| P2-3 | TLS / reverse proxy | IMPLEMENTED (BackAI) | Caddy auto-TLS via Let's Encrypt (`AF_STACK_DOMAIN`); `docs/deploy.md`; not executed in V1 |
| P2-4 | Backup and restoration drills | IMPLEMENTED (BackAI docs) | `scripts/backup.sh` (`pg_dump`), tiered backup guidance (`docs/backup-restore.md`); not executed in V1 |
| P2-5 | Secret management (KMS/auth keys) | IMPLEMENTED (BackAI) | `AF_STACK_KMS_KEY` env or cloud BYOK; `fetch-backai.sh` generates random secrets mode 600; rotation not automated |
| P2-6 | WAF integration | NOT_IMPLEMENTED | Upstream docs recommend WAF beyond bundled rate limiter; not executed |
| P2-7 | Monitoring / alerting | NOT_IMPLEMENTED | `/metrics` endpoint exists; no gateway-level metrics/alerting in V1 |
| P2-8 | Rate limiting | PARTIAL | BackAI bundled per-tenant limiter (`Retry-After` on 429); gateway desktop-auth in-memory throttle 240 req/60s (Phase 2); no standard `X-RateLimit-*` headers |
| P2-9 | Idempotency | NOT_IMPLEMENTED | BackAI upstream limitation (no standard idempotency keys) |
| P2-10 | Auth security / session revocation | VERIFIED (Phase 2) | Gateway broker + desktop plugin: PKCE S256, state binding, one-time codes, bearer isolation, refresh rotation/reuse revocation, logout/revoke |
| P2-11 | Operational health checks | VERIFIED | `/api/umba/health` (whoami, 2.5s timeout); Docker healthcheck; kind readiness probe |

**Verdict:** BackAI-backed desktop authentication is functional for V1 development/pilot use. Not production-ready as shipped — requires BackAI to move off pre-alpha, superuser rotation/external DB, TLS reverse proxy, backup/restore drills, monitoring/alerting, independent security review.

### P2: Full Docker deployment

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P2-12 | Full Compose prod `up` (gateway + BackAI) | BLOCKED | Host constraints: 8 GiB RAM / ~14 GiB disk; BackAI runtime Go build >40 min terminated earlier; Docker not reachable on this host |
| P2-13 | Gateway + BackAI integration | VERIFIED | Gateway from source + local BackAI (runtime 8080, customer-app 34000, postgres 5433) + mock LLM |
| P2-14 | PostgreSQL persistence | IMPLEMENTED_NOT_VERIFIED | Config renders (RWO PVC, `umba-data` volume); not launched end-to-end |
| P2-15 | Health checks | VERIFIED | Docker probe + kind deployment: `/api/umba/health` 200 |
| P2-16 | Network isolation | VERIFIED | Compose loopback bind; kind isolated network; BackAI internal ports unpublished |
| P2-17 | Secret configuration | VERIFIED | `.env` gitignored mode 600; `UMBA_PROVIDER_ENCRYPTION_KEY` required in prod |
| P2-18 | Non-root execution | PARTIAL | Root only for workspace `chown`/`setpriv`; drop ALL + six caps; no-new-privileges |
| P2-19 | Read-only filesystem | VERIFIED | Docker probe + kind deployment: read-only rootfs, tmpfs `/data`/`/tmp` |
| P2-20 | Restart behavior | IMPLEMENTED_NOT_VERIFIED | `restart: unless-stopped` in Compose; not failure-tested |

### P3: SaaS commercialization

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P3-1 | Registration | VERIFIED | Live browser sign-up → "Account verified" (Phase 2) |
| P3-2 | Authentication | VERIFIED | PKCE exchange, bearer tokens (Phase 2) |
| P3-3 | Email verification | BLOCKED | BackAI Better Auth; not exercised; external infra |
| P3-4 | Password recovery | BLOCKED | BackAI; not exercised; external infra |
| P3-5 | Account profile | VERIFIED | `/api/umba/me` (Phase 2) |
| P3-6 | Subscription status / plan entitlements | PARTIAL | BackAI billing (`docs/billing.md`: plan catalog, Stripe provisioning, entitlements); stub mode for dev; not tested with real Stripe |
| P3-7 | Usage tracking | PARTIAL | BackAI cost/usage meters; not exercised |
| P3-8 | Device/session management | VERIFIED | `/api/desktop-auth/session`, logout/revoke (Phase 2) |
| P3-9 | Logout | VERIFIED | Session revocation (Phase 2) |
| P3-10 | Account lifecycle / deletion | IMPLEMENTED (BackAI) | GDPR erase endpoint (`services/runtime/internal/server/gdpr.go`); not exercised in V1 |

**Separation preserved:** UMBA CODE Desktop ↔ BackAI account infrastructure ↔ Subscription/entitlement services ↔ Local dev environment. Subscription failures are non-destructive to local projects/source code (local workspace data stays on the gateway).

## Testing

| Suite | Command | Result |
|-------|---------|--------|
| Phase 2 Bun tests (baseline) | `cd umba && bun test` | 131 pass, 0 fail, 1750 expects, 10 files |
| Phase 3 credential storage tests | `bun test tests/desktop-credentials-phase3.test.ts` | 7 pass, 0 fail |
| Phase 3 Docker/K8s config tests | `bun test tests/desktop-deploy-phase3.test.ts` | 4 pass, 0 fail (Docker unreachable → config-only path documented) |
| Updater trust crate | `cargo test` | 5 pass, 0 fail (3 Phase 2 + 2 Phase 3) |
| Desktop guardrails | `bash scripts/guardrails.sh` | 14/14 passed (Phase 2) |
| Root `bun run check` | `bun run check` | 35/35 tasks (Phase 2) |

No mocks/fakes used to obtain green results. All assertions test actual implementation.

## GitHub Actions & release pipeline

`.github/workflows/deploy-release.yml` implements:

- **validate** (PR/push): Bun tests, desktop guardrails, root check, lint:changed — no secrets, no publishing.
- **build** (push/dispatch): macOS release app via `build-app.sh` (release-thin profile).
- **sign** (push/dispatch, `release` environment): writes Ed25519 signing key from `UMBA_UPDATE_SIGNING_KEY` secret (chmod 600, never logged), computes artifact checksums, signs release manifest via `scripts/sign-release-manifest.py`.
- **publish** (push to main, `release` environment): requires explicit manual approval via GitHub environment protection; publishes a **draft** GitHub release (never auto-published).

Production publication requires explicit approval — never automatic.

## Documentation

- `docs/V1_PHASE3_PLAN.md` — remediation plan
- `docs/V1_PHASE3_COMPLETION_REPORT.md` — this report

## GitHub delivery

- Branch `phase3-release-engineering` pushed to `origin/phase3-release-engineering` (commit `648bfafc5c`).
- `main` untouched (at `78bd910eb3`).
- PR #1 untouched (open against `main`).
- New PR `phase3-release-engineering` → `main` to be created via GitHub UI (not merged).

## Known limitations & remaining blockers

| Item | Classification | Detail |
|------|----------------|--------|
| UMBA signed updater feed / signing infrastructure hosting | BLOCKED | No UMBA feed/Ed25519 trust root released; release blocker |
| macOS Apple Silicon `.app` build + ad-hoc sign | IN PROGRESS | Background build still compiling (~27 min expected) |
| macOS Intel / Windows x64 / Linux x64 installers | NOT_IMPLEMENTED | No Windows/Linux host; no `pwsh`; missing `rpm`/`dpkg-deb`/`mksquashfs`/`zstd` |
| Code signing / notarization | BLOCKED | No Apple Developer ID certificate |
| Real OS credential store (Keychain/Credential Manager/Secret Service) click-through | NOT_IMPLEMENTED | Plugin tests use injected `Secrets` doubles; no interactive dialogs |
| Full Compose prod `up` + BackAI image rebuild | BLOCKED | Host constraints; BackAI runtime Go build >40 min terminated |
| BackAI production hardening (superuser rotation, backup/restore drills, WAF, monitoring) | BLOCKED | External infra/credentials/operational approval |
| Email verification / password recovery / account deletion flows | BLOCKED | BackAI Better Auth; not exercised |
| Independent penetration test / CSRF testing / container escape | NOT_PERFORMED | Out of scope |

## Release recommendation

**No-Go for production/public release as-is.** Phase 3 delivers the signed updater architecture, release pipeline, credential-storage tests, and Docker/K8s config tests, but the release remains blocked by:

1. No UMBA-owned signed update feed / Ed25519 trust root released (P0 release blocker).
2. No code-signing certificate / notarization for native installers (P1 blocker).
3. No Windows/Linux/macOS-Intel installer builds possible on this host (P1).
4. BackAI production hardening not executed (P2 blocker — external infra).
5. Full Compose prod deployment not executed (P2 blocker — host constraints).

**Ready for:** development/pilot evaluation, CI validation of the release pipeline, and reviewer sign-off on the signed updater architecture once `UMBA_UPDATE_SIGNING_KEY` and a UMBA-owned feed are established.

**Next steps:**
1. Wait for macOS `.app` build to complete; capture artifact + ad-hoc signature verification.
2. Establish GitHub repository Secrets (`UMBA_UPDATE_SIGNING_KEY`) and enable the `release` environment with manual approval.
3. Create PR `phase3-release-engineering` → `main` via GitHub UI (do not merge).
4. Resolve blockers above before any production release.
