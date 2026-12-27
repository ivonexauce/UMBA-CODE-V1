# Phase 7 — Repository Baseline

Date: 2026-12-22 (UTC)
Scope: read-only baseline captured before any Phase 7 implementation change.
Primary repository: `https://github.com/ivonexauce/UMBA-CODE-V1`
Companion task specification: `Chrome Extension Prompt.txt` (not present on disk in any inspected worktree or home directory at baseline time; see §9).

This report records the actual state of the repository, its worktrees, branches, remotes, tags, pull requests, CI runs, releases, build artifacts and Phase 1–6 reports. It supersedes, for current-state questions only, the historical reports; those reports remain unmodified.

---

## 1. Repository identity and remotes

| Item | Value |
|---|---|
| Primary worktree | `/Users/umbaconsultingengineers/UMBA-CODE-V1` |
| Common git dir | `/Users/umbaconsultingengineers/UMBA-CODE-V1/.git` |
| `origin` (fetch) | `https://github.com/ivonexauce/UMBA-CODE-V1.git` |
| `origin` (push) | `https://github.com/ivonexauce/UMBA-CODE-V1.git` |
| `upstream` | `https://github.com/anomalyco/opencode.git` (inherited OpenCode upstream) |
| Default branch (GitHub) | `main` |
| Visibility | public |
| Archived | false |
| Repo permissions for `ivonexauce` | admin, maintain, push, triage, pull |

The project is a rebranded derivative of OpenCode (`upstream`). `main` is the default branch and the production integration target.

## 2. Worktrees (4 existing, all preserved)

| Path | Branch | HEAD | State |
|---|---|---|---|
| `/Users/umbaconsultingengineers/UMBA-CODE-V1` | `phase4-chrome-extension` | `f9ce7de3cc` | dirty: modified `bun.lock`, `package.json`; untracked `apps/`, `docs/GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md`, `packages/browser-protocol/`, `packages/browser-types/` |
| `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` | `production-hardening` | `b6769025af` | 2 unstaged modified files + untracked `.umba`, 3 gateway tests, Phase 4–6 docs (preserved) |
| `/Users/umbaconsultingengineers/UMBA-CODE-V1-website` | `website-release-phase2` | `7cad05dc6f` | clean |
| `/Users/umbaconsultingengineers/UMBA-CODE-V1-working` | `feature/phase-d1-desktop-build` | `b463004146` | clean |

No worktree was deleted, recreated, reset, or cleaned.

## 3. Branches

Local branches:

| Branch | HEAD | Tracking / notes |
|---|---|---|
| `main` | `78bd910eb3` | `origin/main` |
| `desktop-first` | `227951cd02` | `origin/desktop-first` |
| `phase3-release-engineering` | `f9ce7de3cc` | ahead 10 of `origin/desktop-first` (local; origin/phase3-release-engineering is at `5ea171987e`) |
| `phase4-chrome-extension` | `f9ce7de3cc` | checked out in primary worktree |
| `production-hardening` | `b6769025af` | `origin/production-hardening` (0 ahead / 0 behind) |
| `website-release-phase2` | `7cad05dc6f` | checked out in website worktree; local only |
| `feature/umba-code-website` | `b9e9eb7816` | `origin/feature/umba-code-website` |
| `feature/phase-c-staging-e2e` | `907c155042` | local |
| `feature/phase-d-desktop-delivery` | `96c8ee67d4` | local |
| `feature/phase-d1-desktop-build` | `b463004146` | checked out in working worktree |
| `working-product-mvp` | `d552b0a5c0` | local |
| `rescue/dangling-f72a606` | `f72a60612f` | local rescue branch (preserved) |
| `upstream-history` | `0d1ffab9ac` | local |

Remote branches (`git ls-remote --heads origin`):

```
227951cd0269d8e946074e197d9449358844a6a3  refs/heads/desktop-first
b9e9eb78166192b6b9b839ccde1bce7a3a417756  refs/heads/feature/umba-code-website
78bd910eb3e16fe8c86a51f8ca8b805f30572e4a  refs/heads/main
5ea171987eb1e25cc223d48585688a7a100324d9  refs/heads/phase3-release-engineering
b6769025af39f3400d50754b0ab03acc8793767d  refs/heads/production-hardening
```

## 4. Commit topology (verified, not assumed)

`git rev-list --left-right --count A...B`:

| Comparison | Left only | Right only | Meaning |
|---|---|---|---|
| `main` ... `production-hardening` | 0 | 26 | `production-hardening` is `main` + 26 commits |
| `production-hardening` ... `desktop-first` | 0 | 0 (via shared base) | both descend from `main`; `desktop-first` is the first 4 commits of the `production-hardening` line |
| `main` ... `website-release-phase2` | 0 | 23 | website branch is `main` + 4 desktop-first + 9 phase3 + 9 website commits |
| `website-release-phase2` ... `production-hardening` | 9 | 12 | branches diverged after `f9ce7de3cc`: website has 9 unique commits; production-hardening has 12 unique hardening commits |

Conclusion:
- `production-hardening` (`b6769025af`) = `main` + desktop-first + Phase 3 + Phase 4 production-hardening (26 commits). It contains the security fixes, gateway rate limiting/audit/metrics/backups, gateway at-rest key encryption, same-origin cookie enforcement, release signing job, and Windows packaging isolation.
- `website-release-phase2` (`7cad05dc6f`) = `main` + desktop-first + Phase 3 + website (9 commits). It does **not** contain the 12 unique production-hardening commits.
- Therefore the website work must be integrated onto the hardened lineage, not the reverse. The new implementation branch was created from `production-hardening` and the website branch is merged into it.

## 5. Working-tree status of the production worktree (`production-hardening` @ `b6769025af`)

Tracked modifications (2, pre-existing from Phase 1–6 — preserved):

| File | Change |
|---|---|
| `umba/gateway/src/db.ts` | Moves `const SECRET_PREFIX = "enc:v1:"` above `migrateWorkspaceSecrets()` to fix a temporal-dead-zone `ReferenceError` when migrating legacy plaintext workspace rows at module load. |
| `umba/gateway/tsconfig.json` | `"types": ["bun-types"]` → `"types": ["bun"]` |

Untracked Phase 1–6 work (preserved):

- `.umba` symlink → `/Users/umbaconsultingengineers/UMBA-CODE-V1/.umba`
- `umba/gateway/test/db-startup.test.ts` (fresh/upgraded/repeated startup migration tests)
- `umba/gateway/test/fixtures/db-startup-child.ts` (real-module child-process fixture)
- `umba/gateway/test/security-regression.test.ts` (tenant isolation, migration, `secretEquals`)
- 51 Phase 1–6 report/doc files under `docs/` (see §8)

No staged changes. No commits made by earlier phases (HEAD is the upstream `production-hardening` tip).

## 6. Tags and releases

- Local tags: 21 inherited upstream tags (`cli-rs-v0.1.0-preview.*`, `github-v1.2.*`, `process-daemon-v0.3.*`–`v0.6.*`, `v2.0.0`, `vscode-v1.0.*`).
- Remote tags on `origin`: **none** (`git ls-remote --tags origin` empty).
- GitHub Releases: **0**.
- `production-hardening` distinguishes itself with release engineering commits but has never published a release.

## 7. Pull requests and CI runs (GitHub)

Open pull requests:

| # | Title | Head → Base | Mergeable | Merge state |
|---|---|---|---|---|
| 1 | `feat(desktop): add desktop-first BackAI auth, lifecycle plugins, and deploy profiles` | `desktop-first` → `main` | MERGEABLE | UNSTABLE |
| 2 | `feat(phase3): release engineering, security hardening, and signed updater infrastructure` | `phase3-release-engineering` → `desktop-first` | MERGEABLE | UNSTABLE |

No pull request exists for `production-hardening` or for the website branch.

Recent CI runs (GitHub Actions):

| Run | Workflow | Event | Head | Result |
|---|---|---|---|---|
| `51041213411` | `triage-compliance-close` | schedule | `main` | success |
| `51012706565` | `triage-close-issues` | schedule | `main` | success |
| `50960000702` | `triage-close-prs` | schedule | `main` | failure |
| `50936701333` | `release` | schedule | `main` | skipped |
| `50728204710` | `.github/workflows/deploy-release.yml` | workflow_dispatch | `production-hardening` @ `e4129b54e3` | success |
| `50704281587` | `triage-close-prs` | schedule | `main` | failure |

The only PR-relevant CI verdicts in history are the 24-hour runner-availability cancellations documented in Phase 6; no PR run has executed successfully on the `blacksmith-*` labels.

GitHub settings at baseline:

| Setting | State |
|---|---|
| `main` branch protection | not protected (HTTP 404) |
| Rulesets | `[]` |
| Environments | 0 |
| Actions secrets | 0 |
| Dependabot security updates | disabled |
| Secret scanning | enabled |
| Secret scanning push protection | enabled |
| Secret scanning validity checks | disabled |
| `delete_branch_on_merge` | false |
| `has_security_policy` | null |
| Open secret-scanning alerts | 6 (see `PHASE_7_CREDENTIAL_EXPOSURE_REGISTER.md`) |

## 8. Phase 1–6 report inventory (preserved, unmodified)

All reports live under `docs/` and are untracked in `production-hardening` (they were never committed). 93 entries in `docs/` at baseline; 36 match `PHASE_<n>_*`; 51 entries are untracked historical/Phase reports.

Phase 1–6 evidence files include (non-exhaustive, exact on-disk list preserved):

- `PHASE_2_SECURITY_REMEDIATION_REPORT.md`, `PHASE_3_SECURITY_REMEDIATION_REPORT.md`
- `PHASE_4_*` (11 files: authorization register, credential remediation, governance, CI recovery, release signing, infra readiness, pentest, backup/DR, app security validation, final report)
- `PHASE_5_*` (14 files)
- `PHASE_6_*` (12 files: authorization register, baseline/change register, credential remediation plan, GitHub governance plan, CI recovery plan, release signing plan, infra readiness plan, backup/DR plan, pentest readiness plan, application security report, release readiness report, final report)
- Historical standalone reports: `BACKUP_AND_DISASTER_RECOVERY_PLAN.md`, `BACKUP_DR_RESTORE_DRILL_REPORT.md`, `CI_RUNNER_RECOVERY_PLAN.md`, `CI_RUNNER_RECOVERY_EXECUTION_REPORT.md`, `GITHUB_SECURITY_GOVERNANCE_PLAN.md`, `GITHUB_SECURITY_GOVERNANCE_EXECUTION_REPORT.md`, `INDEPENDENT_PENTEST_SCOPE.md`, `PENTEST_SCOPE.md`, `PENTEST_READINESS_EXECUTION_REPORT.md`, `PRODUCTION_DEPLOYMENT_RUNBOOK.md`, `PRODUCTION_HARDENING_FINAL_REPORT.md`, `PRODUCTION_INFRASTRUCTURE_*`, `RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`, `RELEASE_PROCESS.md`, `RELEASE_SIGNING_*`, `SECRET_*`, `SECURITY_REASSESSMENT.md`, `V1_*`, `WEBSITE_RELEASE_COMPARISON.md`, and existing `docs/SECURITY.md`.

These files were neither read-modified nor rewritten. Phase 7 reports are new files with the `PHASE_7_` / `HOSTINGER_` prefix.

## 9. Website specification file

`Chrome Extension Prompt.txt` was not found by targeted filesystem search (`find`, `mdfind`) in the home directory, Downloads, Desktop, Documents, or any UMBA worktree. It is not tracked in any branch. Phase 7 therefore used:

- the user's assignment text (sections 8–9) as the authoritative requirements,
- the existing website implementation and its `docs/WEBSITE_ACCEPTANCE_REPORT.md` / `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md`,
- read-only inspection of the live site and `https://code.umbaconsulting.com` DNS/TLS facts recorded in the existing reports.

The absence of the file is recorded as an input gap in `PHASE_7_WEBSITE_ACCEPTANCE_REPORT.md`. No requirement was invented.

## 10. Existing website implementation (baseline)

Location: `services/website/` on branch `website-release-phase2` (worktree `/Users/umbaconsultingengineers/UMBA-CODE-V1-website`, HEAD `7cad05dc6f`).

- Stack: Vite 7.3.7 + React 19.3.1 + TypeScript 6.0.3; custom history router; prerender script; plain-ESM production server (`server.mjs`, Node 20.19+).
- Pages: `/`, `/download`, `/docs` (+ 20 doc articles), `/developers`, `/models`, `/free-ai`, `/account`, `/console` (+ 9 console sections), `/pricing`, `/about`, `/legal/{privacy,terms,licenses}`, `404`.
- Committed prerendered `dist/` (61 files) and `hosting/htaccess.template` for Hostinger's preset that publishes committed output.
- Existing evidence: `docs/WEBSITE_ACCEPTANCE_REPORT.md`, `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md`, `docs/evidence/website/**`.
- The branch is missing the 12 production-hardening commits and is not yet on `main`.

## 11. Existing application architecture (baseline)

- `packages/*` — inherited OpenCode monorepo (TypeScript/Bun), desktop (Rust/Tauri), CLI, TUI, protocol, schema, server, plugins, identity.
- `umba/gateway` — UMBA CODE gateway (Bun + SQLite): BackAI auth proxy, desktop OAuth-like broker, workspace/project/session/agent/model/provider/API-key routes, encryption at rest (`enc:v1:`), rate limiting, audit log, metrics, usage, backup/restore CLI (`src/backup.ts`).
- `umba/gateway/console` — static operator console assets.
- `deploy/` — Docker Compose, Kubernetes manifests, Helm chart, updater manifests.
- `docs/` — architecture, API, auth, security, deployment, and Phase reports.
- Gateway tests today: 9 test files under `umba/gateway/test/` (including the 3 untracked Phase 1–6 regression files). Historical Phase 2–6 result: 76 pass / 0 fail / 667 expectations / 9 files.

## 12. Build artifacts

- In-repo: website `dist/` committed only on the website branch; no other generated artifacts tracked in `production-hardening`.
- Outside repo: `/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/` contains an unsigned/previous-phase macOS DMG + ZIP (`UMBA-CODE-0.0.0-phase3-macos-arm64.*`) and CI artifact extracts. These are local build outputs, not published releases.
- Backup: `/Users/umbaconsultingengineers/UMBA-CODE-V1-consolidation-backup-2026-12-22/` (SHA-256 manifest `SHA256SUMS-BACKUP.txt`, verified 58/58 in Phase 6). Not modified.

## 13. Reconciliation of historical claims vs. current evidence

| Historical claim (Phase 6) | Current evidence | Reconciliation |
|---|---|---|
| `.github/` and `SECURITY.md` exist in Git but are not checked out | `.github` has 112 files on disk and 112 in `HEAD`; `git diff HEAD -- .github SECURITY.md` is empty; `git status` clean for both; `git check-ignore` no match; no sparse-checkout or skip-worktree flags (`ls-files -v` shows `H`) | **Not reproducible.** `.github/` and `SECURITY.md` are fully checked out and untouched. No repair required. Phase 6 inspected an incorrect path/worktree or a stale state. |
| 6 credential alerts open | GitHub API still returns all 6 `state: open`, `validity: unknown`, `publicly_leaked: true`, `resolution: null` | Confirmed |
| `main` unprotected, no rulesets, Dependabot disabled, code scanning disabled, 0 envs/secrets | Confirmed by GitHub API at baseline | Confirmed |
| CI failures from `blacksmith-*` self-hosted runner availability | PR-triggered workflows (`check.yml`, `check-test.yml`, `check-desktop.yml`, `check-docs.yml`, `check-ai-rs.yml`, `check-cli-rs.yml`, `check-nix.yml`, etc.) still target `blacksmith-*`; `check-test.yml` PR matrix uses `blacksmith-4vcpu-ubuntu-2404` | Confirmed as current workflow state |
| 0 releases / no signed artifacts | Confirmed (0 releases, 0 remote tags) | Confirmed |
| Backup 58/58 SHA-256 OK | Manifest present and intact; drill still not executed | Confirmed pending drill |
| Gateway 76 pass baseline | Current untracked state includes the 3 regression tests; Phase 6 re-ran and passed. Phase 7 re-verifies (see `PHASE_7_TEST_AND_BUILD_EVIDENCE.md`) | To be re-verified |
| Website branch deployed to Hostinger | `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` records verified live deployment of `2c6adcda8f`; DNS/TLS recorded as Hostinger + Let's Encrypt | Confirmed from evidence; no Hostinger mutation performed |
