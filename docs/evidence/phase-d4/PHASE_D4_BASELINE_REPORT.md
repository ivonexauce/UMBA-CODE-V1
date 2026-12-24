# Phase D4 — Baseline Report

## Repository State (2026-12-24 17:35 IST)

| Attribute | Value |
|-----------|-------|
| Worktree | `/Users/umbaconsultingengineers/UMBA-CODE-V1-working` |
| Branch | `feature/phase-d1-desktop-build` |
| HEAD | `f132f847828aadf344be0e396be121d3ddecd934` (Phase D3) |
| Prior implementation commit | `f904818acafa50f797cd774441bca65994e2a57c` (Phase D1) |
| Working tree | Clean except untracked `docs/evidence/phase-d/`, `docs/evidence/phase-d2/` |
| Stash | Empty |

## Branches and Worktrees (Preserved)

| Worktree | HEAD | Branch |
|----------|------|--------|
| `UMBA-CODE-V1` | `f9ce7de3cc` | `phase4-chrome-extension` |
| `UMBA-CODE-V1-production` | `ca239e07e2` | `feature/umba-code-website-production-readiness` |
| `UMBA-CODE-V1-website` | `7cad05dc6f` | `website-release-phase2` |
| `UMBA-CODE-V1-working` | `f132f84782` | `feature/phase-d1-desktop-build` |

Key refs: `main`/`origin/main` = `78bd910eb3`; `remotes/upstream/dev` = `e5d6b27694`. No local `dev` branch exists. Remotes: `origin` = `ivonexauce/UMBA-CODE-V1`, `upstream` = `anomalyco/opencode`.

## Intended Integration Branch
Per `AGENTS.md`: default branch is `dev`, base branches on `origin/dev`, target PRs at `dev`. In this repository `dev` is not present locally or on `origin`; only `upstream/dev` exists. **BLOCKED** — owner must specify whether to create `origin/dev` from `main` or target `main` for integration.

## Prior Reports Reviewed
- Phase D1/D2/D3 evidence (`docs/evidence/phase-d/`, `phase-d2/`, `phase-d3/REPORT.md`)
- `docs/PHASE_D_FINAL_REPORT.md`, `PHASE_D_SECURITY_REVIEW.md`, `PHASE_D_DESKTOP_VERIFICATION.md`, `PHASE_D_RELEASE_PROCESS.md`
- `docs/SECURITY_REASSESSMENT.md`, `SECURITY.md`, `V1_SECURITY_REPORT.md`, `PRODUCTION_READINESS_REPORT.md`, `PRODUCTION_DEPLOYMENT_RUNBOOK.md`, `KNOWN_LIMITATIONS.md`

## Already Verified (Phase D3)
Launch, local engine (`2.6.1`, port 49375, `service-local.json`), host service isolation (port 49374), guest local-first onboarding, project creation, provider GUI, real free-model AI inference, code generation and editing via GUI, terminal execution, browser navigation, Settings/About GUI, restart persistence, macOS ARM64 DMG+ZIP packaging (ad-hoc signed).

## Explicit Out-of-Scope (Owner Decision)
Apple Developer ID signing and notarization are out of scope; no Apple account exists. Ad-hoc signing remains the labeled development-build posture and is **not** a release blocker for this engineering phase.

## Restrictions Observed
No reset, force-push, worktree deletion, history rewrite, push, merge, deploy, DNS change, credential rotation, GitHub settings change, or public release.
