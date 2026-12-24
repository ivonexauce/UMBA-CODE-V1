# Phase D8 — CI Repair and Merge Readiness

## Baseline
- Branch: `feature/phase-d1-desktop-build`, HEAD before fixes: `8f0e110d97` (D7 evidence), preserving `217c0acf75` (PR #4 head) and all worktrees, untracked evidence, Phase D3 artifacts, host service pid 1075 on port 49374.
- PR #4: https://github.com/ivonexauce/UMBA-CODE-V1/pull/4 — kept **draft**, head `217c0acf750160def71cf355a4ef541b850d157d`, base `main`.

## 1. Gateway Test Fix (PASS locally)
**Problem**: `umba/gateway/test/working-product.test.ts:500` hardcoded `/Users/umbaconsultingengineers/UMBA-CODE-V1-working/packages/cli/dist/cli-darwin-arm64/bin/opencode`, causing CI Linux `ENOENT ... posix_spawn` → 500 → assertion failure at line 558.

**Fix**:
- Added portable executable fixture `umba/gateway/test/fixtures/engine-stub.ts` (mode 755, `#!/usr/bin/env bun`) implementing `/api/info`, `/api/model`, `/api/fs/list`, `POST /api/session` — the exact minimal surface used by `ensureEngine` and the tested gateway routes. Behavior is **not skipped**.
- Test now uses `process.env.UMBA_TEST_UMBA_BIN?.trim() || join(import.meta.dir, "fixtures", "engine-stub.ts")`: portable fixture by default, explicit real engine binary optionally via `UMBA_TEST_UMBA_BIN`.

**Verification (macOS only; Linux host/Docker unavailable locally)**:
| Command | Result |
|---------|--------|
| `cd umba/gateway && bun test test/working-product.test.ts` | **18 pass, 0 fail** (83 expects, 1431 ms) |
| `UMBA_TEST_UMBA_BIN=<real macOS CLI> bun test test/working-product.test.ts` | **18 pass, 0 fail** (83 expects, 2380 ms) |
| `cd umba/gateway && bun test` | **90 pass, 0 fail** (702 expects, 599 ms) |
| Linux verification | **NOT TESTED locally** (no Linux host/Docker); fixture uses `#!/usr/bin/env bun` and `import.meta.dir`, portable to GitHub Linux runner where Bun is installed |

## 2. Pre-Push Base Selection Fix (PASS)
**Problem**: `script/lint-changed.ts:resolveBase()` checked `["upstream/dev", "origin/dev", "dev"]`, selecting unrelated `upstream/dev` (`e5d6b27694`, anomalyco/opencode) with no merge-base against HEAD → `git merge-base HEAD upstream/dev` exit 1 → hook failure.

**Fix**:
- Extracted `script/lint-changed-base.ts` with `CANDIDATE_REFS = ["origin/main", "origin/dev", "dev", "upstream/dev"]`, `refExists()`, `mergeBase()`, `resolveBaseResult()`, `resolveBase()`.
- Explicit refs must resolve and share a merge-base; automatic selection picks the first candidate with a valid merge-base, skipping unrelated refs; `--committed` skips with a warning when no related ref exists.
- `script/lint-changed.ts` imports the new resolver; `.husky/pre-push` unchanged and **not bypassed**.
- Focused regression tests `script/lint-changed-base.test.ts` cover: `origin/main` preference, unrelated `upstream/dev` rejection + automatic fallback, unresolvable explicit ref, candidate order.

**Verification**:
| Command | Result |
|---------|--------|
| `cd script && bun test lint-changed-base.test.ts` | **4 pass, 0 fail** (12 expects) |
| `bun run lint:changed --committed` | **PASS** — 0 changed TS files since `78bd910eb3` |
| `sh .husky/pre-push` (full hook, no `HUSKY=0`) | **PASS** — `bun run check` 35/35 |

## 3. CI Reconciliation (Latest PR #4 Status)
Check runs on head `217c0acf75` (14 total):
| Status | Checks |
|--------|--------|
| PASSED | `resolve version and channel`, `build Linux (arm64)`, `build Linux (x64)`, `bot-scope` |
| PENDING (in_progress) | `build macOS (x64)` (job 159506485427), `build Windows (x64)` (job 159506485278) |
| CANCELLED | `build macOS (arm64)` (job 159506485384) |
| FAILED | `validate (tests + guardrails)` (job 159506435744) — **fixed locally** by this phase's gateway test repair; requires push to verify on CI |
| SKIPPED | `Sourcery review`, `build web`, `unit (${{ matrix.settings.name }})`, `build (${{ matrix.settings.name }})`, `docs build`, `guardrails` |
| WORKFLOW STARTUP_FAILURE (separate) | `triage-pr-standards` (run 51606093025), `triage-contributor` (run 51606090549) — `pull_request_target` workflow infrastructure; **not changed** |

### Four Core Test Failures (Investigated Individually)
Suite: `cd packages/core && bun test --concurrency=2` → **9272 pass, 37 skip, 5 fail** (176.59 s). One extra flaky failure (`config plugin reloads`) passed on individual rerun.

| Test | Details | Individual rerun | Status |
|------|---------|------------------|--------|
| `reads, writes and runs commands on a paired machine without requesting approval under default rules` (`test/machine-path.test.ts`) | Timeout after 5000 ms | **FAIL** (81 pass, 1 fail, 5.85 s) | **FAIL — paired-machine timeout**, unchanged by PR #4 (file diff 0) |
| `Agent > creates agents with runtime defaults and supports direct removal` (`test/agent.test.ts`) | Permission.evaluate `external_directory`: Expected `"allow"`, Received `"ask"` | **FAIL** (7 pass, 2 fail, 233 ms) | **FAIL — product permission default**, unchanged by PR #4 (file diff 0) |
| `Agent > allows external directories without opting built-in agents into bash` (`test/agent.test.ts`) | Same `external_directory` `"ask"` vs `"allow"` | **FAIL** | **FAIL — same root cause**, unchanged by PR #4 |
| `plan plugin mutations > allows external directories without asking` (`test/plugin/plan.test.ts`) | Same `external_directory` `"ask"` vs `"allow"` | **FAIL** (5 pass, 1 fail, 288 ms) | **FAIL — same root cause**, unchanged by PR #4 |

Additional flaky check: `config plugin reloads > loads references when opencode.json is first created and keeps watching it` (`test/config/reload.test.ts`) timed out in the full suite but **passed individually (9 pass, 0 fail, 1.82 s)** — timing-sensitive under load.

**Still open (not marked passed)**: the 4 reproducible core failures, Docker-dependent `umba` test (`docker` absent), and full-concurrency Bun v1.5.0 `Trap instruction` crash on 8 GB host. None are caused by Phase D1–D8 changes (all failing files untouched vs `origin/main`).

## 4. PR #4 Boundary Map and Sequence Recommendation

| Group | Files | Notes |
|-------|-------|-------|
| Desktop | 143 | `packages/desktop/**` — branding, welcome/onboarding, service discovery, guardrails |
| Gateway / UMBA | 39 | `umba/**` — gateway, desktop-auth, tests (includes D8 portable fixture fix) |
| Deployment / CI | 20 | `deploy/**`, `.github/**`, `scripts/**`, `script/sign-release-manifest.py`, `script/lint-changed*` |
| Evidence | 94 | `docs/evidence/**` — Phase D1–D8 reports and screenshots |
| Documentation | 54 | `docs/*.md` — security, deployment, architecture reports |
| Other product assets | 24 | `packages/identity/**`, `packages/ui/**` favicons, `services/site/public/docs/favicon.svg`, `packages/schema/src/agent.ts`, `packages/core/test/{permission,tool-shell}.test.ts`, `.gitignore`, `NOTICE`, `README.md` |

**Recommendation: keep PR #4 together** — the 373-file diff is one integrated UMBA CODE product lineage (branding, desktop, gateway, deployment, evidence) derived from prior phases already committed on this branch; splitting now would require history rewriting (forbidden) and would break CI dependency order. Document the size exception explicitly in the PR description for review automation.

**Proposed PR sequence (owner decision)**:
1. **PR #1** (`desktop-first` → `main`) and **PR #2** (`phase3-release-engineering` → `desktop-first`) — existing, untouched.
2. **PR #3** (`feature/umba-code-website-production-readiness` → `main`) — website deployment; exact build handover: `cd services/website && bun test (66/66) && bun run typecheck && bun run typecheck:tsc && bun run build` → commit `services/website/dist/` → Hostinger Web App (`Other` preset), entry `services/website/server.mjs`, Node >= 20.19, `code.umbaconsulting.com`, env var names in `docs/HOSTINGER_ENVIRONMENT_VARIABLES_TEMPLATE.md`, rollback via prior `dist/` commit (`docs/HOSTINGER_ROLLBACK_GUIDE.md`). **Website deployment remains on PR #3; no Hostinger action performed.**
3. **PR #4** (`feature/phase-d1-desktop-build` → `main`, draft) — desktop + gateway + evidence after D8 CI repair and rerun.

## 5. Credential Remediation (Separate from Alert Closure)
- Owner confirmed in writing (Phase D6) that all six exposed GitHub credentials were revoked or remediated.
- GitHub secret-scanning **alert closure NOT verified** in Phase D8 (no security testing; no token values retrieved/displayed). Owner to confirm alert states in GitHub Security.

## 6. Remaining Blockers and Stop Point
1. PR #4 head `217c0acf75` still carries the failing `working-product.test.ts` until owner approves pushing the D8 fixes.
2. CI pending/cancelled jobs (`build macOS x64`, `build Windows x64`, `build macOS arm64` cancelled), skipped/startup_failure workflows.
3. 4 reproducible core test failures + Docker-only failure + Bun full-concurrency crash remain open.
4. GitHub secret-scanning alert closure confirmation; production BackAI OAuth unvalidated; Hostinger/DNS/TLS/production config owner-owned.
5. macOS ARM64 build remains **ad-hoc signed, not notarized**; Windows/Linux builds unavailable.

**No push, merge, release, upload, hook change, visibility change, or deployment performed. Approval requested to push D8 fixes and update PR #4.**
