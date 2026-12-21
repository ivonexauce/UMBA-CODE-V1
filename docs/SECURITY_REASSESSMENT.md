# Security Reassessment — Phase 2 Production Hardening

**Date:** 2026-12-20
**Scope:** desktop shell permission enforcement, external directory access, CSRF, encrypted
SQLite credentials, desktop auth/token storage, gateway authorization, workspace isolation, and
update signature verification.

This is an **internal, evidence-backed reassessment** by the implementation agent. It is not an
independent audit or penetration test. Independent testing remains **NOT IMPLEMENTED** and is
tracked in [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md).

## Summary matrix

| Area | Classification | Implemented control | Regression / verification evidence | Residual risk |
| --- | --- | --- | --- | --- |
| Shell permission enforcement | **PASS** (default-deny) | Default agent rules require approval for `shell` and `external_directory` after the catch-all allow rule; explicit user/agent overrides still apply. | `packages/core/test/permission.test.ts` (default policy resolves shell/external_directory to `ask`, reads `allow`); `packages/core/test/tool-shell.test.ts` (default build agent prompts before shell; denied command does not run; `packages/core` audit 280 pass, 7 skip). | An explicit user rule can still allow shell/commands. No approval prompt was exercised interactively through the native desktop UI. |
| External directory access | **PASS** (approval required) | Default `external_directory` rules ask; shell path resolution covers redirects, substitutions, symlink operands, and continuation operands in core tests. | `packages/core/test/permission.test.ts`, `packages/core/test/tool-shell.test.ts` (rejection stops execution before workspace marker write; symlink/continued operand resolution; external-directory deny). Gateway file API also applies lexical `safeRelativePath`. | Gateway does not resolve symlinks itself; engine symlink escape outside the workspace was not penetration-tested. Non-Linux/non-root engines share the gateway UID. |
| CSRF on cookie mutations | **PASS** (origin enforcement) | All non-GET/HEAD cookie-authenticated requests to `/api/auth/*` and `/api/umba/*` require `Origin === UMBA_PUBLIC_URL`; missing/cross-origin returns `403 ORIGIN_NOT_ALLOWED`. Desktop-auth approve/deny require the same exact origin. Bearer-authenticated requests are exempt and invalid bearers never fall back to cookies. | `umba/gateway/test/security.test.ts` (same-origin mutation accepted; missing/cross-origin rejected; invalid bearer no fallback), `umba/gateway/test/desktop-auth.test.ts` (cross-origin approve rejected), `umba/gateway/test/hardening.test.ts`. | No per-session anti-CSRF token; relies on browser Origin enforcement plus strict cookies and same-origin policy. Not independently penetrated. |
| Encrypted SQLite credentials | **PASS** (at rest) | Workspace `engine_key` / `engine_password` stored as `enc:v1:` AES-256-GCM with per-record HKDF-SHA256 from required 32-byte `UMBA_PROVIDER_ENCRYPTION_KEY`; provider API keys in `settings_enc` encrypted and masked in responses; legacy plaintext rows migrate idempotently at startup; production fails closed without a valid key. | `umba/gateway/test/security.test.ts` (raw DB ciphertext, no plaintext, round-trip, legacy migration, API non-leak, tamper/wrong key, dev mode-0600 key file), `umba/gateway/test/hardening.test.ts` (backup excludes `.encryption-key` and detects tamper). | No automated key rotation; losing the key makes stored settings/credentials unreadable; backups intentionally omit the key file and require separate secret-manager storage. |
| Desktop auth & token storage | **PASS** (automated flows) / **BLOCKED** (production endpoint) | PKCE S256 with RFC 7636 vector, state binding, one-time codes hashed+encrypted, access/refresh tokens stored only as SHA-256 hashes, refresh rotation with reuse revocation, BackAI session verification on approve and refresh, encrypted cookie at rest, fail-closed OS credential-store plugin with rollback/remote revoke. | `umba/gateway/test/desktop-auth.test.ts` (15 tests: PKCE, binding, one-time code, denial/expiry, rotation, reuse revocation, logout, cross-origin, input validation, invalid bearer), `umba/tests/desktop-account-plugin.test.ts` (32 tests: fail-closed storage, token validation, snapshots free of secrets, polling, remote revoke), `umba/gateway/test/hardening.test.ts`. | No deployed production BackAI/gateway endpoint, no real browser handoff to a production account, no interactive OS keychain dialog; OAuth/social, SSO/OIDC/SAML, MFA, email verification and password reset untested end-to-end. |
| Gateway authorization | **PASS** (implemented checks) | `/api/umba/*` verifies bearer or BackAI `whoami` cookie on every request; tenant-scoped workspace/project loads return 404 for cross-tenant IDs; sessions verified inside project directory; model IDs restricted to BackAI catalog; provider CRUD tenant/workspace scoped with encrypted secrets; API key proxy limited to UUID ids and `llm:read`/`llm:write`. | `umba/gateway/test/security.test.ts`, `desktop-auth.test.ts`, `http.test.ts`, `providers.test.ts`, `hardening.test.ts`, plus prior local end-to-end gateway evidence in `docs/V1_SECURITY_REPORT.md` (not rerun in this phase). | Single-instance SQLite; no organization/RBAC/member endpoints; `UMBA_TRUST_PROXY` must stay false unless an actual trusted proxy overwrites client headers; no deployed TLS reverse proxy. |
| Workspace isolation | **PARTIAL** | One engine per workspace on loopback random port with random Basic Auth password and workspace-scoped config; on Linux root containers each workspace gets a unique unprivileged UID via `setpriv` and 0700 directories; gateway image has no Docker socket/CLI; Compose/K8s read-only root and dropped capabilities. | Compose/Helm invariants in `umba/tests/desktop-deploy.test.ts` / `desktop-deploy-phase3.test.ts`; workspace credential/isolation tests in `umba/gateway/test/security.test.ts` and `hardening.test.ts`; prior D/K8s probe evidence in `docs/V1_SECURITY_REPORT.md`. No live container was run in this phase (Docker daemon unavailable). | Symlink escape at engine level not tested; non-Linux/non-root runs share UID; no per-workspace CPU/memory/PID limits in Compose; no multi-replica isolation. |
| Update signature verification | **PARTIAL** | Updater rejects upstream hosts, requires Ed25519 signature mode with pinned public keys, enforces monotonic sequence, fails closed/disabled when compile-time feed/keys are absent. Release workflow hashes artifacts, signs a release manifest with Ed25519 when `UMBA_UPDATE_SIGNING_KEY` exists, and blocks draft publication unless signed macOS output or explicit `publish_unsigned` is present. | `cd umba/tests/updater-trust && cargo test` (5 tests: valid signature, tamper, disabled mode, downgrade/equivocation); `umba/tests/desktop-branding.test.ts` (fail-closed updater config); `umba/tests/desktop-release-pipeline.test.ts` (5 tests: manifest template, signing script, workflow secretless build and protected signing job, publish gate). | No production `UMBA_UPDATE_SIGNING_KEY`, public key/feed URL, Developer ID certificate/notary secrets, or Windows Authenticode signing; `sign-macos` job has not run; local macOS artifacts are ad-hoc dev builds. Production auto-updates remain disabled. |

## Gateway hardening added in Phase 2

- **Abuse controls:** Fixed-window per-client/per-tenant limits for desktop-auth, auth proxy, and
  authenticated API, with `Retry-After` and `x-ratelimit-*` headers
  (`umba/gateway/src/ratelimit.ts`). Process-local only; a single replica or edge limiter is
  required.
- **Audit log:** append-only JSONL (`umba/gateway/src/audit.ts`), mode 0600, 10 MiB rotation,
  records mutations/auth failures/denials, redacts secret keys, strips query strings and control
  characters.
- **Observability:** Prometheus text `/metrics` gated by `UMBA_METRICS_TOKEN` or loopback
  (`umba/gateway/src/metrics.ts`), `/healthz` liveness, `/readyz` BackAI readiness.
- **Usage and billing:** local `gateway_usage_events` ledger (90-day retention) plus real BackAI
  `/api/v1/billing/meters` proxy on `GET /api/umba/usage`; never fabricates meters when BackAI is
  unavailable.
- **Backup/restore:** `umba/gateway/src/backup.ts` creates a consistent SQLite `VACUUM INTO`
  snapshot plus workspaces/audit log and SHA-256 manifest, verifies integrity/tamper, refuses path
  traversal, and restores only to an empty or explicitly `--force` target. It deliberately excludes
  `.encryption-key`; store `UMBA_PROVIDER_ENCRYPTION_KEY` separately.
- **Deployment wiring:** Compose, `.env.example`, Kubernetes manifest, Helm values/configmap and
  probes updated for the new settings and `/readyz`/`/healthz`.

## Verification commands and results

| Command | Result |
| --- | --- |
| `cd umba && bun test` | **PASS** — 162 pass, 0 fail, 14 files (60 in `umba/gateway`) |
| `cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts` | **PASS** — 280 pass, 7 skip, 0 fail |
| `cd packages/desktop && bash scripts/guardrails.sh` | **PASS** — 14/14 |
| `cd umba/tests/updater-trust && cargo test` | **PASS** — 5 tests |
| `cd umba && bun test tests/desktop-release-pipeline.test.ts` | **PASS** — 5 tests |
| `cd umba && bun test tests/desktop-deploy-phase3.test.ts` | **PASS** — 4 tests (requires pinned BackAI checkout) |
| `cd umba/gateway && bunx oxlint src test` | **PASS** — no diagnostics |

Evidence logs and CI/artifact validation are in `docs/evidence/production-hardening/` and
[`PRODUCTION_READINESS_REPORT.md`](PRODUCTION_READINESS_REPORT.md). Signing and environment
provisioning gates are in
[`RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`](RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md);
production deployment, backups, monitoring and rollback are in
[`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](PRODUCTION_DEPLOYMENT_RUNBOOK.md). Independent penetration
testing remains **NOT IMPLEMENTED** (see [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md)).

## Release-blocking security items

1. **No independent penetration test** — schedule an external test using
   [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md); do not publish a production release claiming secure
   status before it is completed and findings are remediated.
2. **No production signing credentials/trust root** — Apple Developer ID/notary, Windows
   Authenticode, and `UMBA_UPDATE_SIGNING_KEY`/feed keys are absent; local installers are ad-hoc
   and unsigned.
3. **No deployed production gateway/TLS/reverse proxy** — HTTPS termination, WAF/edge rate
   limiting, monitoring/alert shipping and backup/restore drills have not been run on real
   infrastructure.
4. **Workspace isolation caveats** — engine-level symlink escape is untested; non-Linux/non-root
   deployments lack per-workspace UID separation; no container resource limits in Compose.
5. **BackAI upstream maturity** — pinned commit is Beta/pre-alpha and the pinned compose still
   defines a default Postgres superuser that must be overridden/managed.
6. **Unverified auth modes** — social OAuth, OIDC/SAML SSO, 2FA/MFA, email verification, password
   reset, live Stripe entitlements, and interactive OS keychain prompts were not exercised
   end-to-end.
