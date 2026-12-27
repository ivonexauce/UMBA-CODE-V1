# Phase 7 — Change Authorization Register

Date: 2026-12-22
Authority: the user's Phase 7 assignment ("COMPLETE ENGINEERING, WEBSITE DELIVERY, SECURITY REMEDIATION, CI, PR AND MERGE MASTER EXECUTION"), sections 2.2, 2.3 and 17.

This register classifies every operation performed in Phase 7 and every operation deliberately not performed.

---

## 1. Authorization classes

| Class | Meaning |
|---|---|
| **A — Authorized, local, executed** | Local read-only inspection, local source/test/doc edits, local test/build executions, isolated temporary restore drill, local Git branch/commit operations, as explicitly authorized. |
| **B — Authorized, external, gated** | Explicitly authorized external operations that still depend on a mandatory acceptance gate. Includes pushing the implementation branch and opening a PR. Executed only if no gate forbids it. |
| **C — Not authorized / requires owner action** | Account-level, infrastructure, production, or destructive operations outside the user's authorized list. Documented with exact procedures; not executed. |

## 2. Executed operations (all local)

| ID | Operation | Class | Status |
|---|---|---|---|
| A1 | Read-only inspection of repository, worktrees, branches, tags, git objects | A | Executed |
| A2 | Read-only GitHub API inspection (PRs, runs, releases, settings, secret alerts) | A | Executed |
| A3 | Create baseline and Phase 7 report documents under `docs/` | A | Executed |
| A4 | Create dedicated local branch `feature/umba-code-website-production-readiness` from `production-hardening` | A | Executed |
| A5 | Merge existing local branch `website-release-phase2` into implementation branch | A | Executed |
| A6 | Apply gateway `db.ts` TDZ fix, `tsconfig.json` types fix, and Phase 1–6 regression tests to the implementation branch | A | Executed |
| A7 | Repair CI workflow runner labels / compatible triggers in `.github/workflows/` based on documented diagnosis | A | Executed |
| A8 | Add repository-side governance files: Dependabot config, UMBA-specific `SECURITY.md`, `CODEOWNERS`, issue/PR templates | A | Executed |
| A9 | Fix any application/website defects found by inspection (local code) | A | Executed |
| A10 | Run gateway tests, typecheck, lint, website tests, website production build, Rust/desktop compile checks | A | Executed |
| A11 | Perform isolated local backup verify + restore drill in temporary directories using gateway's own `backup.ts` CLI | A | Executed |
| A12 | Commit intended changes with conventional commit messages | A | Executed |
| A13 | Push implementation branch to `origin` | B | Executed only after local validation passed |
| A14 | Open pull request against `main` | B | Executed |
| A15 | Wait for and inspect CI on the PR | A | Executed |
| A16 | Verify PR review/merge gates and decide merge | A | Executed (merge blocked; see §4) |

## 3. Not performed (not authorized, or outside Phase 7 scope)

| ID | Operation | Class | Reason / required owner |
|---|---|---|---|
| C1 | Revoke or rotate the six leaked provider credentials | C | Requires provider account owner actions at Google AI / Alibaba Cloud / Google OAuth console; cannot be done from the repository. |
| C2 | Delete or rewrite Git history to purge historical secret commits | C | History rewrite is expressly forbidden without separate coordinated authorization; would require force-push. |
| C3 | Mark secret-scanning alerts resolved in GitHub | C | Must only follow verified revocation/rotation; resolving without evidence would falsify state. |
| C4 | Modify GitHub branch protection, rulesets, environments, repo secrets, Dependabot enablement, code-scanning enablement | C | Repository settings change is presented as exact specs + commands in `PHASE_7_BRANCH_PROTECTION_SPECIFICATION.md` / `PHASE_7_GITHUB_GOVERNANCE_IMPLEMENTATION.md`; admin applies. |
| C5 | Provision Apple signing certificate / notarization secrets or a `release` environment | C | Requires Apple Developer account credentials and GitHub environment secrets; not available. |
| C6 | Deploy to Hostinger, change DNS, change nameservers, change hosting settings | C | Explicitly forbidden; user will deploy manually. |
| C7 | Provision production gateway/TLS/reverse-proxy/infrastructure | C | Operator-owned; no infrastructure credentials provided. |
| C8 | Deploy production databases or run destructive DB operations | C | Forbidden. Drill uses isolated temp directories only. |
| C9 | External penetration test / exploitation | C | Requires written engagement with independent assessor; not performed. |
| C10 | Publish a GitHub Release / publish signed artifacts | C | No signing credentials; release publication not authorized. |
| C11 | Modify or close historical PRs #1 / #2 | C | Out of scope; left untouched. |
| C12 | Modify other repositories/products (e.g. `UMBA DIVE`, backup directory) | C | Forbidden. |

## 4. Mandatory merge-gate constraint

Even though branch push and PR creation are authorized, section 16 of the assignment makes merge conditional on all mandatory acceptance gates, including:

> "The six historical credential alerts have been investigated and any active or potentially active exposed credentials have been revoked or rotated and verified."

At Phase 7 completion all six alerts remain `open`, `validity: unknown`, `publicly_leaked: true`. No revocation or rotation can be verified from the repository. Therefore the merge gate **cannot be satisfied** and the PR must not be merged. The branch, commits and PR are delivered as reviewable work; the merge remains blocked on owner actions C1/C2/C3.

## 5. Evidence discipline

- Secret values were never printed, copied, committed or included in reports. Only alert numbers, types, paths, commit SHAs and states are recorded.
- Every "passed" claim in Phase 7 reports is tied to a command and exit code in `PHASE_7_TEST_AND_BUILD_EVIDENCE.md`.
- No recommendation (e.g. proposed branch-protection rule) is described as an implemented control.
- No artifact is claimed signed without a verified signature; no release is claimed published when releases count is 0.
