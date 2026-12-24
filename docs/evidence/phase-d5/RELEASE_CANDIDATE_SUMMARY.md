# Phase D5 — Release Candidate Summary

## Baseline Verified
- Repository: `ivonexauce/UMBA-CODE-V1`
- Worktree: `/Users/umbaconsultingengineers/UMBA-CODE-V1-working`
- Branch: `feature/phase-d1-desktop-build`
- HEAD: `8fa60c98e61b8ba2e333d2ea19cc3a3daa911a2f` (Phase D4 evidence)
- Implementation commits: `f904818aca` (desktop), `f132f84782` (branding test + Phase D3 evidence), `8fa60c98e6` (Phase D4 audits)
- All 4 worktrees and Phase D1–D4 evidence preserved; host service on port 49374 running untouched.

## Release Candidate Scope
| Item | Included | Basis |
|------|----------|-------|
| macOS Apple Silicon desktop app (`UMBA CODE Dev`, `0.0.0-dev-1`) | YES | Phase D3 Drive E2E validation (all workflows PASS) |
| Official UMBA CODE website (`services/website`, `@umba/website`) | YES — separate deployable artifact | Production worktree `feature/umba-code-website-production-readiness` (`ca239e07e2`), 66/66 tests pass |
| Download centre + documentation | YES — dynamically reads GitHub Releases; honest "No public installer published yet" state until owner publishes | `src/pages/Download.tsx`, `src/lib/releases.ts` |
| UMBA Account / BackAI integration | Source present; **local validation only** — no production BackAI endpoint or live OAuth verified | `umba/gateway/src/desktop-auth.ts`, `packages/desktop/plugins/umba-account/` |
| BYOK provider onboarding | YES | 343 integrations verified; OpenRouter/Nvidia/Google credentials in isolated Drive test; free model real inference PASS |
| Windows / Linux desktop builds | **NO** | Out of scope; no verified builds |
| Apple Developer ID signing / notarization | **NO** (owner decision) | Ad-hoc signed development/release-candidate builds; not a notarized production installer |

## Validated Core Workflow (Phase D3)
Open UMBA CODE → connect provider → select model → send prompt → generate code → edit code → execute terminal commands.
Additional PASS: local engine discovery (`service-local.json`, port 49375), guest mode, project persistence, integrated browser, Settings/About branding, restart stability, DMG+ZIP packaging.

## Labeling
Current artifacts are **ad-hoc signed macOS development/release-candidate builds**. They are not Developer ID signed, not notarized, and must not be represented as a notarized public installer.

## Proposed Release Tag (Owner Approval Required)
`v0.0.0-dev-1-rc1` (prerelease / draft). No tag created, no release published.
