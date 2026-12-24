# Phase D5 — GitHub PR Draft & Merge Plan

**Status: DRAFT — NOT PUSHED, NOT CREATED, NOT MERGED**

## Branch / Base Determination
- Current branch: `feature/phase-d1-desktop-build` @ `8fa60c98e6` (3 new commits above `b463004146`).
- `origin/main` = `78bd910eb3`; `remotes/upstream/dev` = `e5d6b27694`; **no local or `origin` `dev` branch exists**.
- `AGENTS.md`: default branch `dev`; base branches on `origin/dev`; target PRs at `dev`. Owner must either create `origin/dev` or approve targeting `main`.
- Existing open PRs cannot be queried (`gh` CLI unavailable / unauthenticated). Preserved PR #1 referenced in prior docs; no PR refs present locally.

## Proposed Dedicated Release-Candidate Branch (Optional, Owner Approval)
`release/phase-d5-rc1` created locally from `feature/phase-d1-desktop-build` (no push) if a distinct RC branch is desired. Current branch already contains only intended changes and is suitable as-is.

## Commit Scope to Integrate
| Commit | Summary |
|--------|---------|
| `f904818aca` | `feat(desktop): local-first welcome, dark theme, UMBA branding, service discovery fix` |
| `f132f84782` | `test(desktop): align branding assertions and add Phase D3 Drive evidence` |
| `8fa60c98e6` | `docs(evidence): add Phase D4 hardening, security and deployment audits` |

## PR Title
`feat(desktop): local-first UMBA CODE macOS release candidate`

## PR Body (Using `.github/pull_request_template.md` Verbatim Headings)
```
### Issue for this PR
feat exempt (owner tracking issue if available).

### Type of change
- [x] New feature
- [x] Documentation
- [x] Tests

### What does this PR do?
Local-first guest onboarding with optional UMBA Account, Dark default theme, UMBA CODE About branding with preserved OpenCode MIT/trademark attribution, service discovery aligned to CLI channel `local` (`service-local.json`, port 49375) without disturbing host port 49374, stale branding assertions updated, and Phase D1–D5 verification/release evidence. Apple Developer ID signing/notarization out of scope (ad-hoc development/rc builds).

### How did you verify your code works?
verify-app.sh 22/22; functional-test.sh 15/15; package-macos.sh 16/16; bun check 35/35; desktop guardrails 14/14; gateway tests 90/90; umba 179/180 (Docker-only fail); core `bun test --concurrency=2` 9273 pass/4 fail; Phase D3 OpenCode Drive E2E PASS for model selection, real free-model AI coding, code editing, terminal, browser, Settings/About, providers, restart. Screenshots and reports in docs/evidence/phase-d3/ and phase-d5/.

### Checklist
- [x] Self-reviewed diff; no generated client files edited; no .changeset files
- [x] Evidence attached; ad-hoc signed dev/rc build clearly labeled
```
Note: PR standards workflow requires the exact five `###` headings and both checklist boxes checked; `feat` is exempt from linking an issue.

## Merge Plan & Checklist
1. Owner resolves 6 exposed GitHub PAT secret-scanning alerts and confirms remediation (**hard blocker**).
2. Owner confirms base branch (`origin/dev` creation vs `main` exception).
3. CI validation on integrated commit: `bun run check`, `bun run lint:changed`, desktop guardrails, gateway/umba tests, macOS `release-thin` build + verify/functional/package + Phase D3 Drive E2E.
4. Merge (no force-push, no history rewrite). Publish GitHub Release as **draft/prerelease** tagged `v0.0.0-dev-1-rc1` only after owner approval; attach Phase D3 DMG/ZIP + SHA-256.
5. Website deployment to `code.umbaconsulting.com` performed by owner per `WEBSITE_DEPLOYMENT_HANDOVER.md`.

## Rollback Plan
- Revert the merge commit on the target branch (never reset/force-push).
- Remove/unpublish any draft release tag if created; restore previous Hostinger `dist/` commit and (if gateway deployed) previous gateway image tag + DB snapshot.
- Preserve all worktrees and evidence throughout.

## Blockers
Six owner-controlled exposed-credential alerts; integration branch decision; no push/merge/release/deploy authorization.
