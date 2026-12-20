# UMBA CODE V1 — Production Readiness Report (Phase 2)

**Date:** 2026-12-21
**Worktree:** `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` (branch `production-hardening`)
**HEAD commit:** `1a8d2f02c0` (`feat(release): add protected macOS signing and notarization job`)
**CI run:** `50660799529` (`deploy-release.yml` on `production-hardening`, dispatched 2026-12-20 with `version=0.0.0-dev channel=dev publish=false publish_unsigned=false sign=false`)
**CI URL:** https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/50660799529

## Branch topology (preserved)

| Line | Location | Branch / commit | Notes |
| --- | --- | --- | --- |
| Production hardening | UMBA-CODE-V1-production | `production-hardening` @ `1a8d2f02c0` | Latest Phase 2 production work |
| Website (live) | UMBA-CODE-V1-website | `website-release-phase2` from `feature/umba-code-website` @ `b9e9eb7816` | Local only; not pushed (auto-deploys Hostinger) |
| Main checkout | UMBA-CODE-V1 | `phase4-chrome-extension` @ `f9ce7de3cc` | Uncommitted Phase 4 browser-extension work preserved |
| Default branch | origin | `main` @ `78bd910eb3` | Untouched |

Uncommitted production changes: `docs/API_GATEWAY.md`, `docs/AUTHENTICATION.md`, `docs/BACKAI_INTEGRATION.md`, `docs/DOCKER_DEPLOYMENT.md`, `docs/DOWNLOADS.md`, `docs/INSTALLATION.md`, `docs/KUBERNETES_DEPLOYMENT.md`. New: `docs/SECURITY_REASSESSMENT.md`, `docs/PENTEST_SCOPE.md`, `docs/evidence/production-hardening/phase2-local-checks.log`. Untracked `.umba` symlink (pinned BackAI `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`) — never staged.

## CI run evidence — deploy-release.yml run 50660799529

| Job | Status | Notes |
| --- | --- | --- |
| validate (tests + guardrails) | success | `bun install --frozen-lockfile`, `cd umba && bun test`, desktop guardrails |
| resolve version and channel | success | `0.0.0-dev`, dev channel, publish=false |
| build macOS (x64) | success | macos-15-intel, DMG + ZIP + `.sha256` |
| build Linux (x64) | success | ubuntu-24.04, AppImage/deb/rpm/tar.zst |
| build macOS (arm64) | success | macos-15, DMG + ZIP + `.sha256` |
| build Windows (x64) | success | windows-2022, setup.exe + zip + tar.zst |
| build Linux (arm64) | success | ubuntu-24.04-arm, AppImage/deb/rpm/tar.zst |
| sign and notarize macOS | skipped | `sign=false` for this dev dispatch |

All five platform build jobs completed successfully. The `sign-macos`/`sign and notarize` job correctly skipped because `sign=false` — production signing requires the protected `release` environment with Apple Developer ID/notary secrets (none provisioned).

## Acceptance criteria status

| # | Criterion | Status | Evidence / blocker |
| --- | --- | --- | --- |
| 1 | Real desktop installers exist / install / launch | **PARTIAL** | CI built macOS arm64/x64 DMG+ZIP, Linux x64/arm64 AppImage+deb+rpm+tar.zst, Windows x64 setup.exe+zip+tar.zst — all real artifacts from source, but run used `sign=false` so they are **unsigned dev builds**. Local macOS arm64 dev artifact previously verified: DMG 212,800,147 B SHA-256 `37fc9782…9eb44`, ZIP 211,826,038 B `e0b1f9b5…9d3c`, checksum OK, mount/copy/launch/codesign verify OK, version `opencode-rune 0.0.0-phase3 (dev)`. Not Developer ID signed, not notarized, not published. **BLOCKED** on signing credentials + protected `release` environment authorization. |
| 2 | Desktop-first app with BackAI auth returning to desktop | **PARTIAL** | Desktop app + `umba-account`/`umba-lifecycle` plugins preserved; PKCE S256/one-time-code/refresh-rotation/desktop handoff tests pass in `umba` (162 tests, incl. `desktop-auth.test.ts`, `desktop-account-plugin.test.ts`). Live production BackAI + gateway not deployed; `UMBA_GATEWAY_ORIGIN` unset; no real browser handoff to production account; OAuth/social/SSO/2FA/email/password-reset untested end-to-end. **BLOCKED** on production deployment authorization + credentials. |
| 3 | Secure SaaS infrastructure | **PARTIAL** | Implemented + tested: shell/external-directory default `ask`; workspace `engine_key`/`engine_password` AES-256-GCM at rest with startup migration; exact same-origin enforcement on cookie-authenticated mutations (`/api/auth/*`, `/api/umba/*`); gateway rate limits, audit log (mode 0600, 10 MiB rotation), metrics (`/metrics` loopback/token-gated), health (`/healthz`/`/readyz`), usage ledger + BackAI billing meters, SQLite backup/restore with tamper detection. Live deployment, TLS reverse proxy, backups drill, monitoring/alert shipping, real provider/Stripe keys not executed. Independent pentest **NOT IMPLEMENTED**. **BLOCKED** on production deployment + independent security assessment. |
| 4 | Cross-platform builds on CI | **PASS** | Run 50660799529: macOS arm64/x64, Linux x64/arm64, Windows x64 all succeeded. Artifact downloads pending (requires CI artifact access). |
| 5 | Code signing + notarization (macOS) | **BLOCKED** | `sign-macos` job exists but requires `APPLE_SIGNING_CERTIFICATE`, `APPLE_NOTARY_KEY`, `APPLE_NOTARY_KEY_ID`, `APPLE_NOTARY_ISSUER_ID` secrets and protected `release` environment — none provisioned. Keychain has 0 signing identities locally. |
| 6 | Authenticode signing (Windows) | **NOT IMPLEMENTED** | Windows artifacts built unsigned; no Authenticode signing wired into `deploy-release.yml`. |
| 7 | Update manifest signing | **BLOCKED** | No `UMBA_UPDATE_SIGNING_KEY`, no update feed URL/public keys; updater fails closed/disabled. |
| 8 | Release workflow draft release | **NOT EXECUTED** | `publish` job exists but gated on protected `release` environment + `UMBA_UPDATE_SIGNING_KEY` + signed macOS marker or explicit `publish_unsigned=true`; requires human authorization. |
| 9 | Website release integration | **PARTIAL** | Download Centre sources GitHub Releases live, detects OS/arch via `normalizeArchitecture`/`browserArchitecture`/`browserArchitectureHighEntropy`/`sortAssetsForDevice`, sorts matching architecture first without hiding others, honest "Coming soon" when no releases. Unit tests 66 pass / typecheck clean / browser tests pass across 3 viewports. `dist/` rebuilt locally. **BLOCKED** from deploy: pushing `feature/umba-code-website` auto-deploys Hostinger; requires authorization. |

## Verification executed (Phase 2 local)

| Check | Command / target | Result |
| --- | --- | --- |
| UMBA + gateway + plugin + release tests | `cd umba && bun test` | **PASS** — 162 pass, 0 fail, 2012 expect calls, 14 files |
| Core permission/shell regression tests | `cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts` | **PASS** — 280 pass, 7 skip, 0 fail |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | **PASS** — 14/14 |
| Updater trust crate | `cd umba/tests/updater-trust && cargo test` | **PASS** — 5 tests |
| Desktop release pipeline tests | `cd umba && bun test tests/desktop-release-pipeline.test.ts` | **PASS** — 5 tests |
| Compose prod tests | `cd umba && bun test tests/desktop-deploy-phase3.test.ts` | **PASS** — 4 tests (requires pinned BackAI checkout) |
| Gateway lint | `cd umba/gateway && bunx oxlint src test` | **PASS** — clean |
| Website unit tests | `cd services/website && bun test` | **PASS** — 66 pass, 0 fail, 2193 expects, 6 files |
| Website typecheck | `cd services/website && bun run typecheck` | **PASS** — no type errors (42 files) |
| Website build + prerender | `cd services/website && bun run build` | **PASS** — 41 routes + 404.html prerendered |
| Website browser tests | `cd services/website && bun run test:browser` | **PASS** — all 3 viewports (mobile/tablet/desktop) |
| Release workflow syntax | PyYAML parse of `.github/workflows/deploy-release.yml` | **PASS** — 8 jobs parsed |
| Workflow script syntax | `bash -n` on `package-macos.sh`, `macos-signing.sh` | **PASS** |
| Git workflow check | `git diff --check` | **PASS** — clean |
| `.umba` symlink | `git status --short` | Untracked, never staged |

## Gateway hardening added in Phase 2 (committed in `e05cc54d66`)

- **Rate limits:** fixed-window per-client and per-tenant limiters in `umba/gateway/src/ratelimit.ts` — desktop-auth 240/min, `/api/auth/*` 120/min, `/api/umba/*` 600/min per client plus per-tenant API limit — with `Retry-After`/`x-ratelimit-*` headers. Process-local; single replica or edge limiter required.
- **Audit log:** append-only JSONL (`umba/gateway/src/audit.ts`), default `<UMBA_DATA_DIR>/audit.jsonl` mode `0600`, 10 MiB rotation to `.1`, records mutations/auth failures/desktop-auth reads/denials, redacts secret keys, strips query strings and control characters.
- **Health/metrics:** `/healthz` liveness, `/readyz` BackAI readiness, Prometheus `/metrics` loopback-only or with `UMBA_METRICS_TOKEN` (min 16 chars).
- **Usage/billing:** `gateway_usage_events` ledger (90-day retention) plus real BackAI `/api/v1/billing/meters` proxy on `GET /api/umba/usage`; reports `available:false` when BackAI cannot supply meters.
- **Backup/restore:** `umba/gateway/src/backup.ts` — consistent SQLite `VACUUM INTO` snapshot + workspaces/audit log + SHA-256 manifest, integrity/tamper verification, traversal rejection, empty/`--force` restore target, deliberately excludes `.encryption-key` (key backed up separately).
- **Deployment wiring:** Compose, `.env.example`, Kubernetes manifest, Helm values/configmap and probes updated for new settings and `/readyz`/`/healthz`.

## Release-blocking security items

1. **No independent penetration test** — scope/evidence package ready in `docs/PENTEST_SCOPE.md`; do not claim independent security testing until executed and findings remediated. Status: **NOT IMPLEMENTED**.
2. **No production signing credentials/trust root** — Apple Developer ID/notary, Windows Authenticode, `UMBA_UPDATE_SIGNING_KEY`/feed keys absent; local installers ad-hoc/unsigned. `sign-macos` fails closed without secrets.
3. **No deployed production gateway/TLS/reverse proxy** — HTTPS termination, WAF/edge rate limiting, monitoring/alert shipping, backup/restore drills not run on real infrastructure.
4. **Workspace isolation caveats** — engine-level symlink escape untested; non-Linux/non-root lacks per-workspace UID separation; no container resource limits in Compose.
5. **BackAI upstream maturity** — pinned commit Beta/pre-alpha; default Postgres superuser in pinned compose must be overridden/managed.
6. **Unverified auth modes** — social OAuth, OIDC/SAML SSO, 2FA/MFA, email verification, password reset, live Stripe entitlements, interactive OS keychain prompts not exercised end-to-end.

## Human dependencies / authorization required

| Item | Owner | Why blocked |
| --- | --- | --- |
| Create protected `release` environment with required reviewers | GitHub admin | Required before signing/publish jobs can run |
| Store Apple Developer ID/notary secrets | Apple account owner | `APPLE_SIGNING_CERTIFICATE`, `APPLE_NOTARY_KEY/ID/ISSUER_ID` |
| Store Windows Authenticode signing credentials | Windows account owner | Azure Artifact Signing or similar |
| Store `UMBA_UPDATE_SIGNING_KEY` Ed25519 key | Release engineer | Required for signed update manifests + publish gate |
| Re-dispatch CI with `sign=true`/`publish=true` | Release engineer | After secrets + environment exist |
| Approve protected `release` environment for signing/publish | Required reviewers | Manual approval gate |
| Deploy BackAI + gateway on production infrastructure | Infra/ops | HTTPS origin, TLS, DB, Redis, real credentials |
| Independent penetration test | External security firm | Required before public release claims |
| Push website branch / rebuild Hostinger deploy | Website owner | Auto-deploys on push; requires authorization |

## Recommendation

**NO-GO for public production release.** All five CI platform builds succeeded. Security hardening is implemented and locally verified (162 umba tests, 280 core permission/shell tests, 66 website tests, 3-viewport browser tests, all clean). Production release requires: signed/protected `release` environment, Apple Developer ID + notary credentials, Windows Authenticode signing, `UMBA_UPDATE_SIGNING_KEY`, deployed BackAI/gateway with TLS/backups/monitoring, and an independent penetration test. Proceed with credential provisioning and controlled release rehearsal first.
