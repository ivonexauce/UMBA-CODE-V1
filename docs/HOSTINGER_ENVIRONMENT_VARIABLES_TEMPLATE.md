# Hostinger Environment Variables Template — UMBA CODE Website

Target: `https://code.umbaconsulting.com`
Configuration location: Hostinger hPanel → Web App → Environment variables (never commit a populated `.env`).

Use this as a template only. Values shown are examples/placeholders; do not copy real secrets into Git, reports, tickets, chat, or logs.

## 1. Website process (`services/website/server.mjs`)

| Variable | Required | Example / default | Purpose | Notes |
|---|---|---|---|---|
| `PORT` | Usually set by Hostinger | `4173` | TCP port the Node server listens on | Hostinger injects the public-facing port at runtime; only override if the platform instructs you to. Server default is `4173`. |
| `HOST` | Usually set by Hostinger | `0.0.0.0` | Bind address | Server default is `0.0.0.0`. Do not restrict to `127.0.0.1` on Hostinger unless the platform proxies locally. |
| `NODE_ENV` | Recommended | `production` | Standard Node mode | Does not affect static serving; useful for platform logs. |
| `UMBA_DIST_DIR` | No | `dist` (relative to `services/website`) | Absolute/relative path to prerendered build | Leave unset when entry is `services/website/server.mjs` and committed `dist/` is beside it. Set only if Hostinger layout differs. |
| `UMBA_GATEWAY_ORIGIN` | No | `https://gateway.example.invalid` | Origin for same-origin `/api/*` proxy | **Leave unset until a real production gateway is deployed.** Must be `https://` origin (HTTP allowed only for `localhost`/`127.0.0.1`). No path, query, fragment, or credentials. Unset → `/api/*` returns 503 `GATEWAY_NOT_CONFIGURED`. |

### Behavior by configuration

- `UMBA_GATEWAY_ORIGIN` **unset**: public site fully works; Account and Console show honest unavailable states; `/api/health` returns `503 {"error":"GATEWAY_NOT_CONFIGURED",...}`; no cookies are set by the website process.
- `UMBA_GATEWAY_ORIGIN` **set to valid HTTPS origin**: `server.mjs` proxies `/api/*` (GET and non-GET), forwards `accept`, `authorization`, `content-type`, `cookie`, `user-agent`, `x-forwarded-for`; strips `Domain=` from upstream `Set-Cookie`; sets `Cache-Control: no-store`; rejects cross-origin non-GET requests at the proxy; caps bodies at 4 MiB and upstream wait at 30 s.

## 2. Gateway-side variables (NOT configured in Hostinger website app)

These belong to the separately deployed UMBA Gateway (`deploy/.env.example`, `umba/gateway/src/config.ts`). List for coordination only; do not add them to the website environment.

| Variable | Required in production gateway | Purpose |
|---|---|---|
| `UMBA_ENV` / `NODE_ENV` | Yes (`production`) | Enables production validation and requires an explicit encryption key |
| `UMBA_PUBLIC_URL` | Yes | HTTPS origin of gateway; must match browser-facing URL/cookies |
| `UMBA_HOST`, `UMBA_PORT` | Optional | Gateway listen address/port (defaults `0.0.0.0`, `8088`) |
| `UMBA_DATA_DIR` | Recommended | Persistent data directory for SQLite, audit log, workspaces |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | Yes in production | Base64 32-byte AES key; store in secret manager; never in Git/backups |
| `UMBA_TRUST_PROXY` | Only behind trusted reverse proxy | Enables forwarded-header handling for rate limiting |
| `UMBA_AUDIT_LOG` | Optional | Defaults to `${UMBA_DATA_DIR}/audit.jsonl`; rotate 10 MiB |
| `UMBA_METRICS_TOKEN` | Recommended | >=16 chars for `/metrics` |
| `UMBA_API_RATE_LIMIT_PER_MINUTE` / `UMBA_AUTH_RATE_LIMIT_PER_MINUTE` | Optional | Rate limits (defaults 600 / 120) |
| `UMBA_DESKTOP_CLIENT_ID` / `UMBA_DESKTOP_REDIRECT_URI` / TTLs | Optional | Desktop auth broker; HTTPS redirect in production |
| `UMBA_LLM_REMOTE_URL` / `UMBA_LLM_REMOTE_TOKEN` | Depends on deployment | BackAI LLM gateway adapter configuration |
| `UMBA_DEFAULT_MODEL`, `UMBA_EXTRA_MODELS`, `UMBA_MAX_PROMPT_CHARS`, `UMBA_ENGINE_UID_BASE` | Optional | Model/engine defaults |

## 3. Security handling rules

1. No secret values in website env vars: the website needs only optional gateway origin; anything prefixed with browser-exposed build env (`VITE_*`) is public and must never hold secrets.
2. Do not put `UMBA_PROVIDER_ENCRYPTION_KEY`, provider API keys, OAuth secrets, Apple signing assets, or tokens in Hostinger website env.
3. Store production values in Hostinger's encrypted environment variable UI or a secret manager; restrict hPanel access to the owner.
4. Rotate credentials that may have been exposed in logs or Git; see `PHASE_7_CREDENTIAL_REMEDIATION_GUIDE.md`.
5. When changing `UMBA_GATEWAY_ORIGIN`, redeploy/restart the app and re-run smoke checks. Changing the gateway origin requires updating gateway `UMBA_PUBLIC_URL`/cookie/CORS alignment too.
6. Do not commit a `.env` file. `services/website` currently needs no `.env` file to run when Hostinger injects `PORT`/`HOST`.

## 4. Minimal production configuration

```dotenv
NODE_ENV=production
# PORT and HOST: leave to Hostinger if it injects them; otherwise PORT=4173, HOST=0.0.0.0
# UMBA_GATEWAY_ORIGIN=  # leave empty until production gateway exists
```

## 5. Verification after setting variables

```bash
curl -sS -i https://code.umbaconsulting.com/api/health
# Without gateway: HTTP 503, JSON error GATEWAY_NOT_CONFIGURED
# With gateway: proxied response (gateway /api/umba/health or 404 if endpoint differs)
curl -sS -I https://code.umbaconsulting.com/ | grep -i content-security-policy
```

Never paste real environment values into an issue, PR, report, or chat; record only variable names and non-sensitive verification results.
