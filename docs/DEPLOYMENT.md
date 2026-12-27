# Deployment

UMBA CODE V1 deploys as one small Docker Compose stack on a single host (primary), with optional `dev` and hardened `prod` profiles. Kubernetes manifests and a Helm chart are an **advanced, optional** gateway-only target that preserves the single-instance design. See [`V1_DOCKER_LIFECYCLE.md`](V1_DOCKER_LIFECYCLE.md), [`V1_KUBERNETES_LIFECYCLE.md`](V1_KUBERNETES_LIFECYCLE.md) and [`V1_RELEASE_READINESS.md`](V1_RELEASE_READINESS.md) for the full verification record. Production prerequisites, exact env requirements, deployment, backup/restore and rollback plan: [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](PRODUCTION_DEPLOYMENT_RUNBOOK.md).

```text
Internet ──HTTPS──▶ reverse proxy (operator provided, TLS)
                         │ 127.0.0.1:${UMBA_PORT:-8088}
                         ▼
                  gateway (umba-gateway image, port 8088)
                   ├─ /                    → UMBA Console static files
                   ├─ /desktop-auth/*      → branded browser account handoff pages
                   ├─ /api/auth/*          → customer-app:3000  (Better Auth)
                   ├─ /api/desktop-auth/*  → PKCE/state/code/token broker
                   ├─ /api/umba/*          → runtime:8080       (whoami, models, keys, entitlements)
                   └─ per-workspace UMBA engine (spawned child, 127.0.0.1:<random>)
                         │ OpenAI-compatible provider
                         ▼
                  runtime /api/v1/llm  → remote LLM gateway (or LiteLLM if enabled)
Compose network only: postgres (pgvector), runtime, customer-app
```

Only the gateway publishes a port, bound to `127.0.0.1` by default. Postgres, runtime, and customer-app have their host ports and runtime volumes removed by the base overlay (`ports: !reset []`, `volumes: !reset []`). The remaining BackAI services (dashboard, AgentField, LiteLLM, MinIO, SupportDesk agent) are moved to an explicit `umba-excluded` Compose profile and are not started by the minimal stack.

## Prerequisites

- Docker Engine / Docker Desktop with Compose v2 (`!reset`/`!override` YAML tags; verified with Docker Compose v5.7.1)
- Git, `openssl`, `curl`, `python3`
- A Linux `umba` engine binary matching the container architecture (see step 1). The gateway image is `linux/amd64` or `linux/arm64` matching the binary you pass; the recorded successful build was arm64 on an Apple Silicon host.
- For Kubernetes (optional): `kubectl` and `helm` (Helm v4.3.0 in audit), a container registry, and externally provided BackAI runtime/customer-app and ingress/TLS.
- Sufficient disk and RAM for the images (`umba-gateway` image ≈ 0.9 GB; `backai-customer-app` image ≈ 1.5 GB; plus `backai-runtime` and `pgvector/pgvector:pg16`) and runtime containers. A host with only ~3–4 GB RAM is not a realistic build/production target.

## Environment files

Two gitignored env files are used:

1. `.umba/backai/.env` — created by `umba/scripts/fetch-backai.sh` from the pinned BackAI `.env.example` (mode 600). The script sets `AF_STACK_MODE=saas`, `AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true` and generates random values for `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, and `AF_STACK_APP_DB_PASSWORD` when empty or placeholders. Review remaining BackAI values if you plan to enable extra modules (not part of the minimal profile).
2. `deploy/.env` — deployment settings, copied from `deploy/.env.example` (by `deploy.sh` on first run if missing). Recommended: `chmod 600 deploy/.env`.

| Variable | Default | Notes |
| --- | --- | --- |
| `UMBA_DEPLOY_PROFILE` | `base` | `base` (minimal), `dev` (source mounts, loopback ports, mock LLM), or `prod` (hardened; requires HTTPS `UMBA_PUBLIC_URL`). Unknown values rejected by `deploy.sh`. |
| `UMBA_COMPOSE_PROJECT` | `umba` | Compose project name. |
| `UMBA_PUBLIC_URL` | `http://localhost:8088` | Public gateway origin, e.g. `https://code.example.com`. Used for Better Auth URL/origins, desktop-auth redirect default, same-origin checks and gateway logging. Required as an `https://` origin in `prod`. |
| `UMBA_BIND_ADDR` | `127.0.0.1` | Keep loopback so only the TLS proxy exposes the gateway. |
| `UMBA_PORT` | `8088` | Host port for the gateway. |
| `UMBA_ENGINE_BIN` | `packages/cli/dist/cli-linux-x64/bin/opencode` | Linux engine binary inside the repo checkout; override to `...cli-linux-arm64...` on arm64 hosts. |
| `UMBA_ENGINE_UID_BASE` | `20000` | First Linux UID/GID for per-workspace engines (`base + workspace slot`). |
| `UMBA_MAX_PROMPT_CHARS` | `100000` | Prompt length limit enforced by the gateway. |
| `UMBA_DEFAULT_MODEL` | empty | Optional preferred BackAI model ID; must exist in the catalog. |
| `UMBA_EXTRA_MODELS` | empty | Optional JSON array of extra models (`umba/gateway/src/config.ts`). |
| `UMBA_PROVIDER_ENCRYPTION_KEY` | empty | Base64 32-byte key for AES-256-GCM provider settings, stored BackAI session cookies and code copies. Recommended in production; unset falls back to per-salt scrypt derivation. |
| `UMBA_DESKTOP_CLIENT_ID` | `umba-code-desktop` | Registered public desktop client ID. |
| `UMBA_DESKTOP_REDIRECT_URI` | `${UMBA_PUBLIC_URL}/desktop-auth/callback` | Registered callback; must match exactly. |
| `UMBA_DESKTOP_ACCESS_TTL_SECONDS` | `900` | Desktop access token lifetime. |
| `UMBA_DESKTOP_REFRESH_TTL_SECONDS` | `2592000` | Desktop refresh token lifetime (30 days). |
| `UMBA_DESKTOP_FLOW_TTL_SECONDS` | `600` | Pending browser flow lifetime. |
| `UMBA_DESKTOP_CODE_TTL_SECONDS` | `120` | One-time authorization code lifetime. |
| `UMBA_LLM_ADAPTER` | `remote` | BackAI LLM gateway adapter. `remote` uses `UMBA_LLM_REMOTE_URL`; `litellm` requires starting BackAI's LiteLLM service (not in minimal profile). |
| `UMBA_LLM_REMOTE_URL` | empty | URL of a gateway speaking BackAI's `llm-chat-v1` remote protocol, reachable from the `runtime` container. Use an `https://` URL in production. |
| `UMBA_LLM_REMOTE_TOKEN` | empty | Optional bearer token for the remote LLM gateway. |

Dev-profile variables (`UMBA_DEV_RUNTIME_PORT` 18080, `UMBA_DEV_CUSTOMER_APP_PORT` 13400, `UMBA_DEV_POSTGRES_PORT` 15433) are documented in `deploy/.env.example` and only publish loopback ports in the `dev` overlay.

## Profiles and build/start

`umba/scripts/deploy.sh` requires Docker and `.umba/backai/docker-compose.yml` (otherwise exits with `BackAI source missing; run umba/scripts/fetch-backai.sh first`), creates `deploy/.env` from the example if missing, exports `UMBA_REPO_ROOT`, selects the overlay from `UMBA_DEPLOY_PROFILE`, and runs:

```bash
docker compose -p ${UMBA_COMPOSE_PROJECT:-umba} \
  --env-file deploy/.env --env-file .umba/backai/.env \
  -f .umba/backai/docker-compose.yml -f deploy/compose.yaml \
  [ -f deploy/compose.dev.yaml | -f deploy/compose.prod.yaml ] "$@"
```

For `prod`, `UMBA_PUBLIC_URL` (from environment or `deploy/.env`) must start with `https://`; otherwise `deploy.sh` exits with: `The prod profile requires UMBA_PUBLIC_URL to be an https:// origin (set it in deploy/.env or the environment).`

```bash
# 1. Build the Linux engine binary for the container architecture
cd packages/cli
OPENCODE_TARGET=linux-arm64 bun run build --skip-web-ui --skip-install   # arm64 host
# or: OPENCODE_TARGET=linux-x64 bun run build --skip-web-ui --skip-install
cd ../..

# 2. Fetch pinned BackAI and generate local secrets
./umba/scripts/fetch-backai.sh

# 3. Configure deploy/.env
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
# edit: UMBA_PUBLIC_URL, UMBA_LLM_REMOTE_URL, UMBA_LLM_REMOTE_TOKEN, UMBA_ENGINE_BIN (for arm64),
#       UMBA_PROVIDER_ENCRYPTION_KEY, UMBA_DESKTOP_* as needed

# 4. Validate the merged compose config for the chosen profile
umba/scripts/deploy.sh config >/dev/null
UMBA_DEPLOY_PROFILE=dev umba/scripts/deploy.sh config >/dev/null
UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com umba/scripts/deploy.sh config >/dev/null

# 5. Build the UMBA gateway image (and optionally BackAI images)
umba/scripts/deploy.sh build gateway
# umba/scripts/deploy.sh build            # also builds postgres/runtime/customer-app

# 6. Start the minimal stack
umba/scripts/deploy.sh up -d postgres runtime customer-app gateway
```

### What was verified in this iteration (2026-12-18)

- `umba/scripts/deploy.sh config --quiet` exited 0 for `UMBA_DEPLOY_PROFILE=base`, `dev`, and `prod` with `UMBA_PUBLIC_URL=https://code.example.com`. Prod missing/non-HTTPS error and missing-BackAI error are covered by `umba/tests/desktop-deploy.test.ts` (with fake `docker`/stub files), along with overlay invariants, `bash -n` script syntax and manifest/chart checks.
- Previously recorded (not re-run in this pass): `deploy/Dockerfile.gateway` built with an arm64 Linux engine binary and `/usr/local/bin/umba --version` assertion (`umba v0.0.0-main-202612171844`), image `umba-gateway:latest` ≈ 919 MB.
- Full Compose stack `up` (including rebuilding BackAI images) was **not** completed on this resource-limited host: the `runtime` Go build ran >40 minutes and was terminated; pre-existing BackAI images from the pinned checkout were used for the local stack. Live account/auth tests ran the gateway from source (`127.0.0.1:8088`) against local BackAI services (runtime 8080, customer-app 34000, postgres 5433) and mock LLM (4320). See `KNOWN_LIMITATIONS.md` and `V1_RELEASE_READINESS.md`.
- `helm lint deploy/charts/umba-code` (1 chart, 0 failed; informational icon recommendation) and `helm template umba-code deploy/charts/umba-code` (exit 0). `kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml` created 5 resources in dry-run only; a subsequent **live kind deployment** applied the manifest in namespace `umba-code` and verified 1/1 Ready rollout, bound 20Gi RWO PVC, health 200, strict 401, read-only rootfs, no service-account token, six caps/NoNewPrivs, then cleaned up (`docs/evidence/v1-phase2/kubernetes/`).

## Kubernetes and Helm (optional advanced)

- Raw manifest: `deploy/k8s/umba-code.yaml` — ServiceAccount (`automountServiceAccountToken: false`), ConfigMap (placeholder public URL/BackAI URLs/desktop-auth settings), ReadWriteOnce PVC (20Gi), single-replica `Recreate` Deployment (read-only rootfs, tmpfs `/tmp`, drop ALL + minimal six caps, seccomp RuntimeDefault, probes `/api/umba/health`, resources, optional `umba-code-secrets` Secret envFrom), ClusterIP Service port 80 → 8088. Ingress/TLS not bundled.
- Helm chart: `deploy/charts/umba-code` — `image`, `serviceAccount`, `config`, `existingSecret` (empty by default; never put secrets in values), `service`, optional `ingress` (disabled by default), `persistence` (enabled, RWO), `resources`, hardened `securityContext`, scheduling defaults. Same single-replica/Recreate constraint.
- BackAI runtime/customer-app/Postgres and ingress/TLS are external prerequisites; update placeholder URLs and create the secret before installing. Validation was static/client-side only; nothing was deployed live in V1. See [`V1_KUBERNETES_LIFECYCLE.md`](V1_KUBERNETES_LIFECYCLE.md).

## Health checks and logs

- Gateway: `GET /api/umba/health` calls BackAI runtime `/api/v1/auth/whoami` with a 2.5 s timeout; returns `200 {"status":"ok","backai":true}` or `503 {"status":"degraded","backai":false}`. Used by the image `HEALTHCHECK`, the compose healthcheck, and Kubernetes probes (startup TCP, readiness HTTP `/api/umba/health`, liveness TCP).
- `umba/scripts/deploy.sh ps` shows container health; `docker inspect --format '{{json .State.Health}}' umba-gateway-1` shows probe history.
- Gateway logs are JSON lines on stdout/stderr (no request bodies or secrets; includes workspace/project IDs, engine lifecycle events and desktop-auth outcomes without token material). View with `umba/scripts/deploy.sh logs -f gateway`.
- Engine logs: `$UMBA_DATA_DIR/logs/engine-<workspaceId>.log` inside the `umba-data` volume (`/data/logs/...` in the container).
- BackAI services log to Docker (`umba/scripts/deploy.sh logs -f runtime customer-app postgres`). The `prod` overlay configures Docker JSON log rotation (`max-size: 10m`, `max-file: 5`) on gateway, postgres, runtime, and customer-app.

## HTTPS and reverse proxy

The gateway speaks plain HTTP on loopback. Terminate TLS with a reverse proxy on the same host and proxy to `127.0.0.1:${UMBA_PORT}`:

- Caddy example:

  ```caddy
  code.example.com {
    reverse_proxy 127.0.0.1:8088
  }
  ```

- Set `UMBA_PUBLIC_URL=https://code.example.com` in `deploy/.env` before starting/recreating `runtime`, `customer-app`, and `gateway` (required for `prod`).
- The proxy should preserve the `Host` header and `X-Forwarded-Proto`/`X-Forwarded-For`; the gateway forwards cookies, origin, referer, and `x-forwarded-*` to customer-app for Better Auth. Keep the proxy's overwrite/set behavior for `X-Forwarded-For` in mind: the desktop-auth in-memory throttle keys on the first `x-forwarded-for` / `cf-connecting-ip` value.
- Restart after changing `UMBA_PUBLIC_URL`: `umba/scripts/deploy.sh up -d --force-recreate runtime customer-app gateway`.
- Do not expose port 8088 directly to the internet; the gateway intentionally has no TLS listener. TLS setup was not executed in V1 tests.

## Persistence and backup

Persistent data lives in three places:

| Data | Location | Contents |
| --- | --- | --- |
| Workspaces, projects, SQLite registry, provider settings, desktop-auth tables, engine logs | Docker volume `umba_umba-data`, mounted at `/data` in `gateway` | `umba.sqlite` (workspace/project rows, per-workspace BackAI engine API key and engine Basic Auth password, encrypted provider settings, desktop-auth flow/session/token hashes, mode 0600), `workspaces/<workspaceId>/{home,tmp,projects/<slug>}`, `logs/` |
| BackAI database | Docker volume `umba_postgres-data` (Postgres data dir) | tenants, users, sessions, API keys, billing/entitlements, `suite_cost_events` usage ledger |
| Configuration and secrets | `.umba/backai/.env`, `deploy/.env` (host files, both gitignored) | BackAI AUTH/KMS/app DB secrets, deployment settings, `UMBA_PROVIDER_ENCRYPTION_KEY`, desktop-auth TTLs |

Note: `umba_minio-data` is declared by the base BackAI compose file but MinIO is not started in the minimal profile.

Backup procedure (documented only; not exercised in V1):

1. Stop writes or the stack: `umba/scripts/deploy.sh down` (volumes are preserved).
2. Archive the gateway volume: `docker run --rm -v umba_umba-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/umba-data-$(date +%F).tgz -C /data .`
3. Dump Postgres (inside the container, using the superuser defined by the pinned BackAI compose file, `afstack`): `umba/scripts/deploy.sh exec -T postgres pg_dumpall -U afstack > backai-$(date +%F).sql` (dumps both databases created by the BackAI init script).
4. Securely archive `.umba/backai/.env` and `deploy/.env` separately from the data backups; the Postgres dump contains tenant data and `umba-data` contains workspace engine keys and encrypted provider/desktop-auth data (the latter also needs the same `UMBA_PROVIDER_ENCRYPTION_KEY` — or the original salt/data — to decrypt). BackAI's `docs/backup-restore.md` also recommends backing up encrypted secrets together with the KMS key; losing the KMS key makes them unrecoverable.
5. Restore by recreating volumes, unpacking the archive, starting only Postgres, importing the SQL dump, then starting the rest. Because the SQLite registry holds workspace IDs that match workspace directories and BackAI engine keys, restore both consistently.
6. Restart with `umba/scripts/deploy.sh up -d`.

For Kubernetes, back up the ReadWriteOnce PVC and the external BackAI database/secrets separately; no backup/restore jobs are bundled.

## Secrets handling

- Never commit `deploy/.env` or `.umba/backai/.env`; both are gitignored. Keep mode 600.
- `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, `AF_STACK_APP_DB_PASSWORD` are generated with `openssl rand` by `fetch-backai.sh`; rotate by updating the env file and recreating the stack (rotating `AF_STACK_KMS_KEY` may affect encrypted tenant secrets — verify with BackAI docs before rotating in production).
- Set `UMBA_PROVIDER_ENCRYPTION_KEY` (base64 32 bytes) for production; it encrypts provider API keys, stored BackAI session cookies, and authorization-code copies. Key rotation tooling is not implemented in V1.
- The pinned BackAI compose file creates the Postgres superuser `afstack` with the development password `afstack` and a restricted `afstack_app` role whose password comes from `AF_STACK_APP_DB_PASSWORD`. The superuser credential is upstream-owned and not overridden by the V1 overlay; Postgres is not published to the host (`ports: !reset []`), so it is only reachable on the compose network. For hardened production, override the Postgres superuser password before first initialization or run BackAI on a separately managed database — not automated in V1.
- Tenant workspace engine keys are minted through BackAI `/api/v1/me/keys` with scopes `llm:read`, `llm:write`, stored only in SQLite (`umba.sqlite`, mode 0600) and in the engine's in-memory config; the gateway never returns them in any API response or log.
- Desktop account tokens live in the OS secure credential store; the gateway stores only SHA-256 hashes of access/refresh tokens and encrypted BackAI session cookies. Browser pages and console `localStorage` never hold tokens.
- API keys created by users from the console come from BackAI `/api/v1/me/keys`; the secret is returned once to the signed-in user and can be revoked.
- Engine Basic Auth passwords are random 48-hex strings per workspace generated in `engine.ts` (via `randomBytes(24)`), passed to the engine via environment variables and held in SQLite for gateway-to-engine calls.
- Kubernetes/Helm: never place secrets in `values.yaml` or the raw manifest; create the Secret (e.g. `umba-code-secrets`) with `UMBA_PROVIDER_ENCRYPTION_KEY` and any other secret env values out of band, or reference an existing secret via `existingSecret`.
- Do not enable BackAI's dashboard/AgentField/LiteLLM/MinIO services without reviewing their own exposure and secret configuration; they are outside the V1 minimal profile (`umba-excluded`).

## First-run journey (desktop-first)

1. Launch the UMBA CODE desktop app (or open the retained console URL for the browser workflow).
2. Desktop: Settings › UMBA Account → **Sign in** opens the system browser at `${UMBA_PUBLIC_URL}/desktop-auth/authorize?...` with PKCE S256 and state. Create an account or sign in there; the page is backed by BackAI customer-app Better Auth.
3. The browser redirects to `/desktop-auth/callback?code=...&state=...` showing "Account verified"; the desktop plugin polls, exchanges the one-time code with its PKCE verifier, stores access/refresh tokens in the OS credential store, and shows the signed-in account. Refresh/rotation, logout/revocation and error recovery are handled by the plugin.
4. Continue normal desktop work (existing OpenCode sessions/agents/tools/editor/settings). Provider API keys are configured separately from account auth and stored encrypted in the gateway.

Retained web console journey: open the public URL → UMBA Console sign-in screen → create account (email/password/name) → BackAI creates user/session; gateway auto-provisions `Default workspace` and mints a scoped tenant key → create project (git repo initialized) → open session (engine starts on loopback) → send prompt (engine calls BackAI `/api/v1/llm` with workspace key) → inspect Files/Git/sessions → manage API keys, providers, account/entitlements → sign out/in.

## Lifecycle: Create → Develop → Build/test → Containerize → Orchestrate → Deploy/operate

- **Create**: upstream OpenCode source at the pinned commit is imported as the root snapshot of a clean single-root `main` history (commits authored by `ivonexauce`); remotes are `origin` (UMBA repository) and `upstream` (anomalyco/opencode), with full upstream history on the local `upstream-history` branch.
- **Develop**: branding applied in place; desktop account/lifecycle plugins, gateway desktop-auth broker, console, mock LLM, scripts, deploy profiles, Kubernetes/Helm artifacts, tests and docs added under `packages/desktop/plugins/`, `umba/`, `deploy/`, `docs/`.
- **Build/test**: engine binaries compiled with Bun (`packages/cli`); desktop plugin/branding/deploy tests (`umba/tests`, 73 tests) and gateway tests (`umba/gateway/test`, 58 tests) — combined `cd umba && bun test` 131 pass; desktop guardrails 14/14; end-to-end `umba/scripts/e2e-gateway.sh` (25 checks in prompt mode; recorded in prior V1 verification); compose config/profile tests; Helm lint/template and kubectl client dry-run.
- **Containerize**: `deploy/Dockerfile.gateway` builds the gateway image with Bun, git, util-linux (`setpriv`), curl, the gateway source/broker/console and compiled Linux engine binary (no Docker CLI/socket); BackAI services use their pinned Dockerfiles/images.
- **Orchestrate**: primary is the Docker Compose overlay (`deploy/compose.yaml` + optional `compose.dev.yaml`/`compose.prod.yaml`) using `!reset`/`!override` to drop privileged mounts/host ports and harden production; optional Kubernetes manifest (`deploy/k8s/umba-code.yaml`) and Helm chart (`deploy/charts/umba-code`) are gateway-only, single-replica. Compose config renders (base/dev/prod with HTTPS prod requirement) and real Docker gateway + live kind deployment probes verified health, strict auth rejection, read-only rootfs, capabilities and probes; full Compose `up`, ingress/TLS, PVC rollout/rollback and BackAI in-cluster deployment not executed on this host.
- **Deploy/operate**: operator supplies TLS reverse proxy and DNS; secrets live in gitignored env files (or Kubernetes Secrets); health endpoints, Docker healthchecks, structured logs, log rotation, named volumes, and backup guidance above cover day-2 operation. BackAI remains Beta/pre-alpha; production blockers are tracked in [`V1_RELEASE_READINESS.md`](V1_RELEASE_READINESS.md).
