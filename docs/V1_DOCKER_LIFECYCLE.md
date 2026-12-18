# UMBA CODE V1 Docker Lifecycle

## Scope

Docker support has two layers:

1. **Deployment lifecycle** — `deploy/` and `umba/scripts/` provide a reproducible single-host Compose stack (gateway + pinned BackAI minimal services), optional development and production overlays, a hardened gateway image, and health/logging/operations guidance.
2. **Developer lifecycle assistance inside the desktop app** — the optional `umba-lifecycle` plugin exposes allow-listed Docker/Compose diagnostics and actions (version, containers, images, volumes, networks, logs, compose config, build/run/up/stop/down/remove) with explanations and explicit confirmations. It is optional; the desktop application does not require Docker to run.

Docker is never exposed to the coding agent through a mounted Docker socket: the gateway image contains no Docker CLI or socket, the Compose overlay resets runtime volumes, and BackAI's sandbox adapter is set to `e2b` without a key (gracefully disabled; project shell commands run in the workspace-scoped UMBA engine).

## Deployment components

| Path | Purpose |
| --- | --- |
| `deploy/Dockerfile.gateway` | Bun 1.4 image with `ca-certificates`, `curl`, `git`, `util-linux` (`setpriv`), compiled Linux UMBA engine binary (`/usr/local/bin/umba`), gateway source and console. Default `UMBA_HOST=0.0.0.0`, `UMBA_PORT=8088`, `UMBA_DATA_DIR=/data`, `UMBA_BIN=/usr/local/bin/umba`; `VOLUME /data`; `HEALTHCHECK` via `/api/umba/health`. |
| `deploy/compose.yaml` | Base overlay over pinned `.umba/backai/docker-compose.yml`: only `postgres`, `runtime`, `customer-app`, `gateway` active; remaining BackAI services (`minio`, `litellm`, `agentfield`, `dashboard`, `supportdesk-agent`) moved to explicit `umba-excluded` profile with host ports/volumes reset. Runtime env `AF_STACK_MODE=saas`, multi-tenancy and billing on, sandbox `e2b`, LLM adapter/remote URL/token from env, runtime volumes reset (no Docker socket), BackAI internal ports reset, Better Auth URL/trusted origins from `UMBA_PUBLIC_URL`, `extra_hosts: host.docker.internal:host-gateway`, gateway port published on `${UMBA_BIND_ADDR:-127.0.0.1}:${UMBA_PORT:-8088}:8088`, named volume `umba-data:/data`, healthcheck (30 s interval, 5 s timeout, 20 s start, 3 retries), `restart: unless-stopped`. |
| `deploy/compose.dev.yaml` | Optional development overlay: gateway source/console/package/tsconfig bind-mounted read-only and run with `bun --watch run src/server.ts`; runtime/customer-app/postgres ports published on loopback (`127.0.0.1:${UMBA_DEV_*_PORT}`, defaults 18080/13400/15433); `mock-llm` service (Bun 1.4, read-only, `no-new-privileges`, `cap_drop: ALL`, tmpfs `/tmp`, healthcheck) replaces the remote LLM at `http://mock-llm:4320`. Explicitly not for shared/production use. |
| `deploy/compose.prod.yaml` | Optional production hardening overlay: `UMBA_PUBLIC_URL` required with `:?` interpolation (must be HTTPS; also enforced in `deploy.sh`); gateway `read_only: true`, tmpfs `/tmp`, `security_opt: no-new-privileges:true`, `cap_drop: ALL` and `cap_add` only `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `KILL`, `SETGID`, `SETUID` (minimum for per-workspace UID switching/ownership); JSON log rotation (`max-size: 10m`, `max-file: 5`) on gateway, postgres, runtime, customer-app. |
| `deploy/.env.example` | Documented deployment environment: `UMBA_PUBLIC_URL`, bind addr/port, `UMBA_DEPLOY_PROFILE`, `UMBA_COMPOSE_PROJECT`, model options, UID base, prompt limit, `UMBA_PROVIDER_ENCRYPTION_KEY`, desktop-auth client/redirect/TTLs, dev loopback ports, LLM adapter/remote URL/token. |
| `umba/scripts/fetch-backai.sh` | Clones pinned BackAI into gitignored `.umba/backai`, checks out pinned commit, creates `.umba/backai/.env` mode 600, sets SaaS/multi-tenancy/billing and generates random auth secret, KMS key and app DB password when empty/placeholders. |
| `umba/scripts/deploy.sh` | Requires `docker` and `.umba/backai/docker-compose.yml`; creates `deploy/.env` from example if missing; exports `UMBA_REPO_ROOT`; selects overlay by `UMBA_DEPLOY_PROFILE` (`base`/unset, `dev`, `prod`; unknown rejected); for `prod` requires `UMBA_PUBLIC_URL` from env or `deploy/.env` to start with `https://`, otherwise exits with: `The prod profile requires UMBA_PUBLIC_URL to be an https:// origin (set it in deploy/.env or the environment).` Runs `docker compose -p ${UMBA_COMPOSE_PROJECT:-umba} --env-file deploy/.env --env-file .umba/backai/.env -f .umba/backai/docker-compose.yml -f deploy/compose.yaml [overlay] "$@"`. |

## Desktop plugin Docker lifecycle (`packages/desktop/plugins/umba-lifecycle`)

Manifest: id `umba-lifecycle`, version 1.0.0, contract `1.21`, capability `process`, global stores `projectDir`, `environment`, `kubernetesContext`, settings page `umba-lifecycle` and search entries for project folder/environment/context.

### Allowed actions

| Read-only (no confirmation) | Mutating / destructive (explicit confirmation) |
| --- | --- |
| `version` (`docker --version`), `compose-version` (`docker compose version`), `info` (`docker info --format {{.ServerVersion}}`), `ps`, `images`, `volumes`, `networks`, `inspect <container>`, `container-logs <container> [lines]`, `compose-config <file>` (`config --quiet`), `compose-ps <file>`, `compose-logs <file> [service] [lines]` | `build` (`docker build -f <dockerfile> -t <tag> <context>`), `run` (`docker run --rm -d --name ... [-p ...] [--env-file ...] <image>`), `compose-build <file> [service]`, `compose-up <file> [service]` (`up -d`), `stop <container>`, `compose-stop <file> [service]`, `compose-down <file>` (`down` — **no `--volumes`**, named volumes kept; destructive), `remove-container`, `remove-volume`, `remove-network` (destructive). |

Safety properties implemented and tested:

- **No arbitrary shell/flags**: every action maps to a fixed argv array built by `docker.js`; action names outside the allow-list fail; values are validated by `guard.js` (names, image/tag, relative paths without `..`/absolute escapes, ports, tails, project directory, environment) and passed as argv entries to `Process.RunAsync` — no shell string interpolation.
- **Explanations before execution**: `describePlan` returns a human explanation, a safely quoted display command (`commandLine`), and warnings when relevant. The UI has an explicit Preview step and shows the explanation/command before Run.
- **Confirmation levels**: `guard.makePlan` sets `confirmation: "none"` for read-only actions, `"confirm"` for mutating/destructive actions, and `"production"` when the action is mutating/destructive **and** either environment is `production` or `context`/`namespace` looks production-like (regex matches prod/production tokens). `guard.authorizePlan` rejects unconfirmed runs; `"production"` requires the user to type `production` exactly (case-insensitive trimmed) via the dialog; `"confirm"` requires explicit acceptance. The controller also enforces one running action at a time and blocks execution after dispose.
- **Output handling**: results include exit code, timeout flag, stdout/stderr; output is truncated to 6000 characters; success is reported only when `ok === true`, exit code `0`, and `timedOut === false`; timeouts/errors are surfaced as failures with explanation.
- **Project scope**: commands run in the validated `projectDir` (default empty means process default; settings save validates absolute path) with a timeout per action (build/compose-build/compose-up up to 600–900 s in the plan); mutating operations target only the user-supplied names/paths after validation.
- **No Docker socket or credential UI**: the plugin never asks for Docker credentials and never mounts/exposes `/var/run/docker.sock`; it uses the user's local Docker CLI/daemon permissions. Docker-in-Docker or remote daemon configuration is outside the plugin.

### Plugin verification

- `umba/tests/desktop-lifecycle-plugin.test.ts`: 21 tests covering read-only diagnostics argv, build/run allow-listed flags without shell/socket exposure, compose lifecycle validation, destructive cleanup preserving named volumes and requiring confirmation, action/input rejection (unknown actions, unsafe names, credential-shaped inputs), production detection/typed confirmation, `authorizePlan` gating, plan explanation/escaped command display, strict result summarization (success only with ok/code 0/no timeout), controller preview/start/confirmation/error/dispose flows, settings normalization, credential-free manifest/Helm values generation, and complete I18n key/label coverage. (Some tests cover Kubernetes; see `V1_KUBERNETES_LIFECYCLE.md`.)
- `umba/tests/desktop-deploy.test.ts`: 9 tests covering Compose base/dev/prod invariants, exclusions, runtime volume/port resets, no Docker socket exposure, mock-llm hardening, env example keys, prod HTTPS requirement/error, `deploy.sh` profile selection/missing BackAI behavior with fake `docker`, shell syntax checks, manifest/chart invariants, and default file-path resolution.
- `cd umba && bun test` passes 131 tests total; desktop guardrails pass 14/14.

## Verification performed (2026-12-18)

- `UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh config --quiet` → exit 0.
- `UMBA_DEPLOY_PROFILE=dev umba/scripts/deploy.sh config --quiet` → exit 0.
- `UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com umba/scripts/deploy.sh config --quiet` → exit 0.
- `UMBA_DEPLOY_PROFILE=prod` without HTTPS/origin is tested to fail with the documented error; `deploy.sh` with missing `.umba/backai/docker-compose.yml` exits with `BackAI source missing; run umba/scripts/fetch-backai.sh first`.
- Locally running services during the audit: `backai-postgres-1` (host 5433), `backai-runtime-1` (8080), `backai-customer-app-1` (34000), mock LLM on 4320, and the gateway run from source on `127.0.0.1:8088`. Health endpoint returned `{"status":"ok","backai":true}`; console `/` returned 200; live desktop-auth flow and API checks passed.
- Previously recorded V1 verification (in `docs/DEPLOYMENT.md` / `docs/KNOWN_LIMITATIONS.md`): `deploy/Dockerfile.gateway` built an arm64 image (`umba-gateway:latest` ≈ 919 MB) with the cross-compiled Linux engine binary and build-time `umba --version` assertion; full Compose `up` via the overlay and BackAI image rebuilds were **not** completed on this constrained host (the BackAI `runtime` Go build ran >40 minutes before termination; prebuilt BackAI images from the pinned checkout were used for local tests).

## Not verified / limitations

- **Full Compose stack build/start** (`deploy.sh build` for BackAI services and `deploy.sh up -d postgres runtime customer-app gateway`) was not executed end-to-end on this host. The `dev` and `prod` overlays were rendered/validated statically and via tests; full Compose `up` not launched. The **gateway hardening flags were runtime-tested**: a real `umba-gateway` container with current source/console mounted read-only reached `healthy`, returned health `{"status":"ok","backai":true}`, strict security headers (CSP/HSTS/X-Frame-Options DENY/nosniff/Permissions-Policy), rejected Basic+cookie with `401 INVALID_TOKEN` and cookie-only with `401 UNAUTHENTICATED` (no cookie fallback), rejected invalid `/desktop-auth/authorize` params with `400`, and showed read-only rootfs, six capabilities (CHOWN/DAC_OVERRIDE/FOWNER/KILL/SETGID/SETUID), `no-new-privileges`, isolated network and tmpfs `/data`/`/tmp`. Evidence: `docs/evidence/v1-phase2/docker-gateway/runtime-probe.txt`.
- **Desktop plugin Docker actions** were verified with unit tests using fake process runners and planning tests, not clicked through a built desktop app with a live Docker daemon. Docker CLI version observed on this host: Docker Compose v5.7.1.
- **Docker image build** of the gateway was not rebuilt in this pass (previous build recorded in docs). No signed/pushed registry images are provided.
- **TLS/reverse proxy** for `prod` is operator-provided and not configured/executed here. Port 8088 exposes plain HTTP and must stay on loopback behind TLS proxy.
- **Postgres superuser**: pinned BackAI compose still defines `afstack`/`afstack`; internal-only in this overlay but not rotated automatically. Hardened production must override/rotate before first initialization or use a managed database.
- **BackAI build resource profile**: the pinned BackAI images build heavy Go/Next services; provision adequate RAM/disk (the dev host with 8 GiB RAM / ~14 GiB free disk could not finish it in earlier work).
- **Backups/restore** procedure in `docs/DEPLOYMENT.md` is documented only and was not executed.

## Operations guidance (unchanged from `docs/DEPLOYMENT.md`)

- Health: `GET /api/umba/health` (checks BackAI `whoami`, 2.5 s timeout; 200 `{"status":"ok","backai":true}` or 503 degraded). Use `deploy.sh ps`/`docker inspect` for health state.
- Logs: gateway structured JSON on stdout/stderr (no prompt text/tokens/passwords); engine logs in `umba-data` volume at `/data/logs/engine-<workspaceId>.log`; prod overlay rotates Docker JSON logs (10 MB × 5 per service).
- Persistence: `umba_umba-data` (SQLite registry with plaintext workspace engine keys/engine passwords mode 0600, workspace projects/home/tmp, logs), `umba_postgres-data` (BackAI DB), gitignored `.umba/backai/.env` and `deploy/.env`. Back up the SQLite volume, Postgres dump, and env files consistently; protect backups as secrets.
- Services excluded from the minimal profile (`umba-excluded`): BackAI dashboard, AgentField, LiteLLM, MinIO, SupportDesk agent. Enabling them requires reviewing their own exposure/secrets and is unsupported in the minimal profile.
