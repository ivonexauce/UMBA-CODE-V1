# UMBA CODE V1 — BackAI Integration Guide

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** B — BackAI integration  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `32e61c75578a0c5df907769e1794c985c28fa257`  
**Status:** DOCUMENTATION COMPLETE — BackAI is external (pinned commit, not vendored); integration verified locally against mock; live BackAI staging blocked by missing host tooling

---

## 1. Purpose

This guide documents how UMBA CODE integrates with BackAI — the external open-source (Apache-2.0) SaaS foundation pinned at commit `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`. BackAI is cloned into the gitignored `.umba/backai/` directory and is **never vendored into the repository**.

## 2. BackAI identity and licensing

| Field | Value |
|-------|-------|
| Repository | `https://github.com/Agent-Field/BackAI` |
| Pinned commit | `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503` |
| License | Apache-2.0 (`LICENSE` in `.umba/backai/`) |
| Vendored into repo? | **No** — fetched at runtime by `umba/scripts/fetch-backai.sh` |
| Attribution | Recorded in root `NOTICE` (Apache-2.0 external notice) |

## 3. How the gateway uses BackAI

| Purpose | Gateway usage | Source |
|---------|---------------|--------|
| Identity | `GET {backaiRuntimeUrl}/api/v1/auth/whoami` with sanitized cookie | `umba/gateway/src/backai.ts:whoami()` |
| Console auth relay | `/api/auth/*` proxied to BackAI customer-app | `umba/gateway/src/server.ts:proxyAuth()` |
| Model catalog | `GET /api/v1/llm/models` (cookie or workspace apiKey) | `backai.ts:listModels()` |
| Workspace engine keys | `POST /api/v1/me/keys` (scopes `llm:read`, `llm:write`) | `api.ts:meKeys()` |
| API keys (tenant) | `GET/POST/DELETE /api/v1/me/keys` proxied | `api.ts` keys routes |
| Entitlements | `GET /api/v1/billing/entitlements?tenant=<id>` | `backai.ts:entitlements()` |
| Desktop auth | `signOutBackai` on logout; session cookie encrypted in gateway DB | `desktop-auth.ts` |
| Usage/billing | Gateway ledger + BackAI meters proxied | `api.ts:usage`, `backai.ts:billingMeters()` |
| LLM calls | Engine → BackAI `/api/v1/llm` with workspace key | `engine.ts` `OPENCODE_CONFIG_CONTENT` |

## 4. BackAI contracts used by the gateway

### 4.1 Identity (`whoami`)

```
GET /api/v1/auth/whoami
Cookie: <sanitized customer session cookie>
→ { authenticated: true, tenant_id: "...", user_id: "...", api_key_id?: "..." }
```

The gateway strips `backai-operator.*` cookies via `sanitizeCookie()` so operator-console sessions never leak to BackAI. 401/403 → gateway `401 UNAUTHENTICATED`. Network/5xx → gateway `503 SAAS_UNAVAILABLE`.

### 4.2 Model catalog

```
GET /api/v1/llm/models
Authorization: Bearer <workspace engine_key>   (or customer session cookie)
→ { models: [ { id, display_name, provider, supports_tools, supports_streaming, prompt_usd_per_1m, completion_usd_per_1m } ] }
```

11 static models observed at the pinned commit. The gateway normalizes them and applies credential-keyed caching (30s TTL, max 100 entries, keyed by sha256 of apiKey or sanitized cookie).

### 4.3 Tenant API keys

```
POST /api/v1/me/keys
{ name: "umba-engine-<workspaceId>", scopes: ["llm:read","llm:write"] }
→ { id, secret (shown once), ... }
```

`llm:invoke` returns `SCOPE_DENIED` and is never requested. The returned secret is stored encrypted in `workspaces.engine_key` (AES-256-GCM) and never returned by any gateway API.

### 4.4 LLM calls (engine → BackAI)

The engine is configured with an OpenAI-compatible `backai` provider:

```json
{
  "providers": {
    "backai": {
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "<BACKAI_RUNTIME_URL>/api/v1/llm",
        "apiKey": "<workspace engine_key>"
      },
      "models": { "<model-id>": { ... } }
    }
  },
  "model": "backai/<default>",
  "update": "disable",
  "share": "disabled"
}
```

The engine sends `Authorization: Bearer <engine_key>` to BackAI `/api/v1/llm`. BackAI resolves the tenant from the key and forwards to the configured LLM adapter (`remote` → LiteLLM / operator LLM gateway, or `litellm` → BackAI's own LiteLLM service).

## 5. BackAI services in the minimal UMBA profile

Per `deploy/compose.yaml` (UMBA overlay):

| Service | Started? | Role |
|---------|----------|------|
| `postgres` | ✅ Yes | Tenant data, sessions, cost ledger (pgvector:pg16) |
| `runtime` (Go) | ✅ Yes | `whoami`, `/api/v1/llm/*`, `/api/v1/me/keys`, `/api/v1/billing/*` |
| `customer-app` (Next.js) | ✅ Yes | Better Auth sign-up/sign-in/session |
| `litellm` | ❌ Excluded (`umba-excluded`) | Upstream LLM proxy — only start with real provider keys |
| `minio` | ❌ Excluded | Object storage — not needed for minimal stack |
| `agentfield` | ❌ Excluded | Control plane — not part of UMBA CODE V1 |
| `dashboard` | ❌ Excluded | Operator console — not part of UMBA CODE V1 |
| `supportdesk-agent` | ❌ Excluded | Not part of UMBA CODE V1 |

## 6. BackAI environment configuration

### 6.1 `.umba/backai/.env` (prepared by `fetch-backai.sh`, mode 600)

| Variable | Set by script? | Staging requirement |
|----------|----------------|---------------------|
| `AF_STACK_MODE` | `saas` | Keep |
| `AF_STACK_MODULE_MULTI_TENANCY` | `true` | Keep |
| `AF_STACK_MODULE_BILLING` | `true` | Keep |
| `AF_STACK_AUTH_SECRET` | Generated (`openssl rand -hex 32`) | Replace with staging secret manager value |
| `AF_STACK_KMS_KEY` | Generated (`openssl rand -hex 32`) | Replace with staging KMS key |
| `AF_STACK_APP_DB_PASSWORD` | Generated (`openssl rand -hex 24`) | Replace with staging Postgres role password |
| `AF_STACK_DATABASE_URL` | Not set (from BackAI `.env.example`) | `postgres://afstack_app:<pw>@postgres:5432/afstack?sslmode=disable` |
| `AF_STACK_LLM_GATEWAY_ADAPTER` | Not set | `remote` (or `litellm` if LiteLLM started) |
| `AF_STACK_LLM_REMOTE_URL` | Not set | Operator LLM gateway URL |
| `AF_STACK_LLM_REMOTE_TOKEN` | Not set | LLM gateway bearer token |
| `AF_STACK_SANDBOX_ADAPTER` | Not set (UMBA overlay forces `e2b`) | `e2b` (disabled without key) |

### 6.2 `deploy/.env` (staging, mode 600)

| Variable | Staging value |
|----------|---------------|
| `UMBA_PUBLIC_URL` | `https://<staging-host>` |
| `UMBA_BIND_ADDR` | `127.0.0.1` |
| `UMBA_PORT` | `8088` |
| `UMBA_ENGINE_BIN` | Path to compiled Linux engine binary |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | `openssl rand -base64 32` |
| `UMBA_LLM_ADAPTER` | `remote` |
| `UMBA_LLM_REMOTE_URL` | LLM gateway URL |
| `UMBA_LLM_REMOTE_TOKEN` | LLM gateway bearer token |

## 7. Authentication flow (desktop → BackAI)

1. Desktop `umba-account` plugin generates PKCE S256 verifier/challenge + state
2. Opens system browser at `GET /desktop-auth/authorize?...` on the gateway
3. User signs in/creates account via BackAI customer-app (Better Auth) through gateway `/api/auth/*` proxy
4. Gateway verifies session with BackAI `whoami`, approves flow, stores encrypted BackAI session cookie
5. Gateway redirects to `/desktop-auth/callback?code=...&state=...`
6. Desktop polls `GET /api/desktop-auth/poll?state=...`, receives one-time `umba_ac_` code
7. Desktop exchanges at `POST /api/desktop-auth/token` with PKCE verifier → `umba_at_` (900s) + `umba_rt_` (30 days)
8. Tokens stored in OS secure storage; `umba_at_` authenticates `GET /api/umba/*`

## 8. Model allowlist enforcement

The gateway enforces model authorization on session creation and model change:
- Requested model ID must be in the combined catalog (BackAI + workspace providers + `UMBA_EXTRA_MODELS`)
- Otherwise `400 MODEL_NOT_ALLOWED`
- BackAI catalog allowlist/billing preserved: every model call traverses BackAI's LLM gateway for usage attribution

## 9. Usage attribution

Every model call traverses BackAI's LLM gateway, which writes cost events to `suite_cost_events` (`tenant_id`, `cost_usd`). The gateway also maintains a local `gateway_usage_events` table (90-day retention) for prompts/sessions. `GET /api/umba/usage` aggregates gateway-observed usage and proxies real BackAI billing meters when available; reports `available:false` when BackAI cannot provide meters (never fabricates).

## 10. What is NOT part of the UMBA CODE integration

BackAI capabilities excluded from UMBA CODE V1:
- Dashboard, AgentField control plane, LiteLLM service, MinIO, SupportDesk agent, browser sidecar (`umba-excluded`)
- Agent harnesses, control plane, workflow modules, sandbox/browser tools
- OAuth/social, SSO/OIDC/SAML, 2FA/MFA, email verification, password reset (BackAI capability, not exercised in V1)
- LiteLLM adapter path (`UMBA_LLM_ADAPTER=litellm`) — documented by BackAI, not verified in V1

## 11. Local verification (this host, credential-independent)

| Check | Result |
|-------|--------|
| `sanitizeCookie` drops operator cookies, keeps customer session | PASS (`backai.test.ts`) |
| `pickDefaultModel` picks first tool-capable model | PASS (`backai.test.ts`) |
| `modelAllowed` only allows catalog entries | PASS (`backai.test.ts`) |
| Catalog cache isolates by credential (apiKey vs cookie) | PASS (`working-product.test.ts`) |
| Credential-keyed cache: 30s TTL, max 100 entries | PASS (`working-product.test.ts`) |
| `resolveBackaiModels` throws without a credential | PASS (`working-product.test.ts`) |

Live BackAI connectivity (`whoami`, `listModels`, `me/keys`) **could not be exercised** — no Postgres/Go/Node/Docker on this host. See `docs/STAGING_DEPLOYMENT_GUIDE.md`.

## 12. Missing credentials for live BackAI integration

| Credential | Purpose | Status |
|------------|---------|--------|
| Postgres credentials (`AF_STACK_APP_DB_PASSWORD`) | BackAI tenant data | Generated by `fetch-backai.sh`, needs staging override |
| `AF_STACK_AUTH_SECRET` / `AF_STACK_KMS_KEY` | BackAI session signing + KMS | Generated by `fetch-backai.sh`, needs staging override |
| Provider API key (OpenRouter/OpenAI/Anthropic/…) | Real LLM calls via LiteLLM | NOT SUPPLIED |
| `UMBA_LLM_REMOTE_URL` / `UMBA_LLM_REMOTE_TOKEN` | BackAI remote LLM gateway | NOT CONFIGURED |
| `UMBA_PUBLIC_URL` (HTTPS) | Better Auth cookies, desktop redirect | NOT CONFIGURED |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | Provider secret encryption | NOT GENERATED |
