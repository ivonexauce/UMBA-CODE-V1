# SaaS Foundation Selection

## Decision

**BackAI (`Agent-Field/BackAI`) is the single SaaS foundation for UMBA CODE V1.** AgentZ (`accuknox/agentZ`) was evaluated and not selected. No code from either project is copied into this repository; BackAI runs as separate services fetched at a pinned commit by `umba/scripts/fetch-backai.sh`.

- Pinned BackAI commit: `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`
- License: Apache-2.0
- Upstream: `https://github.com/Agent-Field/BackAI`
- Deployment: minimal profile of `postgres`, `runtime`, `customer-app` from the pinned BackAI compose file plus the UMBA gateway.

## Evaluation summary

| Criterion | BackAI | AgentZ |
| --- | --- | --- |
| Nature | Multi-tenant SaaS backend/foundation with auth, tenant RLS, billing/entitlements, LLM gateway, API keys, usage ledger | Agent security/control plane focused on governing and observing agent activity |
| Auth and tenants | Better Auth on customer-app, tenant resolution and RLS in runtime | Not a sign-up/tenant SaaS backend for end users |
| LLM gateway with per-tenant keys and cost attribution | Yes (`/api/v1/llm/*`, `/api/v1/me/keys`, `suite_cost_events` ledger) | Not its primary role |
| Plans/entitlements | Yes (`/api/v1/billing/entitlements?tenant=<id>`, budget/plan model); Stripe integration is part of BackAI's broader stack | Governance/policy oriented, not SaaS billing/entitlements |
| Fit with OpenCode engine | Runtime exposes OpenAI-compatible `/api/v1/llm` base URL + gateway model catalog; clean boundary | Would add an agent control plane beside the coding engine, overlapping with OpenCode's own agent loop |
| Local resource footprint | Minimal 3-service profile fits a small host; full 8-service stack does not fit this 3.8 GB RAM development machine | Would still need a separate backend for signup/tenant/billing |
| License | Apache-2.0 | Permissive, but scope overlap |

BackAI wins because it directly supplies the SaaS capabilities UMBA CODE needs (registration/login, users, tenant isolation, API keys with scopes, model catalog, LLM gateway proxying with tenant attribution, entitlements/billing) while staying a separate backend that OpenCode calls as a model provider. AgentZ's governance/control-plane focus would duplicate agent orchestration concerns that are explicitly excluded from UMBA CODE V1 and does not cover the end-user SaaS signup/tenant/billing journey.

## Why the minimal BackAI profile

BackAI's full compose stack starts postgres, runtime, customer-app, dashboard, AgentField control plane, LiteLLM, MinIO (rustfs), supportdesk agents, and a browser sidecar. For UMBA CODE V1:

- **Started**: `postgres` (pgvector/pgvector:pg16), `runtime` (Go binary, `/api/v1/auth/whoami`, `/api/v1/llm/*`, `/api/v1/me/keys`, `/api/v1/billing/entitlements`, cost ledger), `customer-app` (Better Auth endpoints under `/api/auth/*`, proxied by the UMBA gateway).
- **Not started**: `dashboard`, `agentfield`, `litellm`, `minio`, `supportdesk-agent`, `sample-agent`, `browser-sidecar`.
- **LLM gateway wiring**: runtime uses `AF_STACK_LLM_GATEWAY_ADAPTER=remote` pointing at an operator-provided LLM gateway implementing BackAI's `llm-chat-v1` remote protocol (`AF_STACK_LLM_REMOTE_URL`, optional `AF_STACK_LLM_REMOTE_TOKEN`). In local tests this is the deterministic mock in `umba/dev/mock-llm.ts`. Alternatively `UMBA_LLM_ADAPTER=litellm` with BackAI's `litellm` service and provider keys can be enabled outside the minimal profile (not verified in V1).
- **Sandbox adapter**: BackAI's docker sandbox needs `/var/run/docker.sock`, which violates the no-Docker-socket constraint. The deployment sets `AF_STACK_SANDBOX_ADAPTER=e2b` with no E2B key so BackAI starts cleanly with no sandbox; command execution in projects is performed by the workspace-scoped UMBA engine instead.

## BackAI contracts used by the gateway

| Purpose | Call |
| --- | --- |
| Browser auth | `POST /api/auth/sign-up/email`, `POST /api/auth/sign-in/email`, `POST /api/auth/sign-out`, `GET /api/auth/get-session` (proxied to customer-app) |
| Server-side identity | `GET /api/v1/auth/whoami` with sanitized cookies → `{ authenticated, tenant_id, user_id, api_key_id? }` |
| Model catalog | `GET /api/v1/llm/models` with user cookie or workspace bearer key → `{ models: [...] }` (11 static models at pinned commit; default `openrouter/qwen/qwen-2.5-72b-instruct`) |
| Tenant API keys | `GET/POST/DELETE /api/v1/me/keys`; workspace engine keys request scopes `["llm:read","llm:write"]` (`llm:invoke` is rejected by BackAI with `SCOPE_DENIED`) |
| Entitlements | `GET /api/v1/billing/entitlements?tenant=<tenant-id>` (tenant query parameter required) |
| Model calls | Engine provider base URL `http://runtime:8080/api/v1/llm` with `Authorization: Bearer <workspace engine key>` |
| Usage attribution | Verified in Postgres `suite_cost_events` (`tenant_id`, `cost_usd`), populated by BackAI runtime from gateway calls |

## Exclusions from the SaaS selection

BackAI's agent harnesses, control plane, supportdesk agents, workflow modules, sandbox/browser tools, and dashboard are not enabled. UMBA CODE does not add its own orchestration or control-plane runtime. The only LLM execution path is: console → gateway → engine → BackAI runtime `/api/v1/llm` → configured LLM gateway.
