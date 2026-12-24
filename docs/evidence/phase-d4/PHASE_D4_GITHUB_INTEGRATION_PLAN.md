# Phase D4 — GitHub Integration Plan

**Status: PREPARED — NOT PUSHED, NOT MERGED, NOT RELEASED**

## 1. Repository State
- `origin`: `https://github.com/ivonexauce/UMBA-CODE-V1.git`
- `upstream`: `https://github.com/anomalyco/opencode.git`
- Current feature branch: `feature/phase-d1-desktop-build` @ `f132f84782`
- `main` / `origin/main`: `78bd910eb3`
- `remotes/upstream/dev`: `e5d6b27694`
- No local or `origin` `dev` branch exists.

## 2. Integration Branch Decision (Owner Required)
`AGENTS.md` mandates: default branch `dev`; base branches/worktrees on `origin/dev`; target PRs at `dev`; diff against `origin/dev`. Since `origin/dev` does not exist, choose one before PR creation:
- **Option A (recommended by AGENTS.md)**: owner creates `dev` on `origin` (from `main` or designated baseline) and sets `feature/phase-d1-desktop-build` base to `origin/dev`.
- **Option B**: owner authorizes targeting `main` with an explicit AGENTS.md exception.

## 3. Change Summary and Commit Plan
| Commit | Scope |
|--------|-------|
| `f904818aca` | `feat(desktop): local-first welcome, dark theme, UMBA branding, service discovery fix` — 9 files, 209 insertions, 5 deletions |
| `f132f84782` | `test(desktop): align branding assertions and add Phase D3 Drive evidence` — 23 files (branding test assertions + Phase D3 evidence/screenshots) |
| Proposed local commit (Phase D4) | `docs(evidence): add Phase D4 hardening, security and deployment audits` — 11 Phase D4 reports only; no product source changes |

## 4. Pull Request Description (Draft)
Title: `feat(desktop): local-first UMBA CODE macOS desktop with verified end-to-end workflows`

Body sections (per `.github/pull_request_template.md` and triage-pr-standards.yml):
- `### Issue for this PR`: `feat` exempt; link owner tracking issue if available.
- `### Type of change`: `[x] New feature` / `[x] Documentation`.
- `### What does this PR do?`: local-first guest onboarding, optional UMBA Account, Dark default, About page UMBA branding with preserved OpenCode attribution, service discovery aligned to CLI channel `local`, stale branding assertions updated, Phase D1–D4 verification evidence.
- `### How did you verify your code works?`: `verify-app.sh` 22/22, `functional-test.sh` 15/15, `package-macos.sh` 16/16, `bun check` 35/35, desktop guardrails 14/14, gateway tests 90/90, `umba` 179/180 (Docker-only fail), Phase D3 Drive E2E (all workflows PASS), screenshots in `docs/evidence/phase-d3/`.
- `### Checklist`: both required boxes checked; note ad-hoc signed dev build and unresolved secret-scanning alerts as explicit blockers for production merge.

## 5. CI Validation Checklist (Before Merge)
- [ ] `bun run check` (35/35) and `bun run lint:changed` for UI files
- [ ] `cd packages/desktop && bash scripts/guardrails.sh` (14/14)
- [ ] `cd umba/gateway && bun test` (90/90)
- [ ] `cd umba && bun test` (Docker-only fail documented)
- [ ] macOS build (`release-thin`) + `verify-app.sh`, `functional-test.sh`, `package-macos.sh`
- [ ] Phase D3 Drive E2E workflow on the merged commit
- [ ] GitHub secret-scanning alerts resolved (owner-confirmed revocation)

## 6. Merge Checklist
- [ ] Owner resolves 6 exposed-credential alerts and confirms remediation
- [ ] Owner confirms integration branch (`dev` vs `main`)
- [ ] PR standards workflow passes (`.github/workflows/triage-pr-standards.yml`)
- [ ] No generated client files edited; no `.changeset` files added
- [ ] All 4 existing worktrees and historical evidence preserved

## 7. Rollback Plan
- No merge performed until checks pass; rollback = revert the merge commit on the target branch (never reset/force-push).
- Keep Phase D1/D3 macOS artifact checksums; deployment rollback uses previous gateway image tag + DB snapshot (`PHASE_D4_HOSTINGER_DEPLOYMENT_PLAN.md`).
