# Phase 7 — Credential Remediation Guide

Date: 2026-12-22
Audience: repository owner / provider account administrator

This guide explains how to close the six open secret-scanning alerts and what evidence is needed before the merge gate can pass. **No secret values should be copied into this repository, a pull request, an issue, a chat message or a report.** Work directly in each provider console.

## 0. Rule of precedence

1. Revoke or rotate the credential at the provider.
2. Verify the old credential no longer works (or is deleted/disabled) and the replacement is stored only in the approved secret store.
3. Record the action in the evidence table below without the secret value.
4. Only then resolve the GitHub alert or request history cleanup.

If a credential cannot be revoked (for example, a public desktop OAuth client ID), the owner must record why and obtain written confirmation from the provider's current guidance that the value is non-secret. An unverified assumption is not sufficient for the merge gate.

## 1. Google API key — alert #1

**Where it was:** `packages/http-recorder/test/record-replay.test.ts:122` in historical commits (removed from HEAD).

1. Open Google Cloud Console → APIs & Services → Credentials.
2. Locate API keys in the affected project(s). If the historical key still exists, identify it using the last four characters from the alert details in GitHub (do not paste the full key).
3. Check Usage/Billing and API restrictions. Treat any key with no application restriction as compromised.
4. Delete the old key (preferred) or regenerate it, then restrict the replacement to the required APIs and, where supported, the required application/package.
5. Store the replacement in the deployment secret manager or GitHub Actions secrets, never in Git.
6. Verify the old key is rejected by the Google API and that the replacement works in a non-production test.

## 2. Alibaba Cloud AccessKey pairs — alerts #2, #3, #6

**Where they were:**
- #2: `packages/web/src/content/docs/de/config.mdx:656` (historical file, not in HEAD)
- #3: `packages/ai/test/fixtures/recordings/alibaba-images/generates-wan-images.json:29` (redacted in HEAD)
- #6: `packages/ai/test/provider-error.test.ts:368` (redacted in HEAD; scanner pattern match)

1. Sign in to the Alibaba Cloud RAM (Resource Access Management) console.
2. Under Users → AccessKey, identify any AccessKey whose ID matches the alert details. The AccessKey secret is shown only at creation, so assume any exposed secret must be replaced.
3. Check ActionTrail/CloudTrail-equivalent logs for unexpected API calls or billing during the exposure window.
4. Disable the old AccessKey, then delete it after confirming no workload still depends on it.
5. Create a replacement AccessKey for a least-privilege RAM user (only the required Model Studio/DashScope permissions).
6. Update the deployment secret store. Never put the new secret in a test fixture, recording, URL or log.
7. Verify the old key is rejected and the new key works from the approved environment.
8. If a recording is needed for tests, use synthetic URLs/placeholders (as now committed) rather than real signed URLs.

## 3. Google OAuth client — alerts #4 and #5

**Where they are:** `packages/core/src/plugin/provider/google-ai-plan.ts:27-28` (present in HEAD).

This is an upstream desktop-app OAuth client embedded in the provider plugin. Desktop clients are public clients under RFC 8252, and the source comment states the secret is not treated as confidential by Google. Nevertheless GitHub flags both the client ID and secret.

Owner options:

- **Option A — replace with a UMBA-owned client (recommended if the provider is to remain supported):**
  1. Create a Google Cloud project and an OAuth desktop client (or use Google's current device/loopback flow).
  2. Do not hardcode the new client secret in source. Load client ID/secret from build/runtime configuration or a provider-specific environment variable.
  3. Submit the updated plugin code in a separate PR, run the provider tests, and remove the old constants from HEAD.
  4. Delete/disable the old client in Google Cloud Console if it belongs to the project owner; if it belongs to upstream OpenCode, record that the owner cannot revoke it and explain the public-client status.
- **Option B — accept the upstream public client after verification:**
  1. Obtain written confirmation (link to Google documentation or provider response) that the client secret is non-secret for installed apps and cannot authorize access without user consent.
  2. Record the confirmation in the evidence table.
  3. Have the repository administrator resolve the alert with the reason "public client / not a secret" only if policy permits.

Do not simply delete the constants without providing a working configuration path, because that breaks Google AI Ultra sign-in.

## 4. Evidence table (fill after provider action)

| Alert | Action taken (revoked / rotated / verified non-secret) | Provider timestamp | Verified by (initials) | Verification method | GitHub alert resolved |
|---|---|---|---|---|---|
| #1 google_api_key | | | | | |
| #2 alibaba secret | | | | | |
| #3 alibaba key id | | | | | |
| #4 google oauth client id | | | | | |
| #5 google oauth client secret | | | | | |
| #6 alibaba secret | | | | | |

## 5. Git history cleanup (only after separate authorization)

Removing a value from HEAD does not remove it from Git history. History rewriting would change commit IDs on shared branches and requires coordinated force-push and branch protection adjustments. It is expressly out of Phase 7 scope. If approved later:

- Use a dedicated maintenance window and mirror backup.
- Rewrite only the affected paths with `git filter-repo` or an approved equivalent.
- Coordinate all open forks/PRs and update `git` SHAs in documentation.
- Never rewrite `main` without protecting against unreviewed force-pushes.
- Re-scan with GitHub secret scanning and `gitleaks` after the rewrite.

## 6. Verification commands after remediation

Run these read-only checks and attach only non-sensitive output:

```bash
gh api repos/ivonexauce/UMBA-CODE-V1/secret-scanning/alerts --paginate \
  --jq '.[] | [.number, .state, .secret_type, .validity, .publicly_leaked, .resolution] | @tsv'
```

Expected before remediation: all rows are `open`, `unknown`, `true`, blank resolution. Expected after verified provider remediation: alerts resolved with a non-empty resolution and the provider evidence table completed.

Also confirm no secret was accidentally added to the PR:

```bash
git diff origin/main...HEAD
```

and review the secret-scanning alerts for the PR head commit after push.
