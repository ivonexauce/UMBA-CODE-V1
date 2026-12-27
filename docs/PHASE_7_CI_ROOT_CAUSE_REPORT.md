# Phase 7 — CI Root Cause Report

Date: 2026-12-22
Repository: `ivonexauce/UMBA-CODE-V1`

## 1. Executive summary

The historical CI failures on pull requests were caused by unavailable self-hosted runner labels (`blacksmith-*`), not by failing test steps. Every failed check job waited exactly 24 hours and executed zero steps. In addition, the main typecheck workflow and Nix workflow only triggered for branch `dev`, which does not exist in this repository, and the root lockfile did not include the merged website workspace. A downstream PR-triage workflow also requested `.github/TEAM_MEMBERS` from the non-existent `dev` ref.

## 2. Primary cause — unavailable self-hosted runners

Evidence from the GitHub Actions API and the earlier Phase 6 inspection:

| Observation | Detail |
|---|---|
| Affected jobs | PR checks on PR #1 and PR #2 (five check suites) |
| Runner labels requested | `blacksmith-4vcpu-ubuntu-2404`, `blacksmith-4vcpu-windows-2025`, and other `blacksmith-*` variants |
| Job duration | 24h 0m 0s, cancelled while awaiting a runner |
| Steps executed | 0 |
| GitHub annotation | The job exceeded the maximum execution time while awaiting a runner |
| Unaffected control | `deploy-release.yml` validate job on GitHub-hosted `ubuntu-24.04` succeeded in run `50728204710` |

The repository has no Blacksmith runner fleet provisioned. Labels such as `blacksmith-4vcpu-ubuntu-2404` are only schedulable when the Blacksmith GitHub App/runners are installed and online for the repository. This is a runner-availability configuration defect, not a product/test failure.

Distinct labels found before repair:

| Label | Occurrences |
|---|---|
| `blacksmith-4vcpu-ubuntu-2404` | 27 |
| `blacksmith-16vcpu-ubuntu-2404` | 5 |
| `blacksmith-6vcpu-macos-26` | 6 |
| `blacksmith-4vcpu-windows-2025` | 6 |
| `blacksmith-16vcpu-windows-2025` | 2 |
| `blacksmith-8vcpu-ubuntu-2404` | 2 |
| `blacksmith-4vcpu-windows-2025` variants / matrix entries | see workflow diff |
| `blacksmith-16vcpu-ubuntu-2404-arm` | 2 |
| `blacksmith-16vcpu-windows-2025` | 2 |
| `blacksmith-8vcpu-ubuntu-2404-arm` | 1 |
| `blacksmith-4vcpu-ubuntu-2404-arm` | 1 |
| `blacksmith-6vcpu-macos-15` | 2 |
| `blacksmith-6vcpu-macos-latest` | 1 |
| `blacksmith-8vcpu-windows-2025` | 2 |

## 3. Secondary cause — branch filters excluded `main`

- `.github/workflows/check.yml` triggered on `push` and `pull_request` only for `branches: [dev]`.
- `.github/workflows/check-nix.yml` had the same `[dev]` filter.
- The repository's remote branches do not include `dev`; the default and integration branch is `main`.
- Therefore the main lint/typecheck workflow would not run for PRs targeting `main` even when a compatible runner was available.

## 4. Secondary cause — website workspace absent from `bun.lock`

After merging `website-release-phase2` into the production-hardening lineage:

- Root `package.json` includes `services/*` in workspaces, so `services/website` is a workspace package.
- `bun.lock` contained no `services/website` entry and no resolved `@umba/website` package.
- Running `bun install --frozen-lockfile` or `bun install -F @umba/website --frozen-lockfile` therefore failed with "lockfile had changes, but lockfile is frozen".
- Any CI job that runs a frozen install would fail before tests started.

## 5. Secondary cause — PR triage workflow reads missing `dev` ref

`.github/workflows/triage-pr-standards.yml` called:

```yaml
github.rest.repos.getContent({ path: '.github/TEAM_MEMBERS', ref: 'dev' })
```

Because `dev` does not exist, this API call fails on every PR authored by a non-exempt user. That workflow also used links pointing to `../blob/dev/`. It is a `pull_request_target` workflow, so its definition comes from the base branch when a PR opens; fixing it on the feature branch repairs future runs after merge, but the first PR run may still use the old base version.

## 6. What was not the cause

- The gateway tests, typechecks and lint were already passing locally (76 tests before Phase 7; 77 after adding the backup regression test).
- The `.github` directory was present and matched HEAD in the production worktree; the earlier Phase 6 claim that it was missing was a worktree/checkout inspection artifact and was not reproducible.
- The website test suite passed once its workspace dependencies were installed (66 tests).

## 7. Classification

**Root cause: B — runner availability configuration defect, with secondary workflow trigger and lockfile integration defects.**

No test was skipped or weakened to reach this diagnosis.
