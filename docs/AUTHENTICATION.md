# Authentication

UMBA CODE has two authenticated surfaces sharing one BackAI Better Auth identity: the
desktop app (**UMBA Account** broker flow) and the retained web console (Better Auth cookie).
See [`V1_BACKAI_AUTHENTICATION.md`](V1_BACKAI_AUTHENTICATION.md) for the full design,
endpoints, and verification evidence.

## Desktop account flow (browser handoff, PKCE S256)

1. `umba-account` plugin generates a PKCE verifier/challenge and state, opens the gateway
   `/desktop-auth/authorize?client_id=umba-code-desktop&redirect_uri=<gateway>/desktop-auth/callback&state=...&code_challenge=...&code_challenge_method=S256`.
2. The user signs in or creates an account on the gateway-hosted page (backed by BackAI
   Better Auth). The gateway verifies the session with BackAI `whoami`; `POST /api/desktop-auth/approve`
   requires an exact `Origin` equal to `UMBA_PUBLIC_URL`, and is rate-limited.
3. Gateway redirects to `/desktop-auth/callback?code=...&state=...`, which shows a confirmation
   page. The desktop polls `/api/desktop-auth/flow?...`, receives a one-time `umba_ac_...` code
   (120 s default), and exchanges it at `POST /api/desktop-auth/token` with the PKCE verifier.
4. Gateway returns an access token `umba_at_...` (900 s default), refresh token `umba_rt_...`
   (30 days default), and account info. Tokens are stored hashed (SHA-256) server-side and
   stored in the OS secure credential store by the desktop plugin. Only the encrypted BackAI
   session cookie is retained by the gateway (`encryptSecret`).
5. Access tokens authenticate `Authorization: Bearer <token>` on `/api/umba/*`. Invalid/expired
   bearers return `401 INVALID_TOKEN` and never fall back to cookies. Refresh rotates the token
   pair; reuse of a rotated token revokes the session. Logout revokes locally and signs out
   BackAI best-effort.

## Web console authentication

- Sign-up/sign-in/sign-out relay to BackAI under `/api/auth/*` (header allowlist, manual redirect,
  body size cap, 20 s timeout). The gateway never sees passwords.
- Every `/api/umba/*` request without a bearer uses the sanitized cookie and is verified with
  BackAI `whoami`. Missing/invalid → `401 UNAUTHENTICATED`; backend outage → `503 SAAS_UNAVAILABLE`.
- **CSRF/origin enforcement (Phase 4 hardening)**: every cookie-authenticated state-changing
  request (non-GET/HEAD) to `/api/auth/*` and `/api/umba/*` must carry an `Origin` header
  exactly equal to `UMBA_PUBLIC_URL`; missing or cross-origin values return `403 ORIGIN_NOT_ALLOWED`.
  Bearer-authenticated requests are exempt. Covered by regression tests in
  `umba/gateway/test/security.test.ts` (including missing Origin, cross-origin, and valid same-origin).

## Gateway abuse controls and observability

- Fixed-window, process-local rate limits protect desktop-auth (`240/min`), `/api/auth/*`
  (`120/min`), and `/api/umba/*` per client IP and per tenant (`600/min`) with `429 RATE_LIMITED`
  and `Retry-After` / `x-ratelimit-*` headers. Client IPs honour forwarded headers only when
  `UMBA_TRUST_PROXY=true`. Not distributed; keep one gateway replica or use an edge limiter.
- `GET /healthz` is liveness and `GET /readyz` is BackAI readiness (`/api/umba/health` remains the
  Compose healthcheck). `GET /metrics` exposes Prometheus counters only to loopback or requests
  bearing `UMBA_METRICS_TOKEN`.
- Audit log (`UMBA_AUDIT_LOG`, default `<UMBA_DATA_DIR>/audit.jsonl`, mode `0600`, 10 MiB
  rotation) records mutations, auth failures, desktop-auth authorization reads, and denials with
  secret keys redacted and query strings stripped.
- Tests: `umba/gateway/test/hardening.test.ts` covers limiters, headers, audit redaction/mode,
  metrics access, health/readiness, usage/meter reporting, backup/verify/restore/tamper, and
  workspace isolation.

## Configuration

Key environment variables (see [`API_GATEWAY.md`](API_GATEWAY.md) and `umba/gateway/src/config.ts`):

- `UMBA_PUBLIC_URL` — exact public origin; must be `https://` in production.
- `UMBA_ENV=production` — fail-closed validation.
- `UMBA_PROVIDER_ENCRYPTION_KEY` — base64 32-byte key; required in production.
- `UMBA_DESKTOP_ACCESS_TTL_SECONDS` (900), `UMBA_DESKTOP_REFRESH_TTL_SECONDS` (2592000),
  `UMBA_DESKTOP_CODE_TTL_SECONDS` (120), `UMBA_DESKTOP_FLOW_TTL_SECONDS` (600).
- `UMBA_TRUST_PROXY` (default false) — only trust right-most `x-forwarded-for` / `cf-connecting-ip`
  behind a trusted proxy.
- `UMBA_API_RATE_LIMIT_PER_MINUTE` (600), `UMBA_AUTH_RATE_LIMIT_PER_MINUTE` (120),
  `UMBA_DESKTOP_AUTH_RATE_LIMIT_PER_MINUTE` (240), `UMBA_AUDIT_LOG`, and `UMBA_METRICS_TOKEN`
  (minimum 16 characters; loopback-only when unset).

## Unverified areas

OAuth/social login, SSO/OIDC/SAML, 2FA/MFA, email verification, password reset, live Stripe
billing/entitlements, real provider keys and interactive OS keychain dialogs have not been
exercised end-to-end against a deployed production stack. Interactive sign-in against a deployed
production gateway is blocked on deploying BackAI + gateway with real credentials; local gateway
and BackAI test-harness runs are not a production deployment. There is no publicly deployed UMBA
Gateway or BackAI origin yet, so no production auth endpoint exists to connect the desktop client to.
