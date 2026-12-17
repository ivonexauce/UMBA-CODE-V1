# Deployment

UMBA CODE V1 deploys as one small Docker Compose stack on a single host:

```text
Internet ──HTTPS──▶ reverse proxy (operator provided, TLS)
                         │ 127.0.0.1:${UMBA_PORT:-8088}
                         ▼
                  gateway (umba-gateway image, port 8088)
                   ├─ /api/auth/*        → customer-app:3000  (Better Auth)
                   ├─ /api/umba/*        → runtime:8080       (whoami, models, keys, entitlements)
                   ├─ /                → UMBA Console static files
                   └─ per-workspace UMBA engine (spawned child, 127.0.0.1:<random>)
                         │ OpenAI-compatible provider
                         ▼
                  runtime /api/v1/llm  → remote LLM gateway (or LiteLLM if enabled)
Compose network only: postgres (pgvector), runtime, customer-app
```

Only the gateway publishes a port, bound to `127.0.0.1` by default. Postgres, runtime, and customer-app have their host ports removed by the overlay (`ports: !reset []`).

## Prerequisites

- Docker Engine / Docker Desktop with Compose v2 (`!reset`/`!override` YAML tags; verified with Docker Compose v5.7.1)
- Git, `openssl`, `curl`, `python3`
- A Linux `umba` engine binary matching the container architecture (see step 1). The gateway image is `linux/amd64` or `linux/arm64` matching the binary you pass; tested build was arm64 on an Apple Silicon host.
- Sufficient disk and RAM for the images (`umba-gateway` image ≈ 0.9 GB; `backai-customer-app` image ≈ 1.5 GB; plus `backai-runtime` and `pgvector/pgvector:pg16`) and for runtime containers. A host with only ~3–4 GB RAM is not a realistic production target.

## Environment files

Two gitignored env files are used:

1. `.umba/backai/.env` — created by `umba/scripts/fetch-backai.sh` from the pinned BackAI `.env.example` (mode 600). The script sets `AF_STACK_MODE=saas`, `AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true` and generates random values for `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, and `AF_STACK_APP_DB_PASSWORD` when empty or placeholders. Review the remaining BackAI values if you plan to enable extra modules (not part of the minimal profile).
2. `deploy/.env` — your deployment settings, copied from `deploy/.env.example` (by `deploy.sh` on first run if missing). Recommended: `chmod 600 deploy/.env`.

| Variable | Default | Notes |
| --- | --- | --- |
| `UMBA_PUBLIC_URL` | `http://localhost:8088` | Set to your public HTTPS origin, e.g. `https://code.example.com`. Used for Better Auth URL/origins and gateway logging. |
| `UMBA_BIND_ADDR` | `127.0.0.1` | Keep loopback so only the TLS proxy exposes the gateway. |
| `UMBA_PORT` | `8088` | Host port for the gateway. |
| `UMBA_ENGINE_BIN` | `packages/cli/dist/cli-linux-x64/bin/opencode` | Linux engine binary inside the repo checkout; override to `...cli-linux-arm64...` on arm64 hosts. |
| `UMBA_DEFAULT_MODEL` | empty | Optional preferred BackAI model ID; must exist in the catalog. |
| `UMBA_EXTRA_MODELS` | empty | Optional JSON array of extra models (`umba/gateway/src/config.ts`). |
| `UMBA_ENGINE_UID_BASE` | `20000` | First Linux UID/GID for per-workspace engines (`base + workspace slot`). |
| `UMBA_MAX_PROMPT_CHARS` | `100000` | Prompt length limit enforced by the gateway. |
| `UMBA_LLM_ADAPTER` | `remote` | BackAI LLM gateway adapter. `remote` uses `UMBA_LLM_REMOTE_URL`; `litellm` requires also starting BackAI's LiteLLM service (not part of minimal profile). |
| `UMBA_LLM_REMOTE_URL` | empty | URL of a gateway speaking BackAI's `llm-chat-v1` remote protocol, reachable from the `runtime` container. `http://host.docker.internal:4320` works for the local mock LLM (dev only); use an `https://` URL in production. |
| `UMBA_LLM_REMOTE_TOKEN` | empty | Optional bearer token for the remote LLM gateway. |

`umba/scripts/deploy.sh` merges `.umba/backai/docker-compose.yml` (pinned BackAI) with `deploy/compose.yaml` under project name `umba`, loading both env files. The overlay sets `runtime` env (`AF_STACK_MODE=saas`, multi-tenancy, billing, `AF_STACK_SANDBOX_ADAPTER=e2b`, LLM adapter/URL/token), removes runtime volumes (including any Docker socket mount), drops `depends_on` extras, removes internal host ports, configures `customer-app` Better Auth URL/origins from `UMBA_PUBLIC_URL`, adds `extra_hosts: host.docker.internal:host-gateway` for the runtime, and adds the `gateway` service with the `umba-data` volume, healthcheck, and `127.0.0.1:${UMBA_PORT}:8088` port binding. `AF_STACK_SANDBOX_ADAPTER=e2b` without an E2B key means BackAI starts without a working sandbox and without access to `/var/run/docker.sock`; project commands run in the UMBA engine instead.

## Build and start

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
# edit: UMBA_PUBLIC_URL, UMBA_LLM_REMOTE_URL, UMBA_LLM_REMOTE_TOKEN, UMBA_ENGINE_BIN (for arm64)

# 4. Validate the merged compose config
umba/scripts/deploy.sh config >/dev/null

# 5. Build the UMBA gateway image (and optionally BackAI images)
umba/scripts/deploy.sh build gateway
# umba/scripts/deploy.sh build            # also builds postgres/runtime/customer-app from pinned BackAI

# 6. Start the minimal stack
umba/scripts/deploy.sh up -d postgres runtime customer-app gateway
# or: umba/scripts/deploy.sh up -d        # starts every service in the merged file
```

`deploy.sh` runs Docker Compose with `UMBA_REPO_ROOT` exported to the absolute repository path so the overlay's gateway build context resolves correctly even though the first compose file is BackAI's.

### What was verified on this machine

- `umba/scripts/deploy.sh config` exits 0 against the pinned BackAI checkout.
- `deploy/Dockerfile.gateway` builds successfully with an arm64 Linux engine binary, including the `/usr/local/bin/umba --version` assertion (`umba v0.0.0-main-202612171844`); image `umba-gateway:latest` ≈ 919 MB.
- Rebuilding BackAI images via `deploy.sh build runtime customer-app` did not complete on this resource-limited host (the `runtime` Go build ran >40 minutes and was terminated); pre-existing images from the pinned BackAI checkout were used for local E2E. See `KNOWN_LIMITATIONS.md` for the executed/not-executed matrix.
- Full container stack startup followed by browser/E2E testing was not executed on this host. The same gateway code, engine binary, and BackAI services were exercised end-to-end with the gateway run from source and BackAI run locally (see `LOCAL_DEVELOPMENT.md`, 18 E2E checks).

## Health checks and logs

- Gateway: `GET /api/umba/health` calls BackAI runtime `/api/v1/auth/whoami` with a 2.5 s timeout; returns `200 {"status":"ok","backai":true}` or `503 {"status":"degraded","backai":false}`. Used by the image `HEALTHCHECK` and the compose healthcheck (30 s interval, 5 s timeout, 20 s start period, 3 retries).
- `umba/scripts/deploy.sh ps` shows container health; `docker inspect --format '{{json .State.Health}}' umba-gateway-1` shows probe history.
- Gateway logs are JSON lines on stdout/stderr (no request bodies or secrets; includes workspace/project IDs and engine lifecycle events). View with `umba/scripts/deploy.sh logs -f gateway`.
- Engine logs: `$UMBA_DATA_DIR/logs/engine-<workspaceId>.log` inside the `umba-data` volume (`/data/logs/...` in the container).
- BackAI services log to Docker (`umba/scripts/deploy.sh logs -f runtime customer-app postgres`). Configure Docker log rotation (`json-file` `max-size`/`max-file`) in the daemon or compose to bound disk use.

## HTTPS and reverse proxy

The gateway speaks plain HTTP on loopback. Terminate TLS with a reverse proxy on the same host and proxy to `127.0.0.1:${UMBA_PORT}`:

- Caddy example:

  ```caddy
  code.example.com {
    reverse_proxy 127.0.0.1:8088
  }
  ```

- Set `UMBA_PUBLIC_URL=https://code.example.com` in `deploy/.env` before starting/recreating `runtime`, `customer-app`, and `gateway`.
- The proxy should preserve the `Host` header and `X-Forwarded-Proto`/`X-Forwarded-For`; the gateway forwards cookies, origin, referer, and `x-forwarded-*` to customer-app for Better Auth.
- Restart after changing `UMBA_PUBLIC_URL`: `umba/scripts/deploy.sh up -d --force-recreate runtime customer-app gateway`.
- Do not expose port 8088 directly to the internet; the gateway intentionally has no TLS listener. TLS setup was not executed in V1 tests (see `KNOWN_LIMITATIONS.md`).

## Persistence and backup

Persistent data lives in three places:

| Data | Location | Contents |
| --- | --- | --- |
| Workspaces, projects, SQLite registry, engine logs | Docker volume `umba_umba-data`, mounted at `/data` in `gateway` | `umba.sqlite` (workspace/project rows, per-workspace BackAI engine API key and engine Basic Auth password, mode 0600), `workspaces/<workspaceId>/{home,tmp,projects/<slug>}`, `logs/` |
| BackAI database | Docker volume `umba_postgres-data` (Postgres data dir) | tenants, users, API keys, billing/entitlements, `suite_cost_events` usage ledger |
| Configuration and secrets | `.umba/backai/.env`, `deploy/.env` (host files, both gitignored) | BackAI AUTH/KMS/app DB secrets, deployment settings |

Note: `umba_minio-data` is declared by the base BackAI compose file but MinIO is not started in the minimal profile.

Backup procedure (not yet exercised in V1):

1. Stop writes or the stack: `umba/scripts/deploy.sh down` (volumes are preserved).
2. Archive the gateway volume: `docker run --rm -v umba_umba-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/umba-data-$(date +%F).tgz -C /data .` (or back up `/data` from a maintenance container of your choice).
3. Dump Postgres (inside the container, using the superuser defined by the pinned BackAI compose file, `afstack`): `umba/scripts/deploy.sh exec -T postgres pg_dumpall -U afstack > backai-$(date +%F).sql` (dumps both databases created by the BackAI init script, `afstack` and `agentfield`).
4. Securely archive `.umba/backai/.env` and `deploy/.env` separately from the data backups; the Postgres dump contains tenant data and `umba-data` contains workspace engine keys.
5. Restore by recreating volumes, unpacking the archive, starting only Postgres, importing the SQL dump, then starting the rest. Because the SQLite registry holds workspace IDs that match workspace directories and BackAI engine keys, restore both consistently.
6. Restart with `umba/scripts/deploy.sh up -d`.

## Secrets handling

- Never commit `deploy/.env` or `.umba/backai/.env`; both are gitignored. Keep mode 600.
- `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, `AF_STACK_APP_DB_PASSWORD` are generated with `openssl rand` by `fetch-backai.sh`; rotate by updating the env file and recreating the stack (rotating `AF_STACK_KMS_KEY` may affect encrypted tenant secrets — verify with BackAI docs before rotating in production).
- The pinned BackAI compose file creates the Postgres superuser `afstack` with the development password `afstack` and a restricted `afstack_app` role whose password comes from `AF_STACK_APP_DB_PASSWORD`. The superuser credential is upstream-owned and not overridden by the V1 overlay; Postgres is not published to the host (`ports: !reset []`), so this credential is only reachable on the compose network. For a hardened production deployment, override the Postgres superuser password before first initialization (changing it afterwards requires `ALTER ROLE` inside Postgres) or run BackAI's database on a separately managed instance — this is not automated in V1.
- Tenant workspace engine keys are minted through BackAI `/api/v1/me/keys` with scopes `llm:read`, `llm:write`, stored only in SQLite (`umba.sqlite`, mode 0600) and in the engine's in-memory config; the gateway never returns them in any API response or log.
- API keys created by users from the console come from BackAI `/api/v1/me/keys`; the secret is returned once to the signed-in user for display/copy and can be revoked. The console persists only UI selection IDs (workspace/project/session/model) in `localStorage`, no tokens or secrets.
- Engine Basic Auth passwords are random 48-hex strings per workspace generated in `engine.ts` (via `randomBytes(24)`), passed to the engine via environment variables and held in SQLite for gateway-to-engine calls.
- Do not enable BackAI's dashboard/AgentField/LiteLLM/MinIO services without reviewing their own exposure and secret configuration; they are outside the V1 minimal profile.

## First-run journey

1. Open the public URL → UMBA Console sign-in screen (sign in / create account).
2. Create account (email + password + name) → BackAI customer-app creates user/session; gateway auto-provisions a tenant workspace named `Default workspace` and mints a scoped BackAI tenant key for its engine.
3. Land in the console: workspace selector, projects list, models loaded from BackAI (`/api/umba/models`), plan/entitlements and tenant/user IDs under Account, API keys under API keys.
4. Create a project (name prompt) → git repository initialized under the workspace with `README.md` and an initial commit.
5. Open/new an engineering session → gateway starts the workspace's UMBA engine on a loopback port and creates a session on it (default model from BackAI catalog, or chosen authorized model).
6. Send a prompt → engine calls the BackAI LLM gateway with the workspace's tenant key → response streams into the console (tool calls, file edits, permission requests shown when the engine emits them).
7. Inspect Files (read-only preview), Git (status + working diff), session list; manage sessions (rename via prompt title, delete) and projects; create/revoke API keys; sign out/in.

## Lifecycle: Create → Develop → Build/test → Containerize → Orchestrate → Deploy/operate

- **Create**: upstream OpenCode source at the pinned commit is imported as the root snapshot of a clean single-root `main` history (commits authored by `ivonexauce`); remotes are `origin` (UMBA repository) and `upstream` (anomalyco/opencode), with the full upstream history kept locally on the `upstream-history` branch.
- **Develop**: minimal branding applied upstream files; gateway, console, mock LLM, scripts, deploy overlay, and tests added under `umba/`, `deploy/`, `docs/`.
- **Build/test**: engine binaries compiled with Bun (`packages/cli`); gateway unit tests (`cd umba/gateway && bun test`); end-to-end `umba/scripts/e2e-gateway.sh`; root `bun run check`.
- **Containerize**: `deploy/Dockerfile.gateway` builds the gateway image with Bun, git, util-linux (`setpriv`), curl, the console, and the compiled Linux engine binary; BackAI services use their pinned Dockerfiles.
- **Orchestrate**: single-host Docker Compose overlay (`deploy/compose.yaml` + wrapper). No Kubernetes manifests are included in V1; the images are plain OCI images that can be scheduled later. The overlay strips privileged mounts/host ports from the BackAI base stack.
- **Deploy/operate**: operator supplies TLS reverse proxy and DNS; secrets live in gitignored env files; health endpoints, Docker healthchecks, structured logs, named volumes, and backup guidance above cover day-2 operation.
