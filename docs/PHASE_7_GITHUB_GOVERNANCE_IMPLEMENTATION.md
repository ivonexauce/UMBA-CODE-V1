# Phase 7 — GitHub Governance Implementation

Date: 2026-12-22
Repository: `ivonexauce/UMBA-CODE-V1`
Status: Repository files implemented and proposed for merge; GitHub account/repository settings **not applied**.

## 1. Repository-side changes implemented

| File | Change |
|---|---|
| `.github/CODEOWNERS` | Replaced upstream OpenCode owners with verified maintainer `@ivonexauce`; covers `*`, `/.github/`, `/SECURITY.md`, `/umba/gateway/`, `/services/website/` |
| `SECURITY.md` | Replaced upstream OpenCode text with UMBA CODE-specific supported versions, private reporting via GitHub Security Advisories, scope, secret handling, safe harbour |
| `.github/TEAM_MEMBERS` | Replaced inherited upstream usernames with `ivonexauce` so PR triage does not treat upstream accounts as this repository's team |
| `.github/dependabot.yml` | Added weekly Dependabot update configuration for root Bun workspace (`npm` ecosystem), GitHub Actions, and desktop Cargo workspace, with grouped minor/patch updates and a 5/5/3 PR limit |
| `.github/ISSUE_TEMPLATE/config.yml` | Removed upstream Discord link; links to private security advisories and the official documentation |
| `.github/ISSUE_TEMPLATE/bug-report.yml` | UMBA-specific component/version/reproduction/redacted-logs fields and secret warning |
| `.github/ISSUE_TEMPLATE/feature-request.yml` | UMBA-specific problem/proposal fields and secret warning |
| `.github/pull_request_template.md` | UMBA-specific summary, change type, verification, security/deployment checklist, evidence section |
| `.github/workflows/triage-pr-standards.yml` | Owner exemption, base-SHA lookup, main-branch links (see CI recovery report) |

These files are part of the implementation branch and will become effective repository content when merged. `SECURITY.md` is also used by GitHub to populate the repository security policy link (`has_security_policy`) after merge.

## 2. GitHub settings — observed state at baseline (not changed)

Read via GitHub API on 2026-12-22:

| Setting | Observed value | Status |
|---|---|---|
| Default branch | `main` | Observed |
| `main` branch protection | 404 Branch not protected | **Not configured** |
| Rulesets | 0 | **Not configured** |
| Environments | 0 | **Not configured** |
| Actions secrets | 0 | **Not configured** |
| Dependabot security updates | `disabled` | **Not enabled** |
| Dependabot alerts API | 403, alerts disabled | **Not enabled** |
| Secret scanning | `enabled` | Enabled |
| Secret scanning push protection | `enabled` | Enabled |
| Secret scanning non-provider patterns | `disabled` | Not enabled |
| Secret scanning validity checks | `disabled` | Not enabled |
| `delete_branch_on_merge` | `false` | Not configured |
| Code scanning / CodeQL | no analyses (404 at baseline) | **Not configured** |
| Repository visibility | public | Observed |
| Open secret-scanning alerts | 6 | See credential register |

Per Phase 7 authorization, account-level settings were not modified. Exact commands are in `docs/PHASE_7_BRANCH_PROTECTION_SPECIFICATION.md`.

## 3. Governance gaps that remain after merge

1. **Branch protection/rulesets** still need to be applied by an administrator; a CODEOWNERS file alone does not require review unless branch protection is enabled.
2. **Dependabot** configuration only becomes active after merge; Dependabot alerts/security updates must be enabled in repository settings, and `.github/dependabot.yml` only controls version-update PRs.
3. **Secret scanning alerts** remain open; see credential register.
4. **`release` environment and secrets** do not exist; see release signing report.
5. **Code scanning** is not configured; a CodeQL workflow or default setup is an administrator action not implemented in this Phase 7 repository change.
6. **`delete_branch_on_merge`** remains false; the administrator may enable it as part of merge settings.

## 4. Verification

After the PR is merged and an administrator applies the settings, verify with:

```bash
gh api repos/ivonexauce/UMBA-CODE-V1 --jq '{has_security_policy,delete_branch_on_merge,security_and_analysis}'
gh api repos/ivonexauce/UMBA-CODE-V1/branches/main/protection --jq .
gh api repos/ivonexauce/UMBA-CODE-V1/rulesets
gh api repos/ivonexauce/UMBA-CODE-V1/environments
gh api repos/ivonexauce/UMBA-CODE-V1/actions/secrets --jq '.total_count'
gh api repos/ivonexauce/UMBA-CODE-V1/dependabot/alerts --jq 'length'
```

Record the results in a follow-up phase report; no setting should be claimed as configured without the API output.

## 5. Rollback

Repository-side governance files are ordinary versioned files. Revert the governance commit if a policy choice is rejected. GitHub settings changes (when later applied by the administrator) can be reverted with the same API commands using the previous values; none were applied in Phase 7.
