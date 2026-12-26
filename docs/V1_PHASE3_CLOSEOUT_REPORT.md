# UMBA CODE — Phase 3 Fresh Closeout Verification

**Branch:** `phase3-release-engineering` (HEAD `5ea171987e`)
**Date:** 2026-12-20
**Scope:** Fresh verification of the completed Phase 3 macOS release-thin build, UMBA CODE branding, UMBA Account branding, and supporting test evidence before Phase 4 work begins.

---

## Verdict

**CONDITIONAL GO** — Phase 3 desktop branding and the arm64 macOS development bundle are freshly verified, with no blocking regression in branding, build, launch, updater fail-closed behavior, or the existing test suites. Proceed to Phase 4 development on a dedicated branch.

**NO-GO for a production/public release** as-is: the production conditions listed at the end remain open and external to this verification.

---

## 1. Fresh build verification

The previously completed `release-thin` build was re-inspected directly (build log `/private/var/folders/t7/1bsxsh6928g1xl6rgqyg_81m0000gn/T/umba-build.log` and bundle `/private/var/folders/t7/1bsxsh6928g1xl6rgqyg_81m0000gn/T/umba-macos-build/UMBA CODE.app`).

| Check | Fresh result |
|-------|--------------|
| Build exit | Cargo finished `release-thin` profile in 9m 58s; bundle signed and staged (exit 0 recorded when built) |
| Executable architecture | `OpenCode Dev`: **Mach-O 64-bit executable arm64**; `opencode-desktop`: **Mach-O 64-bit executable arm64** |
| Code signature | `codesign --verify --deep --strict`: **valid on disk**, **satisfies its Designated Requirement**; ad-hoc signature, `Identifier=ai.opencode.desktop.dev`, sealed resources 188 files |
| `CFBundleName` | `UMBA CODE` |
| `CFBundleDisplayName` | `UMBA CODE` |
| `CFBundleIdentifier` | `ai.opencode.desktop.dev` (preserved technical identifier) |
| `CFBundleExecutable` | `OpenCode Dev` |
| `CFBundleShortVersionString` | `0.0.0-phase3` |
| Bundle icon/name | Fresh About/AUM evidence below; app bundle path uses `UMBA CODE.app` |

Non-fatal build warnings remain as previously documented: `rust-objcopy` debug-strip could not load `libLLVM.dylib` in the toolchain (debug information retained), a pre-existing `private_interfaces` warning in `timeline-extras`, and a linker-messages warning. None are functional failures.

## 2. Launch and runtime log verification

- The built bundle executable was launched fresh (`UMBA CODE.app/Contents/MacOS/OpenCode Dev`), produced PID 58144, and was confirmed running before termination.
- Captured runtime log (`docs/evidence/v1-phase3/desktop-app/desktop-launch.log`):
  - `updater: off (no signed UMBA update feed configured ...)` — **updater fail-closed confirmed at runtime**, matching the source-level contract.
  - `opencode-rune: starting local OpenCode background service` — the bundled local engine started; sidecar plugin sync refused while no sidecar endpoint was listening (expected in this launch-only check).
- No app process was left running after verification; the launcher-started background CLI service was stopped.

## 3. Fresh visual branding verification

All captures were regenerated on 2026-12-20 from the rebuilt debug binary against the current source tree, then inspected both as images and element trees.

| Surface | Evidence | Fresh observation |
|---------|----------|-------------------|
| Settings › About | `settings-about.png`, `settings-about-tree.json` | Settled 5×5 UMBA CODE wordmark renders as **UMBA CODE** after its scramble animation settles (`--at 3`); 128 letter rects across 8 letter groups. Upstream WRITERS/ILLUSTRATORS restored; `github.com/anomalyco/opencode`; trademark notice preserved; `© UMBA Consulting Engineers`; UMBA brush key present. Only preserved legal/upstream references to OpenCode/Anomaly remain. |
| Settings › UMBA Account | `settings-umba-account.png`, `settings-umba-account-tree.json` | `UMBA Account` page renders `Not signed in`, `Sign in` with UMBA Account copy, session row, gateway field, and security note. Zero `BackAI` occurrences. |
| Connect integrations | `connect-welcome.png`, `connect-welcome-tree.json` | `Connect services so UMBA CODE can use them.`; `UMBA CODE` only; zero `BackAI`, `Anomaly`, or `OpenCode` occurrences. |
| Gateway › Sign in to UMBA CODE | `gateway-authorize-umba-account.png`, `gateway-authorize-umba-account.html`, `gateway-authorize-umba-account.txt` | Fresh render from source gateway on `127.0.0.1:8899` with unreachable dummy BackAI URLs (`127.0.0.1:9`) and no credentials: HTTP 200, strict CSP (`script-src 'self'`, `frame-ancestors 'none'`), copy `Sign in to UMBA CODE`, `UMBA Account`, `Secured by UMBA Account`, zero `BackAI` occurrences. |

Note on the About wordmark animation: the first frame intentionally starts the scramble animation from random letters. An earlier zero-time snapshot showed the scramble mid-flight; the closeout capture waits 3 virtual seconds so the settled spelling is `UMBA CODE`, and the element tree confirms the target letter rect geometry.

## 4. Fresh test execution

| Suite | Command | Fresh result |
|-------|---------|--------------|
| UMBA tests (gateway + desktop plugins/branding) | `cd umba && bun test` | **143 pass, 0 fail**, 1839 expect calls, 12 files, 2.46s |
| Desktop guardrails | `bash packages/desktop/scripts/guardrails.sh` | **14/14 passed** in 19.9s (stories 144, commands 84, plugin props 1307 ui calls, plugin contract spec 69 files, architecture/security checks) |

Additional Phase 3 evidence retained: `docs/V1_PHASE3_BRANDING_FINAL_REPORT.md`, `docs/V1_PHASE3_COMPLETION_REPORT.md`, signed updater trust tests (`umba/tests/updater-trust`), and the signed manifest/public-key fixtures. The intermediate `docs/V1_PHASE3_FINAL_VERIFICATION.md` (written while the build was still running) is marked superseded by this closeout.

## 5. Branding and account consistency

- Product application name: **UMBA CODE** (window/app bundle, theme display name, wordmark, About, Connect).
- Account branding: **UMBA Account** across settings, gateway authorize/callback pages, console, docs, and plugin metadata.
- Internal identifiers preserved: `ai.opencode.desktop*`, `OpenCode Dev` executable, `opencode` URL scheme, `oc-2` theme ID, `backai.ts`, `BACKAI_*`, provider ID `backai`, gateway `/api/desktop-auth/*`, OS keychain keys, and existing deployment names.
- Upstream attribution preserved: WRITERS/ILLUSTRATORS, `github.com/anomalyco/opencode`, MIT licence, and trademark notice.

## 6. Evidence index

- `docs/evidence/v1-phase3/desktop-app/phase3-closeout-verification.txt` — fresh bundle/architecture/signature/launch/log/screenshot/gateway checks.
- `docs/evidence/v1-phase3/desktop-app/desktop-launch.log` — fresh launch runtime log.
- `docs/evidence/v1-phase3/desktop-app/settings-about.png` / `settings-about-tree.json` — settled About capture.
- `docs/evidence/v1-phase3/desktop-app/settings-umba-account.png` / `settings-umba-account-tree.json`.
- `docs/evidence/v1-phase3/desktop-app/connect-welcome.png` / `connect-welcome-tree.json`.
- `docs/evidence/v1-phase3/desktop-app/gateway-authorize-umba-account.png` / `.html` / `.txt`.

Private Ed25519 signing keys under `docs/evidence/v1-phase3/updater-signing/` remain **untracked** and were never staged or committed.

## 7. Remaining conditions (production release — NO-GO as-is)

These are unchanged, pre-existing external blockers, not regressions from Phase 3:

1. No UMBA-owned signed update feed / production Ed25519 trust keys.
2. No Apple Developer ID signing / notarization (current bundle is ad-hoc signed).
3. No Windows or Linux installers built on this host.
4. BackAI production hardening, full Compose production deployment, and real Stripe/email verification not exercised.
5. Live interactive sign-in with valid credentials and live AI/provider sessions were not exercised in this verification (local render only; dummy unreachable BackAI endpoints intentionally used).

Phase 4 may proceed on branch `phase4-chrome-extension` from this reviewed Phase 3 base without merging PR #2, touching `main`, or rewriting history.
