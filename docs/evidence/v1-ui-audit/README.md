# UMBA CODE V1 UI Audit Evidence

These screenshots were captured in the in-app browser against the **gateway running from source** during the V1 desktop-first iteration on **2026-12-18**. The gateway was launched from `umba/gateway` on `127.0.0.1:8088` with:

```text
BACKAI_RUNTIME_URL=http://127.0.0.1:8080
BACKAI_CUSTOMER_APP_URL=http://127.0.0.1:34000
UMBA_PUBLIC_URL=http://127.0.0.1:8088
UMBA_HOST=127.0.0.1
UMBA_PORT=8088
```

BackAI's minimal local stack (`backai-runtime-1` on 8080, `backai-customer-app-1` on 34000, `backai-postgres-1` on 5433) and the deterministic mock LLM (`umba/dev/mock-llm.ts` on 4320) were running. `GET /api/umba/health` returned `{"status":"ok","backai":true}`.

All captures are viewport screenshots at **1600×1200**, RGB PNG, saved 2026-12-18 08:25 (local session time). `fullPage` captures were deliberately not used: the in-app browser duplicated page content while stitching long captures, which would have misrepresented the UI.

## Screenshot index

| File | Route | Viewport | Observed state |
| --- | --- | --- | --- |
| [`01-console-sign-in.png`](01-console-sign-in.png) | `http://127.0.0.1:8088/` | 1600×1200 | UMBA CODE Console sign-in card on the navy/gold dark palette, with self-hosted logo, sign-in/create-account tabs and no browser console errors. |
| [`02-desktop-auth-sign-in.png`](02-desktop-auth-sign-in.png) | `http://127.0.0.1:8088/desktop-auth/authorize?client_id=umba-code-desktop&redirect_uri=...&code_challenge=...&code_challenge_method=S256&state=...` | 1600×1200 | Branded "Sign in · UMBA CODE" gateway-hosted browser handoff page with the UMBA Consulting Engineers brand header, BackAI account form, PKCE/state/keychain footer and separate-provider-credentials note. |
| [`03-desktop-auth-create-account.png`](03-desktop-auth-create-account.png) | Same authorize URL, "Create account" tab selected | 1600×1200 | Create-account tab with Name, Email and Password fields and the "Create account & continue" action. |
| [`04-desktop-auth-callback-verified.png`](04-desktop-auth-callback-verified.png) | `http://127.0.0.1:8088/desktop-auth/callback?code=...&state=...` | 1600×1200 | "Account verified" callback page with the check mark and "Return to the UMBA CODE desktop app to finish signing in" message. |

## Live browser sign-up and API verification

A disposable audit account (`ui-audit-1797562458@umba.test`) was used for this flow. The flow data (state, PKCE verifier, test credentials) was kept outside the repository in the session temporary directory and is not committed.

1. Submitted the Create account form on `/desktop-auth/authorize?...`.
2. BackAI Better Auth created the account and session through the gateway's `/api/auth/*` proxy; the browser was redirected to `/desktop-auth/callback?code=...&state=...`.
3. The callback page rendered **Account verified** (`04-desktop-auth-callback-verified.png`).
4. Desktop-auth API checks against the same gateway:
   - `GET /api/desktop-auth/poll?state=...` → `approved` with one-time code.
   - `POST /api/desktop-auth/token` with `grant_type=authorization_code` and a **wrong** `code_verifier` → `400 INVALID_GRANT`.
   - Same exchange with the correct verifier → `200`, `token_type: "Bearer"`, `expires_in: 900`, refresh token and account email.
   - Replaying the same authorization code → `400`.
   - `GET /api/desktop-auth/session` with the access token → `200` with `account`, `expiresAt`, `scope`.
   - `GET /api/umba/me` with `Authorization: Bearer <access_token>` → `200`.
   - `GET /api/umba/me` with an invalid bearer token → `401 INVALID_TOKEN` (no cookie fallback).
   - `POST /api/desktop-auth/token` with `grant_type=refresh_token` → `200` with a rotated token pair.
   - Reusing the previous refresh token → `401 INVALID_GRANT` (reuse detected; session revoked).
   - `POST /api/desktop-auth/logout` → `200`; subsequent session lookup → `401`.
   - Token exchange with the wrong `client_id` → `400`.
5. All browser tabs used for the audit were closed.

## Scope limitation: native desktop UI

The native OpenCode Desktop (Rune) window could not be built, launched or screenshotted on this host: the Rust/Rune dependency fetch/build is blocked in this environment (no prebuilt web bundle, no `pwsh`, constrained host). The screenshots therefore cover the gateway-served browser surfaces that the desktop account journey opens in the system browser plus the UMBA Console sign-in page. Desktop account/settings and lifecycle plugin UI are implemented under `packages/desktop/plugins/` and covered by static/unit tests and desktop guardrails, but their native rendering is **not** visually verified. No Windows, Linux or macOS desktop installer or OS keychain surface is claimed as screenshot-verified here.

See [`../../V1_DESKTOP_UI_REPORT.md`](../../V1_DESKTOP_UI_REPORT.md) and [`../../V1_BACKAI_AUTHENTICATION.md`](../../V1_BACKAI_AUTHENTICATION.md) for the full analysis.
