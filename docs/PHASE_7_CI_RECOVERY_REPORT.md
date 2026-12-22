# Phase 7 — CI Recovery Report

Date: 2026-12-22
Branch: `feature/umba-code-website-production-readiness`

## 1. Changes implemented

### 1.1 Runner labels replaced with GitHub-hosted runners

All `blacksmith-*` runner labels in `.github/workflows/` were replaced with GitHub-hosted equivalents so jobs can schedule on a standard public repository without external runner setup:

| Previous label | Replacement |
|---|---|
| `blacksmith-4vcpu-ubuntu-2404` | `ubuntu-24.04` |
| `blacksmith-8vcpu-ubuntu-2404` | `ubuntu-24.04` |
| `blacksmith-16vcpu-ubuntu-2404` | `ubuntu-24.04` |
| `blacksmith-4vcpu-ubuntu-2404-arm` | `ubuntu-24.04-arm` |
| `blacksmith-8vcpu-ubuntu-2404-arm` | `ubuntu-24.04-arm` |
| `blacksmith-16vcpu-ubuntu-2404-arm` | `ubuntu-24.04-arm` |
| `blacksmith-4vcpu-windows-2025` | `windows-2025` |
| `blacksmith-8vcpu-windows-2025` | `windows-2025` |
| `blacksmith-16vcpu-windows-2025` | `windows-2025` |
| `blacksmith-6vcpu-macos-26` | `macos-26` |
| `blacksmith-6vcpu-macos-15` | `macos-15` |
| `blacksmith-6vcpu-macos-latest` | `macos-latest` |

Files changed (18): `_build-desktop.yml`, `_build-engines.yml`, `bot-nix-hashes.yml`, `check-ai-rs.yml`, `check-cli-rs.yml`, `check-desktop.yml`, `check-docs.yml`, `check-nix.yml`, `check-process-daemon.yml`, `check-test.yml`, `check.yml`, `deploy-files.yml`, `deploy-site.yml`, `deploy-update.yml`, `deploy.yml`, `release-ai-rs.yml`, `release-process-daemon.yml`, `release.yml`.

No test commands, assertions, concurrency limits or step logic were weakened. Runner sizing comments that mention four vCPUs remain descriptive only; GitHub-hosted standard runners are used.

### 1.2 Trigger branches

- `.github/workflows/check.yml`: `push` and `pull_request` branch filters changed from `[dev]` to `[main, dev]`.
- `.github/workflows/check-nix.yml`: same change.

PRs targeting `main` now run `typecheck`, `check-test`, `check-desktop` when desktop paths change, `check-docs` when docs paths change, `check-ai-rs`/`check-cli-rs`/`check-process-daemon` when their paths change, and `check-nix` (its changed-file guard restricts full desktop builds).

### 1.3 PR standards triage hardening

`.github/workflows/triage-pr-standards.yml`:

- Exempts the repository owner explicitly (`pr.user.login === context.repo.owner`).
- Reads `.github/TEAM_MEMBERS` from `pr.base.sha` instead of the missing `dev` ref, with a safe fallback when unavailable.
- Updates documentation links from `../blob/dev/` to `../blob/main/`.

Note: because this is a `pull_request_target` workflow, GitHub executes the version on the base branch for the first PR run. The fix takes effect for subsequent runs after the workflow is merged to `main`.

### 1.4 Lockfile completeness

- `bun.lock` now contains the `services/website` workspace and its dependencies (`@umba/website`, React 19.3.1, Vite 7.3.8, happy-dom, playwright-core, TypeScript 6.0.3).
- `bun install --frozen-lockfile --lockfile-only` exits 0.
- The website package was upgraded from Vite 7.3.7 to 7.3.8 to clear the critical Vite dev-server advisory affecting the website build.

## 2. Local verification

| Check | Command | Result |
|---|---|---|
| Lockfile consistency | `bun install --frozen-lockfile --lockfile-only` | exit 0 |
| Gateway tests | `cd umba/gateway && bun test` | 77 pass, 0 fail, 670 expect() calls, 9 files |
| Gateway TypeScript | `npx tsc --noEmit -p umba/gateway/tsconfig.json` | exit 0 |
| Gateway lint | `npx oxlint umba/gateway/src umba/gateway/test` | exit 0 |
| Website tests | `cd services/website && bun test` | 66 pass, 0 fail, 2193 expect() calls, 6 files |
| Website typecheck | `cd services/website && bun run typecheck` | clean, 42 files |
| Website tsc | `cd services/website && bun run typecheck:tsc` | exit 0 |
| Website build | `cd services/website && bun run build` | exit 0, 41 routes + 404 |
| Provider error tests | `cd packages/ai && bun test test/provider-error.test.ts` | 58 pass, 0 fail |
| Root lint | `bun run lint` | exit 0 (existing warnings only) |
| Root tsc | `bun run typecheck:tsc` | exit 0, 34/34 tasks |
| Desktop compile | `cd packages/desktop && cargo test --no-run` | exit 0 |

Full command evidence is in `docs/PHASE_7_TEST_AND_BUILD_EVIDENCE.md`.

## 3. PR CI observation

The branch was pushed and a pull request opened against `main`. CI results are recorded in `docs/PHASE_7_FINAL_RELEASE_READINESS_REPORT.md` under "Pull request and CI". Any failing job is classified there as code-related or workflow-runner/pre-existing; required checks are not bypassed.

## 4. Rollback

Workflow changes are isolated to `.github/workflows/`. Reverting the commit restores the previous labels/triggers without touching application code. Git history was not rewritten and no force-push was used.
