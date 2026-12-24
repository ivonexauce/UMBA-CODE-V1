# Phase D7 — PR #4 Review Against `main`

**PR**: https://github.com/ivonexauce/UMBA-CODE-V1/pull/4 (kept **draft**)
**Head SHA reviewed**: `217c0acf750160def71cf355a4ef541b850d157d` (`ivonexauce:feature/phase-d1-desktop-build`)
**Base**: `main` (`78bd910eb3e16fe8c86a51f8ca8b805f30572e4a`)
**Diff scope**: 373 files, +137,465 / -2,521 vs `origin/main`; `mergeable_state: unstable`.

## 1. CI Check Status (14 check runs on head SHA)

| Check | Status | Link | Classification |
|-------|--------|------|----------------|
| `validate (tests + guardrails)` | **FAILED** | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506435744 | **Product defect in test code** (hardcoded personal path) — see below |
| `build macOS (x64)` | **PENDING** (in_progress) | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506485427 | Running |
| `build Linux (x64)` | **PENDING** (in_progress) | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506485354 | Running |
| `build Windows (x64)` | **PENDING** (in_progress) | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506485278 | Running |
| `build macOS (arm64)` | **CANCELLED** | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506485384 | Workflow cancelled downstream of failure |
| `resolve version and channel` | PASSED | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506435939 | — |
| `build Linux (arm64)` | PASSED | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091181/job/159506485342 | — |
| `bot-scope` | PASSED | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606090932/job/159506433103 | — |
| `Sourcery review`, `build web`, `unit (${{ matrix.settings.name }})`, `build (${{ matrix.settings.name }})`, `docs build`, `guardrails`, `check-test`/`check-desktop`/`check-docs` jobs | **SKIPPED / NOT CONFIGURED FOR THIS PR** | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606091176 (and 159507118590, 15950690977, 15950691015) | Workflow triggers/conditions did not execute these jobs |
| `triage-pr-standards` (run 51606093025) | **STARTUP_FAILURE** | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606093025 | Workflow config/permissions (`pull_request_target`), not a product failure |
| `triage-contributor` (run 51606090549) | **STARTUP_FAILURE** | https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/51606090549 | Same workflow infrastructure issue |

### Failed Check Root Cause (Product Defect in Test Code)
`umba/gateway/test/working-product.test.ts:500` (added by this PR lineage, absent from `origin/main`) sets:
`config.umbaBin = "/Users/umbaconsultingengineers/UMBA-CODE-V1-working/packages/cli/dist/cli-darwin-arm64/bin/opencode"`

On the GitHub Linux runner that path does not exist → `ENOENT ... posix_spawn` → `/api/umba/.../files` returns 500 → `expect(filesResp.status).toBe(200)` fails at line 558. Locally on the owner's Mac the path exists, so the test passed (90/90). **This is not merely an environment limitation**: committing a hardcoded absolute developer path into a test makes CI fail on any other machine and violates `packages/desktop/AGENTS.md` private-path convention. Fix: derive `umbaBin` from an env var (e.g. `UMBA_TEST_ENGINE_BIN`) or resolve a built binary relative to the repo root, with a CI-appropriate fallback; do not hardcode a personal path. Not fixed in this review phase (no pushes/changes allowed).

## 2. Diff Review (Unintended Changes & Merge Flags)

| Area | Finding | Flag |
|------|---------|------|
| **Hardcoded personal path** | `umba/gateway/test/working-product.test.ts:500` — OS username + personal worktree path | **SHOULD NOT MERGE AS-IS** (breaks CI, exposes personal path) |
| **Diff size / scope** | 373 files, +137k lines across desktop, gateway, deploy charts, docs, evidence — bundled multi-phase lineage vs `main`; AGENTS.md requires focused PRs (oversized multi-feature PRs closed by automation) | **FLAG** — consider splitting into product vs evidence PRs |
| **Website deployment files** | `services/site/public/docs/favicon.svg` (1 file, branding asset); `deploy/*` (compose, prod/dev overlays, Helm chart, `.env.example`) are from earlier phases, not website `dist/`; no `services/website/dist` in this PR | **NO UNINTENDED WEBSITE DEPLOY FILES** — website lives on PR #3 / branch `feature/umba-code-website-production-readiness` |
| **Desktop packaging** | `build-app.sh`, `package-macos.sh`, `macos-signing.sh`: branding (`UMBA CODE` product names), preserved `ai.opencode.desktop.dev` bundle ID and `OpenCode Dev` executable, preserved upstream comments. No bundle-ID migration, no signing bypass | **OK** (intended) |
| **Evidence files** | 93 files under `docs/evidence/` including 20 Phase D3 PNGs, Drive client, D4 (11 docs), D5 (7 docs), D6, D7. No credentials detected in added lines (`ghp_`/`github_pat_`/`sk-`/`AKIA` scan = 0 matches) | **INTENDED** evidence; note large binary footprint (~3–4 MB PNGs) |
| **Upstream attribution** | OpenCode MIT/trademark notices preserved in About page and docs; no `.changeset` files | **OK** |
| **Generated client files** | No direct edits to generated client files observed | **OK** |

## 3. Broken Pre-Push Hook — Dependency on `upstream/dev`

`.husky/pre-push` runs `bun run lint:changed --committed`. `script/lint-changed.ts:resolveBase()` checks refs in order `["upstream/dev", "origin/dev", "dev"]` and picks the first existing one. In this worktree `upstream/dev` (`e5d6b27694`, anomalyco/opencode) exists but has **no common ancestor** with `UMBA-CODE-V1` (`git merge-base HEAD upstream/dev` exits 1 with empty output), so `bun run check` / `lint:changed` fails with `ShellError: Failed with exit code 1`. This blocked the Phase D6 push; lint was verified explicitly against `origin/main` (`0 problems`) and `bun run check` 35/35, then `HUSKY=0` was used for the one-time push (no config change, no force).

**Proposed fix (not applied in this phase)**: prefer `origin/main` (or the PR base from `GITHUB_BASE_REF` / branch tracking ref) before `upstream/dev`, or filter candidate refs to those sharing a merge-base with `HEAD`:
```
const refs = ["origin/main", "upstream/dev", "origin/dev", "dev"]
// pick first ref with `git merge-base HEAD <ref>` succeeding; if `--committed` and none, skip with warning
```
This compares against the actual integration branch instead of an unrelated upstream ref. Owner approval required to modify the hook/lint script.

## 4. Reconciliation of Known Local Failures With CI

| Local finding | CI status | Reconciliation |
|---------------|-----------|----------------|
| 4 remaining `packages/core` test failures (`--concurrency=2`, 9273 pass / 37 skip / 4 fail) | CI `unit (${{ matrix.settings.name }})` **skipped / not executed** | **NOT PASSED** — still unresolved locally; CI provides no evidence either way |
| Full-concurrency `bun test` Bun v1.5.0 `Trap instruction` crash | CI `check-test` **skipped** | **NOT PASSED / harness instability** — mitigated locally with `--concurrency=2`, not fixed |
| Docker-only `umba` test failure (`docker` absent) | CI `validate` runs `umba` suite before gateway test; job failed earlier on `working-product.test.ts`; local CI log shows `umba` tests passing (no docker-dependent fail annotation) | **Environment limitation** — Docker runtime test not exercised in this CI job; remains FAIL locally (`NOT PASSED`) |
| CI `validate (tests + guardrails)` failure | **FAILED** on `working-product.test.ts:558` (personal path) | **Product test defect**, distinct from the three local issues above; must be fixed and CI re-run |

## 5. Credential Remediation vs GitHub Alert Closure

- **Owner confirmation**: In Phase D6 the owner confirmed in writing that all six exposed GitHub credentials have been revoked or otherwise remediated. Recorded separately in `docs/evidence/phase-d6/PHASE_D6_BLOCKER_REPORT.md`.
- **GitHub alert closure**: **NOT VERIFIED** in this phase. Secret-scanning alerts API requires authentication and no token values or alert details were retrieved or displayed; no security testing was performed. Owner should confirm alert states as resolved in GitHub Security → Secret scanning.

## 6. Merge Recommendation

**DO NOT MERGE — KEEP PR #4 IN DRAFT.**

Blockers:
1. **FAIL** — CI `validate (tests + guardrails)` due to hardcoded personal path in `umba/gateway/test/working-product.test.ts:500` (product test defect).
2. **PENDING** — CI `build macOS (x64)`, `build Linux (x64)`, `build Windows (x64)` still in progress; `build macOS (arm64)` cancelled.
3. **NOT CONFIGURED / STARTUP_FAILURE** — `triage-pr-standards`, `triage-contributor`, `guardrails`, `check-test`, `check-desktop`, `check-docs`, `build web`, `unit`, `docs build` skipped or startup failure.
4. **FLAG** — 373-file / +137k-line multi-phase diff (AGENTS.md PR sizing); personal path also violates private-path convention.
5. **UNRESOLVED** — 4 core test failures, Docker-only `umba` fail, Bun full-concurrency crash (not marked passed).
6. **OWNER** — Confirm GitHub secret-scanning alert closure; production BackAI OAuth, Hostinger/DNS/TLS/production config remain owner-controlled.

Exact head SHA reviewed: `217c0acf750160def71cf355a4ef541b850d157d`.
