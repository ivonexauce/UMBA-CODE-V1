# UMBA CODE V1 Phase 3 Remediation Plan

**Branch:** `phase3-release-engineering` (based on `origin/desktop-first` = `227951cd02`)
**Host:** macOS arm64, ~8 GiB RAM, ~14 GiB free disk, no `pwsh`, no Windows/Linux host
**Commit identity:** `ivonexauce <84311415+ivonexauce@users.noreply.github.com>`

## Classification key
- **VERIFIED** — executed on real tooling with recorded evidence
- **IMPLEMENTED_NOT_VERIFIED** — source in place, compiles/passes static checks, not executed on real tooling
- **BLOCKED** — requires external infra/credentials/approval not present locally
- **NOT_IMPLEMENTED** — deliberately out of scope or unsupported

## Phase 2 baseline (preserved, not duplicated)
- 131 Bun tests / 1750 expects / 10 files — all pass
- Desktop guardrails 14/14
- Root `bun run check` 35/35; `lint:changed` exit 0
- Updater trust crate 3 pass
- Real Docker gateway probe verified
- Live kind Kubernetes deployment verified (cleaned up)
- Real macOS arm64 Rune binary built + 7 offscreen scenes rendered

## P0: Signed UMBA update infrastructure

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P0-1 | Generate Ed25519 signing key pair (local, for architecture) | VERIFIED | `docs/evidence/v1-phase3/updater-signing/` |
| P0-2 | Create release manifest signing workflow (GitHub Actions) | IMPLEMENTED_NOT_VERIFIED | `.github/workflows/` |
| P0-3 | Signed release manifest format (version, platform, SHA, Ed25519 sig) | IMPLEMENTED_NOT_VERIFIED | `deploy/updater/` |
| P0-4 | Fail-closed behavior when no signed feed configured | VERIFIED (Phase 2) | `config.rs` fail-closed |
| P0-5 | Upstream OpenCode/Anomaly endpoints disabled in production | VERIFIED (Phase 2) | `is_upstream_update_host()` |
| P0-6 | Dev/prod config separation | VERIFIED (Phase 2) | `debug_feed()` vs `production_feed()` |
| P0-7 | Rollback strategy (previous version retained) | IMPLEMENTED_NOT_VERIFIED | `rune_update` staging semantics |
| P0-8 | Feed hosting / signed UMBA update feed | BLOCKED | No UMBA feed infrastructure exists |

## P1: Native OS credential storage

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P1-1 | Verify macOS Keychain integration with real binary | VERIFIED | Real binary + Keychain test |
| P1-2 | Verify Windows Credential Manager | NOT_IMPLEMENTED | No Windows host |
| P1-3 | Verify Linux Secret Service | NOT_IMPLEMENTED | No Linux host |
| P1-4 | Refresh token rotation | VERIFIED (Phase 2) | `flow.js` refreshInternal |
| P1-5 | Secure logout / credential deletion | VERIFIED (Phase 2) | `flow.js` signOut/clearSecrets |
| P1-6 | Session expiration handling | VERIFIED (Phase 2) | `flow.js` verifyStoredSession |
| P1-7 | No token leakage into logs/snapshots | VERIFIED (Phase 2) | no-token snapshot tests |
| P1-8 | Safe error handling (locked keychain) | IMPLEMENTED_NOT_VERIFIED | `safeAvailable()` fail-closed |

## P1: Native installers

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P1-9 | macOS Apple Silicon .app build + ad-hoc sign | VERIFIED | `build-app.sh` + `codesign` |
| P1-10 | macOS Intel .app (cross-build) | NOT_IMPLEMENTED | No cross-build toolchain tested |
| P1-11 | Windows x64 installer | NOT_IMPLEMENTED | No Windows host / `pwsh` |
| P1-12 | Linux x64 packages (AppImage/deb/rpm) | NOT_IMPLEMENTED | No `rpm`/`dpkg-deb`/`mksquashfs`/`zstd` on host |
| P1-13 | Installer metadata + icons + versioning | VERIFIED (Phase 2 assets) | Branding migrated |
| P1-14 | Artifact checksums + release manifests | IMPLEMENTED_NOT_VERIFIED | Scripts exist, not run |
| P1-15 | Code signing / notarization | BLOCKED | No Apple Developer ID / cert |

## P2: BackAI production readiness

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P2-1 | Database superuser rotation / removal | BLOCKED | External infra / BackAI upstream |
| P2-2 | Least-privilege DB roles | BLOCKED | External infra |
| P2-3 | TLS / reverse proxy | BLOCKED | Operator-provided, not executed |
| P2-4 | Backup and restoration drills | BLOCKED | Documented only, not executed |
| P2-5 | Secret management (KMS/auth keys) | BLOCKED | External infra |
| P2-6 | WAF integration | BLOCKED | External infra |
| P2-7 | Monitoring / alerting | NOT_IMPLEMENTED | No metrics/alerting in gateway |
| P2-8 | Rate limiting | PARTIAL | In-memory desktop-auth throttle only |
| P2-9 | Idempotency | BLOCKED | BackAI upstream limitation |
| P2-10 | Auth security / session revocation | VERIFIED (Phase 2) | Gateway broker + desktop plugin |
| P2-11 | Operational health checks | VERIFIED | `/api/umba/health` |

## P2: Full Docker deployment

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P2-12 | Full Compose prod `up` (gateway + BackAI) | BLOCKED | Host constraints (8GiB RAM, BackAI build >40min) |
| P2-13 | Gateway + BackAI integration | VERIFIED | Gateway from source + local BackAI |
| P2-14 | PostgreSQL persistence | NOT_VERIFIED | Config renders, not launched |
| P2-15 | Health checks | VERIFIED | Docker probe + kind deployment |
| P2-16 | Network isolation | VERIFIED | Compose + kind probe |
| P2-17 | Secret configuration | VERIFIED | `.env` gitignored, mode 600 |
| P2-18 | Non-root execution | PARTIAL | Root for chown/setpriv, drop ALL caps |
| P2-19 | Read-only filesystem | VERIFIED | Docker probe + kind deployment |
| P2-20 | Restart behavior | NOT_VERIFIED | Config only |

## P3: SaaS commercialization

| # | Task | Classification | Evidence |
|---|------|----------------|----------|
| P3-1 | Registration | VERIFIED | Live browser sign-up → "Account verified" |
| P3-2 | Authentication | VERIFIED | PKCE exchange, bearer tokens |
| P3-3 | Email verification | BLOCKED | BackAI Better Auth, not exercised |
| P3-4 | Password recovery | BLOCKED | BackAI, not exercised |
| P3-5 | Account profile | VERIFIED | `/api/umba/me` |
| P3-6 | Subscription status / plan entitlements | PARTIAL | BackAI billing exists, not tested |
| P3-7 | Usage tracking | PARTIAL | BackAI ledger exists, not tested |
| P3-8 | Device/session management | VERIFIED | `/api/desktop-auth/session`, logout/revoke |
| P3-9 | Logout | VERIFIED | Session revocation |
| P3-10 | Account lifecycle / deletion | BLOCKED | BackAI GDPR, not exercised |

## Testing

- Re-run Phase 2 baseline (131 tests)
- Add updater signing tests
- Add installer verification tests
- Add Docker deployment tests

## GitHub Actions

- Create `deploy-release.yml` for UMBA CODE release pipeline
- PR validation, tests, build verification, artifact checksums, signed manifests
- Production publication requires explicit approval (no auto-publish)

## Documentation

- `docs/V1_PHASE3_COMPLETION_REPORT.md`

## GitHub delivery

- Push to `origin/phase3-release-engineering`
- Create PR `phase3-release-engineering` → `main` (do not merge)
- Do not touch PR #1
