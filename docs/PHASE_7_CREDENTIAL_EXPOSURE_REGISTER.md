# Phase 7 — Credential Exposure Register

Date: 2026-12-22 (UTC)
Repository: `ivonexauce/UMBA-CODE-V1` (public)
Branch reviewed: `feature/umba-code-website-production-readiness` (base `main` plus production-hardening and website history)

No credential value appears in this document. Only alert identifiers, secret types, file paths, line numbers, commit SHAs, API states and remediation actions are recorded.

---

## 1. Current GitHub secret-scanning alerts

Re-read from the GitHub API on 2026-12-22. All six alerts returned:

- `state`: `open`
- `validity`: `unknown`
- `publicly_leaked`: `true`
- `resolution`: `null`

| Alert | Type | Provider | Location in historical commit | First commit | Present in current HEAD? | Current API state |
|---|---|---|---|---|---|---|
| #1 | `google_api_key` | Google AI | `packages/http-recorder/test/record-replay.test.ts:122` | `5bb7b2344071865886b5a0a1bb19426cc6d753c8` | No — file removed from current product tree | open / unknown / publicly leaked / unresolved |
| #2 | `alibaba_cloud_access_key_secret` | Alibaba Cloud | `packages/web/src/content/docs/de/config.mdx:656` | `db52b1821da30426b75f17287e3a800cabd5161d` | No — `packages/web` removed | open / unknown / publicly leaked / unresolved |
| #3 | `alibaba_cloud_access_key_id` | Alibaba Cloud | `packages/ai/test/fixtures/recordings/alibaba-images/generates-wan-images.json:29` | `861a2cf479b5e9fe897f5a032454c9f79e090769` | Redacted in HEAD on 2026-12-22; still in history | open / unknown / publicly leaked / unresolved |
| #4 | `google_oauth_client_id` | Google OAuth | `packages/core/src/plugin/provider/google-ai-plan.ts:27` | `3df2df71600cfc0ed64ffbd9fca06e710debc066` | Yes | open / unknown / publicly leaked / unresolved |
| #5 | `google_oauth_client_secret` | Google OAuth | `packages/core/src/plugin/provider/google-ai-plan.ts:28` | `3df2df71600cfc0ed64ffbd9fca06e710debc066` | Yes | open / unknown / publicly leaked / unresolved |
| #6 | `alibaba_cloud_access_key_secret` | Alibaba Cloud | `packages/ai/test/provider-error.test.ts:368` | `84447dc6366b6dce523b27f3176fdf6747abbc56` | Redacted in HEAD on 2026-12-22; still in history | open / unknown / publicly leaked / unresolved |

The latest API read was made before the implementation branch was pushed. GitHub's alert state is tied to the base repository and can only be changed by a user or administrator after verified revocation/rotation.

## 2. Actions taken in Phase 7

These are repository-side containment actions only. They do **not** revoke, rotate or verify any credential and do **not** resolve any alert.

1. **Alert #3 — test fixture redaction.** In `packages/ai/test/fixtures/recordings/alibaba-images/generates-wan-images.json`, the historical signed OSS image URLs were replaced with `REDACTED_ACCESS_KEY_ID` and `REDACTED_SIGNATURE`. The file remains valid JSON. The Rust replay test only asserts that the image source is an `https://` URL, so the fixture semantics are preserved. The signed URLs were recorded 2026-10-23 and expired shortly afterwards, but the access-key ID remains in Git history.
2. **Alert #6 — test string redaction.** In `packages/ai/test/provider-error.test.ts`, the long request-id-like token in a synthetic error message was replaced with `req_test_000000`. The test only classifies the failure type and retryability; it does not depend on the token value. The token was flagged by the scanner as an Alibaba access-key secret pattern. It remains in history.
3. **Alerts #4 and #5 — left functional.** `packages/core/src/plugin/provider/google-ai-plan.ts` uses a Google desktop OAuth client ID and secret constant for the Google AI Ultra sign-in flow. The source comment notes Google's allowlisted Desktop-app client model (RFC 8252). The values are not a UMBA-owned secret and were not created by this project. Removing them would break the provider's OAuth flow, and replacing them requires a Google Cloud project and new client credentials. They therefore remain in HEAD and in history; the owner must decide whether to rotate/replace the client or confirm with Google that revoking it is unnecessary. No revocation evidence exists.
4. **Alerts #1 and #2** are absent from the current HEAD but remain reachable in Git history on multiple branches. History was not rewritten.

## 3. Remediation status

| Alert | Detected | Contained in HEAD | Revoked at provider | Rotated | Verified inactive | Alert resolved |
|---|---|---|---|---|---|---|
| #1 | Yes | Removed from tree | No evidence | No evidence | No | No |
| #2 | Yes | Removed from tree | No evidence | No evidence | No | No |
| #3 | Yes | Redacted in HEAD | No evidence | No evidence | No | No |
| #4 | Yes | No (functional OAuth client) | No evidence | No evidence | No | No |
| #5 | Yes | No (functional OAuth client) | No evidence | No evidence | No | No |
| #6 | Yes | Redacted in HEAD | No evidence | No evidence | No | No |

**No credential is classified as remediated.** All six alerts are open with unknown validity. Historical exposure remains in Git history on `main`, `production-hardening`, `desktop-first`, and other branches.

## 4. Mandatory merge gate

The Phase 7 merge gate requires that every active or potentially active exposed credential be revoked or rotated and verified. That condition is not met. Consequently:

- The implementation branch may be pushed and a pull request opened for review.
- The pull request **must not be merged** while this register remains in this state.
- Alerts must not be marked resolved in GitHub until the corresponding provider action and verification are evidenced by the owner.
- Git history rewriting, if chosen, requires separate coordinated authorization because it requires force-pushing shared branches.

## 5. Related documents

- `docs/PHASE_7_CREDENTIAL_REMEDIATION_GUIDE.md` — owner procedures and evidence template.
- `docs/PHASE_6_CREDENTIAL_REMEDIATION_PLAN.md` — prior-phase remediation plan.
- `docs/SECRET_SCANNING_REMEDIATION_PLAN.md` — historical scanning plan.
- `docs/PHASE_7_FINAL_RELEASE_READINESS_REPORT.md` — gate decision.
