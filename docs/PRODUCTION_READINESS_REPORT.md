# UMBA CODE V1 — Production Readiness Report

**Date:** 2026-12-20
**Worktree:** `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` (branch `production-hardening`,
based on `f9ce7de3cc` = `phase4-chrome-extension` / `desktop-first` + Phase 3)

## Commits in this phase

| Commit | Summary |
| --- | --- |
| `c57d3a9e06` | `fix(security): require approval for shell by default, encrypt workspace keys, enforce same-origin cookie mutations` |
| `c146ca9669` | `feat(release): package macOS DMG/ZIP and wire cross-platform installer workflow` |
| `7ae290ccff` | `docs(production): document hardening, installers, gateway and readiness` |
| this report commit | `docs(production): add production readiness report` |

Other lines: website worktree `feature/umba-code-website` = `b9e9eb7816` (live deployed, unchanged);
`main` = `78bd910eb3` (untouched); main checkout `phase4-chrome-extension` = `f9ce7de3cc` with
uncommitted Phase 4 browser-extension work preserved untouched (`.umba` symlink left untracked,
gitignored by pattern).

## Acceptance criteria status

| # | Criterion | Status | Evidence / blocker |
| --- | --- | --- | --- |
| 1 | Real desktop installers exist / install / launch | **PARTIAL** | macOS arm64 **DMG + ZIP** built (2026-12-20): 212,800,147 B DMG `37fc9782…9eb44`, 211,826,038 B ZIP `e0b1f9b5…9d3c`. Verified: checksum OK, DMG mounts with `Applications` symlink, app copies, `codesign --verify --deep --strict` valid (ad-hoc), `--version` = `opencode-rune 0.0.0-phase3 (dev)`, launch stays alive, ZIP extraction valid. **Unsigned/ad-hoc dev artifact, not notarized, not published.** Windows/Linux installers have CI jobs but were not built/verified on this host (`BLOCKED`). Pipeline itself valid YAML; not executed on CI. |
| 2 | Desktop-first OpenCode-equivalent app with BackAI auth returning to desktop | **PARTIAL** | Desktop app + `umba-account`/`umba-lifecycle` plugins preserved; PKCE S256/one-time-code/refresh-rotation/desktop handoff tests pass in `umba` (148 tests). Existing arm64 bundle launches. Live production BackAI + gateway not deployed (`UMBA_GATEWAY_ORIGIN` unset), interactive real sign-in not exercised → **BLOCKED**. |
| 3 | Secure SaaS infrastructure | **PARTIAL** | Implemented + tested: shell/external-directory default `ask` (fix + regression tests), workspace `engine_key`/`engine_password` AES-256-GCM at rest with startup migration, exact same-origin enforcement on all cookie-authenticated mutations (`/api/auth/*`, `/api/umba/*`), existing gateway identity/tenant/model/encryption checks. Live deployment, TLS, backups, monitoring, real provider/Stripe keys → **BLOCKED**; independent pentest → **NOT IMPLEMENTED**. |

## Verification executed

| Check | Command / target | Result |
| --- | --- | --- |
| UMBA + gateway + plugin + release tests | `cd umba && bun test` | **PASS** — 148 pass, 0 fail, 1892 expect calls, 13 files |
| Core permission/shell regression tests | `cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts` | **PASS** — 280 pass, 7 skip, 0 fail |
| Core typecheck | `cd packages/core && bun run typecheck` | **PASS** — no type errors (2,256 files) |
| Schema typecheck | `cd packages/schema && bun run typecheck` | **PASS** — no type errors (143 files) |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | **PASS** — 14/14 |
| Updater trust crate | `cd umba/tests/updater-trust && cargo test` | **PASS** — 5 tests pass |
| Compose prod render | `cd umba && bun test tests/desktop-deploy-phase3.test.ts` | **PASS** — 4 pass (requires `.umba/backai/docker-compose.yml`) |
| macOS installer verification | `bash packages/desktop/apps/desktop/scripts/package-macos.sh` + mount/copy/launch check | **PASS** for ad-hoc dev artifact — log at `docs/evidence/production-hardening/macos-installer-verification.log` |
| Release workflow syntax | PyYAML parse of `.github/workflows/deploy-release.yml` | **PASS** — 7 jobs parsed |
| Live website | HTTPS checks + Playwright 5 viewports | **PASS** — see below |

### Live website verification (`https://code.umbaconsulting.com`)

- `GET /` → 200, `GET /download/` → 200, `GET /api/health` → 503
  `{"error":{"code":"GATEWAY_NOT_CONFIGURED",...}}` (expected: no gateway configured on static host).
- Security headers on `/download/`: CSP (self/hash, `frame-ancestors 'none'`), HSTS
  `max-age=31536000; includeSubDomains`, `x-content-type-options: nosniff`.
- Download Centre live shows honest "Coming soon — not yet available"; no fake links.
- Playwright across **5 viewports × 9 routes** (375×812, 768×1024, 1280×800, 1440×900, 1920×1080;
  `/`, `/download/`, `/docs/`, `/models/`, `/developers/`, `/free-ai/`, `/pricing/`, `/about/`,
  `/console/`): all 45 HTTP 200, correct titles/h1, zero horizontal overflow; mobile nav opens at
  375 and 768; `/account/` shows honest unavailability. `/console/` receives expected 503 from
  `/api/auth/get-session` (no gateway configured) and renders honest unavailable state — recorded
  in `docs/evidence/production-hardening/website-live-check.log`. No website source was modified;
  Hostinger deployment remains the existing `b9e9eb7816` build.

## Security changes in detail

1. **Shell execution default-deny at schema boundary** (`packages/schema/src/agent.ts`):
   default agent permissions now include `shell: * ask` and `external_directory: * ask` after the
   catch-all allow rule (and `.env` asks retained). Regression tests:
   `packages/core/test/permission.test.ts` (policy evaluates shell/external_directory to `ask`,
   reads still `allow`) and `packages/core/test/tool-shell.test.ts` (default permissions emit a
   `shell` request and denied command does not execute). Explicit user rules can still allow.
2. **Workspace credentials encrypted at rest** (`umba/gateway/src/db.ts`): `engine_key` and
   `engine_password` stored as `enc:v1:<AES-256-GCM/HKDF>`, transparently decrypted for gateway
   internal use, never returned by API; `migrateWorkspaceSecrets()` converts legacy plaintext rows
   at startup (idempotent). Test in `umba/gateway/test/security.test.ts` asserts raw SQLite rows
   contain ciphertext prefix and no plaintext, round-trip works, legacy row migration works, and
   API responses do not leak secrets.
3. **Same-origin CSRF protection for cookie-authenticated mutations** (`umba/gateway/src/server.ts`,
   `umba/gateway/src/api.ts`): `/api/auth/*` and `/api/umba/*` non-GET/HEAD requests authenticated by
   cookie must have `Origin === UMBA_PUBLIC_URL`, otherwise `403 ORIGIN_NOT_ALLOWED` (missing
   Origin rejected). Bearer-authenticated requests exempt. Test covers missing Origin, cross-origin,
   valid same-origin workspace creation, encrypted credential storage, and non-leaking reads;
   existing proxy test updated for missing Origin.
4. **Release workflow repaired** (`.github/workflows/deploy-release.yml`): previous version only
   archived the app folder, lacked Linux/Windows, attempted to sign an unsubstituted template
   (`{{VERSION}}` placeholders) and had undefined `needs.sign.outputs.version`. New workflow builds
   macOS arm64/x64 (DMG+ZIP via new `package-macos.sh`), Linux x64/arm64 (AppImage/deb/rpm/tar.zst),
   Windows x64 (setup.exe/zip/tar.zst), computes `SHA256SUMS`, and publishes a **draft** release only
   after protected `release` environment approval, Ed25519 manifest signing via
   `UMBA_UPDATE_SIGNING_KEY`, and stable-signing gate (`UMBA_MAC_SIGNED` or explicit
   `publish_unsigned=true`). YAML validated; execution on GitHub Actions not run — requires pushing
   the branch/tag or merging to default branch, which needs explicit authorization.

## Blockers (not resolved)

- **Signing credentials**: no Apple Developer ID / notarization, no Windows Authenticode certificate,
  no production `UMBA_UPDATE_SIGNING_KEY`/trust root/update feed. Updater fails closed/disabled.
- **Windows/Linux installer builds**: workflow jobs ready but unexecuted; require CI authorization and
  runner availability/verification.
- **Live SaaS deployment**: no production gateway deployed, no `UMBA_GATEWAY_ORIGIN` set on the
  website, no live BackAI Postgres/runtime/customer-app with real credentials, no Stripe/email/2FA/SSO
  configuration.
- **Live end-to-end auth/model testing**: real browser sign-in returning to desktop, OS keychain
  dialogs, real provider API keys, local model downloads, and live billing were not exercised.
- **Operations**: TLS reverse proxy, backups/restore drills, monitoring/WAF, rate limiting at scale,
  multi-replica/HA not executed.
- **Independent security assessment / penetration test**: cannot be performed by the agent; status
  **NOT IMPLEMENTED**. Residual items: no per-session CSRF tokens, SQLite single-instance design,
  symlink escape untested, engine Basic Auth password process-local, container resource limits absent.
- **BackAI**: upstream Beta/pre-alpha; default Postgres superuser in pinned compose must be rotated or
  replaced with managed DB.
- **Website consistency**: live website branch still documents pre-Phase-4 limitations (plaintext
  workspace keys, CSRF untested, no installer artifacts); it is intentionally unchanged to preserve
  the working Hostinger deployment. Refresh website content (and rebuild committed `dist/`) after
  merging hardening and publishing releases.

## Recommendation

**NO-GO for public production release.** Security hardening and installer automation are now
implemented and verified locally, with a real macOS arm64 DMG/ZIP verified for install/launch as an
ad-hoc development artifact. Production release requires external signing credentials, CI execution
of the cross-platform workflow, a deployed/configured BackAI + gateway with TLS/backups/monitoring,
and an independent security assessment. Proceed with controlled release rehearsal and credential
provisioning.
