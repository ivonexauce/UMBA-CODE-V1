# BackAI Integration

BackAI is the external, open-source (Apache-2.0) SaaS foundation pinned at commit
`eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`. It is cloned into the gitignored `.umba/backai`
directory and is not vendored into this repository.

## Setup

```bash
./umba/scripts/fetch-backai.sh    # clones pinned commit into .umba/backai, prepares .env (mode 600)
```

`fetch-backai.sh` generates random `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, and
`AF_STACK_APP_DB_PASSWORD` when missing/placeholder. Never commit `.umba/backai/.env` or
`deploy/.env`.

## How the gateway uses BackAI

| Purpose | Gateway usage |
| --- | --- |
| Identity | `GET {backaiRuntimeUrl}/api/v1/auth/whoami` with sanitized cookie; also profile via customer-app `/api/auth/get-session`. |
| Console auth relay | `/api/auth/*` proxied to BackAI customer-app (`backaiCustomerAppUrl`). |
| Model catalog | `GET /api/v1/llm/models`; session/model selection must match. |
| Workspace engine keys | `POST /api/v1/me/keys` (scopes `llm:read`, `llm:write`) named `umba-engine-<id>`; stored encrypted at rest (`enc:v1:`). |
| API keys | `/api/umba/keys` proxies list/create (`POST /api/v1/me/keys`) and revoke (`DELETE /api/v1/me/keys/:id`). |
| Entitlements | Fetched for `/api/umba/me`; informational, catalog allowlist is enforcement. |
| Desktop auth | `signOutBackai` on logout; session cookie encrypted in gateway DB. |
| Usage/billing | `GET /api/umba/usage` aggregates gateway-observed usage (`gateway_usage_events`, 90-day retention) and proxies real BackAI `GET /api/v1/billing/meters`; reports `available:false` when BackAI cannot provide meters. |
| LLM calls | Engine calls BackAI `/api/v1/llm` with the workspace-scoped key; BackAI forwards to the configured adapter (`remote`, see [`MODEL_PROVIDERS.md`](MODEL_PROVIDERS.md)). |

## Deployment

The minimal base profile runs `postgres`, `runtime`, `customer-app`, and `gateway` from
`.umba/backai/docker-compose.yml` + `deploy/compose.yaml`. The overlay resets BackAI host
ports/volumes, excludes extra services (`umba-excluded` profile), sets
`AF_STACK_MODE=saas`, multi-tenancy and billing modules, and points runtime at the operator's
LLM gateway. See [`DEPLOYMENT.md`](DEPLOYMENT.md) and [`V1_DOCKER_LIFECYCLE.md`](V1_DOCKER_LIFECYCLE.md).

## Production-readiness

BackAI upstream describes itself as Beta/pre-alpha. Known gaps: no idempotency keys, limited
rate-limit headers, boot-time migrations, incomplete workload modules/remote jobs/Go SDK stub,
default Postgres superuser in the pinned compose (must be overridden/managed), and backups,
TLS, WAF/monitoring not executed. Production use of BackAI requires operator hardening beyond
this repository. Live BackAI production deployment and real credentials are currently blocked.
