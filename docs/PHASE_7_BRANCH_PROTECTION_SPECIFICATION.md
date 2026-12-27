# Phase 7 — Branch Protection and Repository Settings Specification

Date: 2026-12-22
Repository: `ivonexauce/UMBA-CODE-V1`
Default branch: `main`
Status: **Specification only — NOT applied.** Requires repository administrator action.

These commands are designed for a repository administrator (`admin` permission). Run them only after the pull request is reviewed and merged, or adapt required status checks to the final check names. Do not enable required checks that never run in this repository.

## 1. Recommended protection for `main`

Use a repository ruleset (preferred over legacy branch protection because it can cover tags and multiple branches) or the legacy branch-protection API. The ruleset below:

- requires a pull request before merging;
- requires 1 approving review and code-owner review when CODEOWNERS applies;
- dismisses stale approvals on new commits;
- requires all conversations to be resolved;
- requires status checks `typecheck`, `unit (linux)`, and `validate (tests + guardrails)` (verify the exact names in the PR's checks list first);
- blocks force pushes and branch deletion;
- does not require linear history unless the owner commits to squash/rebase merging.

### Option A — ruleset via `gh api`

```bash
gh api --method POST repos/ivonexauce/UMBA-CODE-V1/rulesets \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON'
{
  "name": "main-protection",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": {
      "include": ["refs/heads/main"],
      "exclude": []
    }
  },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": true,
        "require_last_push_approval": true,
        "required_review_thread_resolution": true,
        "allowed_merge_methods": ["squash", "merge"]
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "required_status_checks": [
          { "context": "typecheck" },
          { "context": "unit (linux)" },
          { "context": "validate (tests + guardrails)" }
        ]
      }
    }
  ]
}
JSON
```

If `required_linear_history` conflicts with the project's merge-commit workflow, remove that rule before applying. If the check names differ after the PR run, update `required_status_checks` with the exact `name` values from `gh pr checks <number> --repo ivonexauce/UMBA-CODE-V1 --json name`.

### Option B — legacy branch protection

```bash
gh api --method PUT repos/ivonexauce/UMBA-CODE-V1/branches/main/protection \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["typecheck", "unit (linux)", "validate (tests + guardrails)"]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": {
    "required_approving_review_count": 1,
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": true,
    "require_last_push_approval": true
  },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON
```

Keep `enforce_admins` false only if a break-glass administrator path is required; set true for stricter governance.

## 2. Protect release tags

Create a tag ruleset for `v*` so release tags cannot be moved or deleted:

```bash
gh api --method POST repos/ivonexauce/UMBA-CODE-V1/rulesets \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON'
{
  "name": "release-tags",
  "target": "tag",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/tags/v*"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" }
  ]
}
JSON
```

## 3. Repository security features

```bash
gh api --method PATCH repos/ivonexauce/UMBA-CODE-V1 \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON'
{
  "delete_branch_on_merge": true,
  "security_and_analysis": {
    "secret_scanning": { "status": "enabled" },
    "secret_scanning_push_protection": { "status": "enabled" },
    "secret_scanning_non_provider_patterns": { "status": "enabled" },
    "secret_scanning_validity_checks": { "status": "enabled" },
    "dependabot_security_updates": { "status": "enabled" }
  }
}
JSON
```

Then enable Dependabot alerts (if the PATCH endpoint does not enable the alerts feature by itself) in Settings → Code security and analysis. Verify with:

```bash
gh api repos/ivonexauce/UMBA-CODE-V1/dependabot/alerts --jq 'length'
```

## 4. `release` environment

The signing workflows expect a protected `release` environment. Create it with required reviewers (owner) and restrict deployment branches to `main` and tags `v*`:

```bash
gh api --method PUT repos/ivonexauce/UMBA-CODE-V1/environments/release \
  -H "Accept: application/vnd.github+json" \
  --input - <<'JSON'
{
  "wait_timer": 0,
  "prevent_self_review": true,
  "reviewers": [{ "type": "User", "id": <ADMIN_USER_ID> }],
  "deployment_branch_policy": {
    "protected_branches": true,
    "custom_branch_policies": true
  }
}
JSON
```

Replace `<ADMIN_USER_ID>` with the numeric GitHub user ID (obtain via `gh api users/ivonexauce --jq .id`). Then add the secrets listed in `docs/PHASE_7_RELEASE_SIGNING_REPORT.md` via Settings → Environments → release, never via files in Git. This is a separate authorization from branch protection.

## 5. Dependabot

- `.github/dependabot.yml` in this PR configures version updates after merge.
- Dependabot alerts and security updates must be enabled in settings; they are currently disabled.
- Review Dependabot PRs with the same CI and CODEOWNERS rules; do not auto-merge major updates.

## 6. Required CI check names

Before applying required status checks, open a PR after the workflow changes and run:

```bash
gh pr checks <PR_NUMBER> --repo ivonexauce/UMBA-CODE-V1 --json name,state,workflow
```

Use only checks that actually run for pull requests to `main`. Do not require workflows that are path-filtered unless you accept that they remain absent for unrelated PRs.

## 7. Verification checklist (after admin applies)

- [ ] `GET /branches/main/protection` or ruleset list shows PR requirement, reviews, required checks, no force push/deletion
- [ ] Required check names match an actual PR run
- [ ] `delete_branch_on_merge` is true
- [ ] Dependabot alerts enabled, `dependabot.yml` active, 0 unexpected security updates disabled
- [ ] Secret scanning push protection and validity checks enabled
- [ ] `release` environment exists with required reviewers and restricted branches
- [ ] `has_security_policy` points to UMBA `SECURITY.md`
- [ ] Verify no leaked credential is marked resolved without provider evidence
