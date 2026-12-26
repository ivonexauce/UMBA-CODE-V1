# UMBA CODE V1 BackAI Authentication

## Scope and boundary

UMBA CODE uses BackAI **only** for account registration, sign-in/authentication, identity resolution, and session lifecycle. The desktop application is the product; account access happens through the system browser against a gateway-hosted, UMBA-branded handoff page backed by BackAI's existing Better Auth customer-app session.

This integration is intentionally separate from:

- **Workspace cloud sync** (not implemented in V1; workspaces remain local gateway data).
- **Model-provider credentials** (provider settings/API keys live in the gateway provider store encrypted at rest and are never routed through BackAI identity endpoints by this flow).

### BackAI capability check and the compatibility adapter

BackAI (pinned `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`) provides Better Auth email/password sessions, OIDC/SAML SSO on its customer-app/dashboard, a runtime `GET /api/v1/auth/whoami` identity check, and `suite_operators` operator access control. It does **not** ship a native OAuth 2.0 Authorization Code + PKCE authorization-server endpoint for a desktop public client.

Because no such endpoints exist, they were **not invented**. Instead, the gateway implements the smallest compatible adapter/broker in `umba/gateway/src/desktop-auth.ts`:

- It relies only on existing BackAI surfaces: `/api/auth/*` (Better Auth sign-up/sign-in/session/sign-out, proxied by the gateway), runtime `/api/v1/auth/whoami`, and customer-app `/api/auth/get-session`.
- It implements the desktop-facing authorization-code + PKCE contract on the gateway origin (`${UMBA_PUBLIC_URL}/desktop-auth/*` and `/api/desktop-auth/*`).
- The desktop plugin speaks that contract directly; replacing the broker later with native BackAI endpoints would not change the product requirement.

## Components

| Component | Path | Responsibility |
| --- | --- | --- |
| Desktop account app half | `packages/desktop/plugins/umba-account/app.js` + `flow.js` + `auth.js` | One controller per app process; validates gateway URL, generates PKCE/state, opens system browser, polls, exchanges code, stores tokens in OS secure store (`Secrets`), refreshes/rotates, revokes and signs out. Publishes token-free snapshots over contract `umba-account`. |
| Desktop account window half | `packages/desktop/plugins/umba-account/init.js` + `locales/en.json` | Settings › UMBA Account UI and `account` command. Renders status, account label, gateway field (editable only while signed out and not busy), Sign In / Cancel / Refresh / Sign Out / Retry actions, alerts/notices, security note. Never receives tokens. |
| Gateway broker | `umba/gateway/src/desktop-auth.ts`, routes in `server.ts`, tables in `db.ts`, config in `config.ts`, BackAI helpers in `backai.ts` | Validates requests, hosts branded sign-in/callback pages, verifies BackAI browser session on approval, stores hashes/encrypted values, issues opaque bearer tokens, rotates refresh tokens, handles logout/revoke/sweep. |
| Gateway static/browser assets | `umba/gateway/console/{desktop-auth.css,desktop-auth.js}` | Branded sign-in/create-account page behavior (same-origin fetches, DOM text only) and callback verification display; strict CSP, no inline scripts. |
| BackAI (external, pinned) | `.umba/backai` (local clone) | Better Auth user/session store in Postgres, `whoami`, sign-out, profiles. |

## End-to-end journey

1. User opens **UMBA CODE Desktop** and chooses Settings › UMBA Account → **Sign in**.
2. The account plugin validates the configured gateway URL (`http://localhost:8088` default; HTTPS origins and local-development loopback accepted, malformed/credentialed URLs rejected) and generates a high-entropy `state` (16–256 chars from `[A-Za-z0-9._~-]`) plus a PKCE code verifier (43–128 chars) and S256 challenge (`base64url(sha256(verifier))`). If secure storage is unavailable, sign-in refuses to start.
3. The plugin opens the **system browser** at:
   `GET ${gateway}/desktop-auth/authorize?client_id=umba-code-desktop&redirect_uri=${gateway}/desktop-auth/callback&code_challenge=<S256>&code_challenge_method=S256&state=<state>`
4. The gateway validates client ID, registered redirect URI, `S256` method, 43-character challenge shape, and state shape; it persists a pending flow row (`desktop_auth_flows`) with TTL (default 600 s) and renders the branded page ("Sign in to UMBA CODE" / "Create account").
5. The user signs in or creates a new account through the page's same-origin calls to `/api/auth/sign-in/email` or `/api/auth/sign-up/email`, which the gateway proxies to BackAI customer-app Better Auth. Passwords are seen only by BackAI; the gateway relays the Better Auth session cookie on the gateway origin. If a BackAI session already exists, the page offers "Continue to UMBA CODE".
6. After BackAI sign-in succeeds, the page posts the state to `POST /api/desktop-auth/approve` (same-origin checked; rate-limited). The gateway strips operator cookies, calls BackAI runtime `whoami` to resolve `{tenantId, userId}`, calls customer-app `/api/auth/get-session` for optional display name/email, and:
   - marks the flow approved with tenant/user identity;
   - stores a one-time `umba_ac_` authorization code hash (SHA-256) and encrypted copy with a 120 s TTL;
   - stores the BackAI session cookie encrypted at rest in the flow/session;
   - returns a redirect to `/desktop-auth/callback?code=...&state=...`.
7. The browser lands on `/desktop-auth/callback`, which renders "Account verified" (or mismatch guidance) using only DOM text. The callback route does not exchange tokens itself.
8. Meanwhile the desktop plugin polls `GET /api/desktop-auth/poll?state=...` until approved (receives the one-time code), denied, expired, or consumed. Cancel/denial returns the desktop to signed out; polling stops after repeated gateway failures; dispose stops in-flight sign-in without storing tokens.
9. The desktop plugin calls `POST /api/desktop-auth/token` with `grant_type=authorization_code`, `code`, `code_verifier`, `client_id`, `redirect_uri`. The gateway validates client/redirect bindings, code hash in constant time, single-use `code_used_at`, expiry, and `S256(verifier) == stored challenge` in constant time. On success it creates `desktop_auth_sessions` and returns:
   - `access_token` prefixed `umba_at_` (opaque, 900 s default);
   - `refresh_token` prefixed `umba_rt_` (opaque, 30-day default `2592000` s);
   - `token_type: "Bearer"`, `expires_in`, `refresh_expires_in`, and sanitized `account {tenantId, userId, email?, name?}`.
   Only SHA-256 token hashes are stored (`desktop_auth_tokens`).
10. The desktop plugin validates token prefixes, account, and lifetime before storage, then writes the tokens to the OS secure credential store (`Secrets` service, keys `session.access_token` and `session.refresh_token`). If `Secrets.Available()` is false, sign-in refuses to start. If storing either token fails, it clears stored values and revokes the exchanged token remotely, then reports failure. Window-half snapshots contain only status, sanitized account, gateway URL, error/notice, `secretsAvailable`, and busy state — never token strings.
11. Signed-in state shows the account label. **Refresh** (manual or scheduled ahead of access expiry) calls `POST /api/desktop-auth/token` with `grant_type=refresh_token`; the gateway validates the refresh hash, checks that the encrypted BackAI session is still valid via `whoami` (matching tenant/user), rotates the pair (old refresh marked revoked/replaced), and returns new tokens. Reuse of an already-rotated refresh token revokes the whole session (`401 INVALID_GRANT`).
12. **Sign out** posts the refresh token/access token to `/api/desktop-auth/logout` (revokes the session/tokens and best-effort calls BackAI `/api/auth/sign-out` with the stored encrypted cookie), then clears OS secure storage locally even if the network call fails. `POST /api/desktop-auth/revoke` revokes a supplied token (or bearer) idempotently.
13. Gateway `/api/umba/*` accepts either the desktop `Authorization: Bearer <umba_at_...>` token or the browser session cookie. A valid bearer maps to the session's `{tenantId, userId}` and encrypted BackAI cookie for downstream model/entitlement calls. An **invalid bearer returns `401 INVALID_TOKEN` and never falls back to cookies**.

## Broker HTTP surface (gateway)

| Method & path | Auth | Behavior |
| --- | --- | --- |
| `GET /desktop-auth/authorize` | Public | Validate/store flow and render branded sign-in/create-account page; invalid input renders branded error page. |
| `GET /desktop-auth/callback` | Public | Render account-verified/callback page; requires matching code/state in browser script for "Account verified". |
| `POST /api/desktop-auth/approve` | BackAI browser session cookie | Same-origin check (`Origin` must equal `UMBA_PUBLIC_URL` when present); verify BackAI identity; mint one-time code; return `{redirect}`. Errors: `401 UNAUTHENTICATED`, `400 INVALID_AUTH_REQUEST`, `409` already completed. |
| `POST /api/desktop-auth/deny` | Public (same-origin) | Mark pending flow denied; poll returns `denied`. |
| `GET /api/desktop-auth/poll?state=` | Public | Returns `pending`, `approved` + code, `denied`, `expired`, or `consumed`. |
| `POST /api/desktop-auth/token` | Public client | `grant_type=authorization_code` or `refresh_token`; PKCE/binding/rotation checks; errors `400 INVALID_GRANT`, `401 INVALID_GRANT`, `400 UNSUPPORTED_GRANT_TYPE`. |
| `GET /api/desktop-auth/session` | Bearer access token | `{account, expiresAt, scope:"desktop"}`; invalid/expired → `401 INVALID_TOKEN`. |
| `POST /api/desktop-auth/revoke` | Token in body or bearer | Revokes the token's session; returns `{ok:true}` (idempotent for unknown tokens). |
| `POST /api/desktop-auth/logout` | Bearer or `refresh_token` body | Revokes session/tokens, best-effort BackAI sign-out, returns `{ok:true}`. |

Rate limiting: unauthenticated `/api/desktop-auth/*` routes share a fixed-window throttle of **240 requests per 60 s per client key** (`x-forwarded-for` first value, `cf-connecting-ip`, or `local`), returning `429 RATE_LIMITED`. The map is in-memory and per-process. `approve`/`deny` reject cross-origin `Origin` values. Responses use no-store cache headers; browser pages use the same strict CSP/security headers as the console (`default-src 'self'; script-src 'self'; style-src 'self'; ... frame-ancestors 'none'; base-uri 'none'; form-action 'self'`). HTML interpolations are escaped; the browser script uses `textContent`.

Periodic cleanup runs hourly (`setInterval(..., 3600_000)`, swept flows older than 24 h and revoked sessions older than 30 days).

## Configuration and defaults

| Variable | Default | Purpose |
| --- | --- | --- |
| `UMBA_PUBLIC_URL` | `http://localhost:8088` | Public gateway origin; used for redirect URI default, same-origin checks, Better Auth URL/trusted origins. Required HTTPS in `prod` profile. |
| `UMBA_DESKTOP_CLIENT_ID` | `umba-code-desktop` | Single registered public desktop client ID. |
| `UMBA_DESKTOP_REDIRECT_URI` | `${UMBA_PUBLIC_URL}/desktop-auth/callback` | Registered callback; must match exactly. |
| `UMBA_DESKTOP_ACCESS_TTL_SECONDS` | `900` | Access token lifetime. |
| `UMBA_DESKTOP_REFRESH_TTL_SECONDS` | `2592000` | Refresh token lifetime (30 days). |
| `UMBA_DESKTOP_FLOW_TTL_SECONDS` | `600` | Pending authorization flow lifetime. |
| `UMBA_DESKTOP_CODE_TTL_SECONDS` | `120` | One-time authorization code lifetime. |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | empty | Base64 32-byte key used by gateway `encryptSecret`/`decryptSecret` (AES-256-GCM) for stored provider keys, stored BackAI session cookies and code copies. If unset, a per-salt scrypt-derived key is used; production must set it. |

## Security properties verified

- **PKCE S256**: RFC 7636 test vector verified in gateway and plugin tests; plain `method` or invalid challenge rejected.
- **State binding**: flow state cannot be rebound to a different challenge/client/redirect; used/completed states rejected with `INVALID_AUTH_REQUEST`.
- **One-time code**: hash lookup + single-use update; replay rejected; expiry enforced (tests cover expiry/denial).
- **Secrets at rest**: code/session values encrypted; authorization/access/refresh token values stored only as SHA-256 hashes; gateway APIs never return refresh tokens except in the token response to the exchanging desktop client.
- **Token validation**: invalid bearer on `/api/umba/*` returns `401 INVALID_TOKEN` without cookie fallback (tested).
- **Rotation and reuse detection**: refresh rotates pair; old refresh reuse revokes session (`401`); failed BackAI session validation revokes session.
- **Failure handling**: network failure during restore leaves valid access session usable/unverified recovery path; revoked refresh clears credentials; storage failure fails closed with remote revoke; cancel/dispose does not persist tokens.
- **Token non-leakage**: published contract state/snapshots exclude token material (unit test); console `localStorage` stores only UI selection IDs.
- **BackAI separation**: operator console cookies are stripped by `sanitizeCookie` before `whoami`/customer-app calls; Better Auth cookie is sent only to BackAI services.

## Verification evidence

- Gateway unit tests: 58 tests total across 6 files (`umba/gateway/test`), of which **15** are in `desktop-auth.test.ts` (97 `expect()` calls), covering PKCE vector, bearer parsing, unknown client/callback/plain PKCE/state rejection, state rebinding, encrypted/hashed storage, denial/expiry, BackAI session requirement, access expiry/refresh rotation, session invalidated refresh failure, logout/revoke, branded/escaped no-inline-script pages, cross-origin approve rejection, input validation, and invalid-bearer no-fallback.
- Desktop account plugin tests: **32** tests in `umba/tests/desktop-account-plugin.test.ts` (PKCE, flow secrets fail-closed on weak random, gateway URL rules, authorize URL, token response validation, restore/keychain unavailable, refresh/network/rejected refresh, storage failure remote revoke, polling states, dispose, snapshots without tokens).
- Combined `cd umba && bun test`: **131 pass, 0 fail, 1750 expect() calls across 10 files**.
- Live gateway run from source (2026-12-18): test account sign-up in browser via `/desktop-auth/authorize` → redirect to `/desktop-auth/callback?code=...&state=...` showing "Account verified"; poll `approved` + code; wrong verifier `400 INVALID_GRANT`; correct exchange `200` with `expires_in 900`; code replay `400`; session info `200`; `/api/umba/me` with bearer `200`; invalid bearer `401 INVALID_TOKEN`; refresh rotation `200`; old refresh reuse `401`; logout `200`; session after logout `401`; wrong client `400`.
- UI evidence: `docs/evidence/v1-ui-audit/02-desktop-auth-sign-in.png`, `03-desktop-auth-create-account.png`, `04-desktop-auth-callback-verified.png`.

### Not verified

- Real macOS credential-store/OS keychain integration and interactive native sign-in clicks not exercised; plugin tests use injected `Secrets` doubles. The real Rune binary was built (`BUILD_RC=0`) and rendered offscreen fixture scenes (including settings with the UMBA Account entry) on macOS arm64, but system-browser launch/return click-through and OS secure-store dialogs were not executed. Windows/Linux builds unavailable on this host.
- Real BackAI SSO/OIDC/SAML, social login, email verification, password reset, MFA/2FA, or account deletion flows (email + password only in V1 tests).
- BackAI native OAuth/PKCE endpoints (none exist upstream).
- Independent penetration test, CSRF token testing beyond same-origin/header checks, TLS/reverse-proxy handling, or multi-replica rate-limit behavior.

## BackAI production-readiness assessment (authentication and session lifecycle)

Evidence reviewed from the pinned checkout: `.umba/backai/README.md`, `docs/auth.md`, `docs/product.md`, `docs/backup-restore.md`, `SECURITY.md`, `.env.example`, `docker-compose.prod.yml`.

**Current upstream status: Beta (README) / pre-alpha (project status and badge).** Upstream explicitly warns of rapid changes and rough edges. Strengths relevant to auth:

- Better Auth users/sessions in Postgres with shared auth tables across dashboard and customer-app; operator access gated by `suite_operators` allow-list; customer sign-up provisions tenant/membership/billing rows.
- Runtime multi-tenancy + Postgres row-level security; restricted `afstack_app` role vs superuser; `whoami` identity verification; cookies stripped of operator cookies between surfaces.
- Upstream docs recommend rotating `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, CORS origins, S3 keys, using a production sandbox adapter, and adding a WAF beyond the bundled rate limiter. Our `fetch-backai.sh` generates random auth/KMS/app-DB secrets; `deploy/compose.yaml` sets `AF_STACK_MODE=saas`, multi-tenancy and billing modules, internal-only ports, and drops runtime volumes/Docker socket.

Production gaps / blockers observed for V1:

1. **Not a stable auth platform yet**: Beta/pre-alpha status; API/SDK surface still moving (upstream README notes Go SDK is a stub, workload modules not auto-mounted, remote Python/TS job handlers not implemented).
2. **No native OAuth2/PKCE authorization server**: the gateway broker is required; there is no upstream standard client registration/consent/authorize/token/revoke surface for third-party/desktop clients.
3. **Default database superuser remains in the minimal stack**: pinned `docker-compose.yml` and `.env.example` use `afstack`/`afstack` (internal-only in our overlay, not rotated automatically). Upstream's `docker-compose.prod.yml` is a separate reference stack with external Postgres/S3/Caddy, not what our minimal profile runs.
4. **Backup/restore not executed here**: upstream provides `scripts/backup.sh`, tiered Postgres/storage/KMS backup guidance, but V1 only documented the procedure; losing the KMS key makes encrypted secrets unrecoverable.
5. **Operational hardening incomplete for production**: no gateway metrics/audit export; rate limiting is an in-memory gateway throttle for desktop-auth plus BackAI's bundled per-tenant limiter (no standard `X-RateLimit-*` headers, only `Retry-After` on 429); no WAF/TLS/reverse proxy executed; debug logging can expose bearer prefixes upstream; no external monitoring/alerting wired.
6. **Session lifecycle edge cases unverified end-to-end**: browser cookie logout/revocation tested; BackAI session expiry/revocation behavior under production DB/network failure, concurrent refresh across multiple desktop instances, clock skew, and account deletion/password reset flows were not exercised.

**Verdict**: BackAI-backed desktop authentication is functional and tested for V1 development/pilot use with the gateway broker and OS token storage fail-closed design. It is **not production-ready** without BackAI moving off pre-alpha, rotating/eliminating default DB credentials, setting real KMS/auth secrets and `UMBA_PROVIDER_ENCRYPTION_KEY`, executing and testing backup/restore, terminating TLS at a reviewed proxy, adding monitoring/audit/rate-limit controls, and completing an independent security review. If BackAI later adds native OAuth Authorization Code + PKCE endpoints, the gateway broker can be retired while keeping the desktop plugin protocol.
