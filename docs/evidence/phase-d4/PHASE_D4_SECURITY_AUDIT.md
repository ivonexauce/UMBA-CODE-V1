# Phase D4 — Security Audit

## Workstream A — Six Previously Reported Exposed GitHub Credentials

**Status: BLOCKED (owner-authorized remediation required)**

### Investigation Performed (no values printed)
- `gh` CLI is not installed and no GitHub API authentication is available on this host, so live secret-scanning alert metadata could not be retrieved.
- `git log --all -S "ghp_"` → 8 commits; `git log --all -S "github_pat_"` → 9 commits, spanning upstream history and the UMBA branding commit `84447dc636`.
- `git grep` at HEAD for `ghp_`, `github_pat_`, `AKIA`, and `sk-` patterns → 5 files:
  - `packages/ai-rs/crates/opencode-ai/src/auth/aws_sigv4.rs` (`AKIA...` test/example constant)
  - `packages/ai/test/provider/bedrock-converse.test.ts`, `bedrock-mantle.test.ts` (`AKIA...` fixtures)
  - `packages/http-recorder/test/http.test.ts`, `redaction.test.ts` (`sk-...` redaction fixtures)
- Historical `github_pat_` occurrences in `391eb5f530` correspond to Export Logs secret-redaction regex patterns; `1743d1a24e` removed the upstream GitHub Action. Removed/sanitized lines in `84447dc636` carried no literal token additions.

### Credential Types and Locations
The six alerts are GitHub secret-scanning alerts reported in prior Phase D reports; exact token IDs, types, and commit SHAs require the owner's GitHub Security view (`Security → Secret scanning`) or an authorized `gh api /repos/ivonexauce/UMBA-CODE-V1/secret-scanning/alerts`. Historical pattern matches are consistent with **GitHub classic PAT (`ghp_`)** and **fine-grained PAT (`github_pat_`)** classes.

### Precise Remediation Checklist (AUTHORIZATION REQUIRED)
1. Owner opens GitHub Security → Secret scanning alerts for `ivonexauce/UMBA-CODE-V1` and records all 6 alert IDs, token types, authors, and commit SHAs.
2. For each alert: determine whether the token belongs to the owner/org; **revoke immediately** in GitHub Settings → Developer settings → Personal access tokens (classic / fine-grained), or org token policy.
3. Re-issue least-privilege replacement tokens only where needed, storing them exclusively in a secret manager (never in repo, `.env`, scripts, or CI logs).
4. Audit GitHub audit log / CloudTrail / provider logs for use of the exposed tokens during their exposure window.
5. If the alert commits are reachable from any public branch/tag, note that revocation—not history rewriting—is the primary control; history rewriting requires separate owner approval and coordination with all collaborators and worktrees.
6. Close alerts only after owner-confirmed revocation and usage review.
7. Enable GitHub secret scanning push protection and secret scanning for the repository (owner action).

**Do not assume the alerts are harmless because they are old.** No rotation, revocation, or GitHub settings changes were performed.

## Workstream B — Application Security Audit

| Area | Finding | Status |
|------|---------|--------|
| Gateway auth | Strict `Bearer` parsing; invalid bearer returns `401 INVALID_TOKEN` without cookie fallback; PKCE S256 desktop-auth broker with state binding, hashed/encrypted one-time codes, refresh rotation and reuse revocation | PASS (automated) |
| Guest mode | Local-first welcome; no UMBA Account required; `opencode` provider uses `apiKey: "public"` for free models; no gateway/pairing dependency | PASS |
| UMBA Account plugin | Fail-closed OS `Secrets` store; token prefix/account/lifetime validation; rollback + remote revoke on storage failure; token-free snapshots; HTTPS-or-loopback gateway URL validation | PASS (automated) / NOT TESTED (live OS keychain & production BackAI) |
| Provider credentials at rest | Gateway `enc:v1:` AES-256-GCM with per-record HKDF-SHA256 from required 32-byte `UMBA_PROVIDER_ENCRYPTION_KEY`; masked API responses; production fails closed without key | PASS (unit) / BLOCKED (production key manager) |
| Desktop engine credentials | Shared CLI daemon stores lease credential in local `service.json` (mode protected by user profile); no tokens in UI or project files | PASS (local) |
| Secret redaction | `packages/desktop/apps/desktop/src/workspace/system/export_logs/redact/secrets.rs` and gateway redaction tests | PASS (unit) |
| CORS / proxy | Trusted-proxy rate limiting and origin validation in `umba/gateway/src/ratelimit.ts` / `http.ts` | PASS (unit) / NOT TESTED (production reverse proxy) |
| Database role | Restricted runtime role with RLS in prod compose; pinned BackAI dev superuser password `afstack` documented in `KNOWN_LIMITATIONS.md` | FAIL for production until overridden |
| Terminal / command execution | Agent tools are session-scoped and workspace-aware; integrated terminal runs local shell in the project directory | PASS (functional) / NOT TESTED (sandbox hardening) |
| Browser panel | CEF sidecar with no-browser WebSocket upgrade guard on Drive endpoint; browser trust separate from native | PASS (functional) |
| Dependency vulnerabilities | No `bun audit`/SCA run in this phase (no network advisory verification) | NOT TESTED |

## Critical Application Security Findings
1. **BLOCKED** — Six GitHub PAT secret-scanning alerts require owner revocation/rotation.
2. **FAIL (production config, not local app)** — Pinned BackAI development Postgres superuser credentials and localhost trusted origins must be overridden before any production deployment (`docs/PRODUCTION_READINESS_REPORT.md`).
3. **NOT TESTED** — Live production OAuth/keychain handoff, SCA dependency audit, penetration test. No security certification is claimed.
