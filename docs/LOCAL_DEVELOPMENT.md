# Local Development

This guide covers developing UMBA CODE from source: running the rebranded engine, the UMBA gateway, the UMBA Console, and the pinned BackAI services locally. Paths are relative to the repository root.

## Prerequisites

- Bun 1.4.x (`packageManager` is `bun@1.4.4`; verified with Bun 1.4.5)
- Git
- Docker (Docker Desktop or compatible engine) for the BackAI services
- `curl`, `python3`, `openssl` for the helper and end-to-end scripts
- A Linux engine binary when running the gateway inside Docker; a native binary for running the gateway from source on your workstation
- Optional: `helm` and `kubectl` only for validating/using the advanced Kubernetes/Helm artifacts
- Native desktop (Rune) work additionally requires Cargo/Rust and PowerShell (`pwsh`) on Windows; see `packages/desktop/AGENTS.md` and `CONTRIBUTING.md` (not available in every development host; see `KNOWN_LIMITATIONS.md`)

## Install dependencies

```bash
bun install
```

## Run the rebranded engine from source

```bash
bun run dev
```

This starts the TUI directly from `packages/cli/src/index.ts` with the UMBA CODE theme (`umba`), splash, and strings. Engine behavior is upstream OpenCode. Without a configured provider it uses the local engine defaults; point it at BackAI by configuring an OpenAI-compatible provider (see `docs/SAAS_INTEGRATION.md`).

See `docs/V1_DESKTOP_UI_REPORT.md` and `docs/V1_PRODUCT_ARCHITECTURE_AUDIT.md` for how the desktop-first desktop product (Rune) and its `umba-account` / `umba-lifecycle` plugins fit alongside the engine and gateway.

## Build standalone engine binaries

The gateway spawns the CLI as a server process (`<binary> serve --hostname 127.0.0.1 --port <port>`), so it needs a compiled binary.

Native binary for your workstation (macOS arm64 in tests):

```bash
cd packages/cli
bun run build --single --skip-web-ui
# produces dist/cli-darwin-arm64/bin/opencode (path depends on host OS/arch)
./dist/cli-darwin-arm64/bin/opencode --help   # header: "UMBA CODE command line interface", usage: "umba <subcommand> ..."
./dist/cli-darwin-arm64/bin/opencode --version
```

`--skip-web-ui` skips embedding the desktop Rune web bundle (`packages/desktop/target/web`), which is not needed for the CLI/server. The build script clears `packages/cli/dist` first, so copy a binary aside if you need to keep it.

Cross-compile the Linux engine for the gateway container (from an Apple Silicon macOS host in tests):

```bash
cd packages/cli
OPENCODE_TARGET=linux-arm64 bun run build --skip-web-ui --skip-install
# output: packages/cli/dist/cli-linux-arm64/bin/opencode (~244 MB, ELF aarch64)
```

For x86_64 Linux hosts use `OPENCODE_TARGET=linux-x64` (`dist/cli-linux-x64/bin/opencode`, ~250 MB, ELF x86-64). The default in `deploy/compose.yaml` is `cli-linux-x64`; set `UMBA_ENGINE_BIN=packages/cli/dist/cli-linux-arm64/bin/opencode` for arm64 hosts. `--skip-install` avoids running the cross-platform `bun install` for optional native packages, which is fine for the engine build.

## Run the BackAI minimal stack locally

BackAI is not vendored. `umba/scripts/fetch-backai.sh` clones the pinned commit into `.umba/backai` (gitignored) and prepares `umba`-only settings:

```bash
./umba/scripts/fetch-backai.sh
```

- Clones `https://github.com/Agent-Field/BackAI.git` and checks out `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`.
- Copies `.umba/backai/.env.example` to `.umba/backai/.env` (mode 600) if missing and sets `AF_STACK_MODE=saas`, `AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true`.
- Fills random `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY` (hex, 32 bytes), and `AF_STACK_APP_DB_PASSWORD` (hex, 24 bytes) when they are empty or still placeholders. Re-running keeps existing values and generated secrets.

Then prepare `deploy/.env`:

```bash
cp deploy/.env.example deploy/.env
# edit deploy/.env:
#   UMBA_PUBLIC_URL=http://localhost:8088
#   UMBA_BIND_ADDR=127.0.0.1
#   UMBA_PORT=8088
#   UMBA_LLM_ADAPTER=remote
#   UMBA_LLM_REMOTE_URL=http://host.docker.internal:4320   # local mock LLM (dev only)
#   UMBA_ENGINE_BIN=packages/cli/dist/cli-linux-arm64/bin/opencode   # on arm64 hosts
```

Validate the merged compose configuration at any time (does not start containers):

```bash
umba/scripts/deploy.sh config
```

`umba/scripts/deploy.sh` wraps `docker compose -p ${UMBA_COMPOSE_PROJECT:-umba} --env-file deploy/.env --env-file .umba/backai/.env -f .umba/backai/docker-compose.yml -f deploy/compose.yaml [overlay]`, exporting `UMBA_REPO_ROOT` as the absolute repo path and selecting an optional overlay from `UMBA_DEPLOY_PROFILE`:

- `base` (or unset): minimal profile — only `postgres`, `runtime`, `customer-app`, and `gateway`; BackAI's dashboard, AgentField, LiteLLM, MinIO, SupportDesk agent and sidecars are moved to the explicit `umba-excluded` profile. Internal BackAI ports and runtime volumes (including the Docker socket) are reset; the gateway binds `127.0.0.1:${UMBA_PORT:-8088}`.
- `dev`: adds read-only gateway source watch mounts, loopback BackAI ports (`UMBA_DEV_RUNTIME_PORT` 18080, `UMBA_DEV_CUSTOMER_APP_PORT` 13400, `UMBA_DEV_POSTGRES_PORT` 15433), and a hardened `mock-llm` service for local model responses. Never use for shared/production deployments.
- `prod`: requires `UMBA_PUBLIC_URL` as an `https://` origin; adds gateway read-only root filesystem, tmpfs `/tmp`, `no-new-privileges`, capability drop `ALL` plus the minimal six capabilities needed for workspace ownership/`setpriv` UID switching, and JSON log rotation. See `DEPLOYMENT.md` and `V1_DOCKER_LIFECYCLE.md` for build/start steps and `KNOWN_LIMITATIONS.md` for what has and has not been executed on the development machine.

## Run the gateway from source (local E2E workflow used in V1)

The V1 integration tests ran the gateway directly with Bun against a local BackAI stack and the repository mock LLM:

1. Start the minimal BackAI services (postgres, runtime, customer-app) with the runtime configured for `AF_STACK_MODE=saas`, `AF_STACK_MODULE_MULTI_TENANCY=true`, `AF_STACK_MODULE_BILLING=true`, `AF_STACK_SANDBOX_ADAPTER=e2b`, `AF_STACK_LLM_GATEWAY_ADAPTER=remote`, and `AF_STACK_LLM_REMOTE_URL=http://host.docker.internal:4320` (plus `extra_hosts: host.docker.internal:host-gateway` on Linux). In the local test harness the services were published on `localhost:8080` (runtime) and `localhost:34000` (customer-app); the compose overlay keeps them internal-only.
2. Start the deterministic mock LLM (development/test only):

   ```bash
   bun umba/dev/mock-llm.ts    # listens on MOCK_LLM_PORT, default 4320
   ```

3. Start the gateway from source:

   ```bash
   cd umba/gateway
   UMBA_HOST=127.0.0.1 UMBA_PORT=8088 UMBA_DATA_DIR=/tmp/umba-test-data \
   BACKAI_RUNTIME_URL=http://localhost:8080 \
   BACKAI_CUSTOMER_APP_URL=http://localhost:34000 \
   UMBA_BIN=/path/to/umba \
   UMBA_DISABLE_MODELS_FETCH=true \
   UMBA_PROVIDER_ENCRYPTION_KEY=<base64-encoded 32 bytes, optional but recommended> \
   bun run src/server.ts
   ```

   `UMBA_PROVIDER_ENCRYPTION_KEY` encrypts provider API keys at rest in SQLite (and stored BackAI session cookies/code copies used by desktop-auth). Without it, keys are derived per random salt (functional but weaker; set it for production). `UMBA_PUBLIC_URL` (default `http://localhost:8088`) is used for desktop-auth callback URLs and same-origin checks; `UMBA_DESKTOP_*` lifetime variables have defaults documented in `DEPLOYMENT.md`.
4. Open `http://localhost:8088` (use `localhost`, not `127.0.0.1`, so the local BackAI Better Auth trusted origins and cookies match). The gateway serves the retained console at `/`, the branded desktop-account handoff at `/desktop-auth/authorize?...`, `/desktop-auth/callback`, and the desktop-auth API under `/api/desktop-auth/*`. Health is `GET /api/umba/health`.

The gateway stores its SQLite registry, desktop-auth tables and workspace files under `UMBA_DATA_DIR`; engine logs are written to `$UMBA_DATA_DIR/logs/engine-<workspaceId>.log`. Data created in `/tmp/umba-test-data` is disposable test data, not part of the repository. Local runtime directories such as `umba/data/` and `umba/gateway/data/` are untracked/test data and must not be committed.

## Mock LLM (development only)

`umba/dev/mock-llm.ts` implements BackAI's remote `llm-chat-v1` protocol for offline tests without provider API keys. It:

- streams deterministic assistant text;
- when tools are offered, makes one `shell` tool call that creates `hello.txt` containing `hello from umba`, then summarizes after the tool result;
- supports `ECHO: <text>` prompts to echo text and `Explain only:` prompts to answer without tool calls.

It is not a real model and is not part of the production deployment.

## Unit tests

Run all UMBA + gateway Bun tests from the `umba` directory:

```bash
cd umba
bun test            # 131 tests across 10 files (2026-12-18)
bun test tests      # desktop plugins, branding, deploy/K8s/Helm: 73 tests, 4 files
cd gateway && bun test   # gateway: 58 tests, 6 files
```

- `umba/gateway/test`: request validation helpers (`safeRelativePath`, `requireString`, `optionalString`, `readJson`, `slugify`, UUID/session ID checks, path/query encoding), BackAI cookie sanitization and model selection, console static-asset security invariants (no `innerHTML`/inline handlers, CSP-compatible self-hosted assets, manifest/logo presence), provider management (`validateProviderId`, `validateProviderPackage`, `validateProviderSettings`, `validateProviderModels`, `resolveModelRef`), and the desktop-auth broker (`desktop-auth.test.ts`: PKCE/state/PKCE-vector, one-time code/token hashing/encryption, refresh rotation/reuse revocation, logout/revoke, branded escaped pages, cross-origin rejection, input validation, invalid-bearer no cookie fallback).
- `umba/tests` (desktop plugin/branding/deploy tests live here because `packages/desktop/AGENTS.md` prohibits automated Rust tests in `packages/desktop`):
  - `desktop-account-plugin.test.ts` — account plugin PKCE/flow secrets, gateway URL rules, authorize URL, token response validation, OS secure-store fail-closed behavior and remote revoke, refresh/restore/network failure, polling states/denial/expiry/consumed, dispose, snapshots never contain token material.
  - `desktop-lifecycle-plugin.test.ts` — Docker/Compose and Kubernetes/Helm allow-listed argv plans, rejection of unknown actions/unsafe names/credential-shaped inputs, read-only vs confirm vs typed `production` confirmation, `authorizePlan` gating, result success criteria (`ok === true`, exit 0, no timeout), output truncation, preview/explain command display, controller flows, credential-free manifest/Helm values generation, i18n completeness.
  - `desktop-branding.test.ts` — navy/cream/gold SVG marks and favicon palette, PNG/ICO/ICNS dimensions/readability, README banners, theme `oc-2` UMBA CODE tokens, locale `UMBA CODE` reference counts (`rune/en.json` 50, `official/en.json` 83), PWA/web manifests, build/package/installer metadata with preserved upstream identifiers, Rust user-visible strings/links, updater feed risk documentation.
  - `desktop-deploy.test.ts` — Compose base/dev/prod invariants (excluded services, reset ports/runtime volumes/no Docker socket, loopback gateway bind, prod read-only rootfs/cap drop/no-new-privileges/https `UMBA_PUBLIC_URL` requirement/error, log rotation), `.env.example` keys, `deploy.sh` profile selection and missing-BackAI errors with fake `docker`/stubs, `bash -n` syntax, Kubernetes manifest and Helm chart defaults/template invariants, lifecycle plugin default deploy paths.

Desktop workspace guardrails (required for `packages/desktop` changes; no automated Rust tests exist there by policy):

```bash
cd packages/desktop && bash scripts/guardrails.sh   # -> guardrails: ok (14/14 passed)
```

See `packages/desktop/AGENTS.md` and `packages/desktop/crates/opencode-plugin-spec/docs/api.md` for plugin contract `1.21` and manifests (`plugin.toml`). Native Rune desktop builds require the additional environment noted in `CONTRIBUTING.md` / `KNOWN_LIMITATIONS.md`.

## End-to-end gateway test

With the gateway and BackAI running (locally or via Docker; verified runs previously used gateway from source against local BackAI and mock LLM):

```bash
./umba/scripts/e2e-gateway.sh                 # provider + isolation API checks
UMBA_E2E_PROMPT=1 ./umba/scripts/e2e-gateway.sh   # + 2 agent tool-call checks = 25 total
```

Environment: `UMBA_BASE_URL` (default `http://localhost:8088`). The script creates two fresh tenants per run (`e2e-<timestamp>-a@umba.test`, `-b@umba.test`, password `password1234` in the test backend's database) and verifies:

1. gateway health reports BackAI reachable;
2. anonymous `/api/umba/me` returns `401 UNAUTHENTICATED`;
3. sign-up yields a BackAI tenant session and entitlements;
4. first workspace auto-provisioned with a tenant engine key;
5. authorized model catalog loaded (11 models, default `openrouter/qwen/qwen-2.5-72b-instruct`);
6. project created with isolated git repository;
7. engineering session created on the engine;
8. session list includes the session;
9. unauthorized model rejected with `400 MODEL_NOT_ALLOWED`;
10. path traversal rejected with `400 VALIDATION_FAILED`;
11. project file listing;
12. file preview of `README.md`;
13. git status from the engine;
14. tenant API keys listed from BackAI;
15. cross-tenant workspace access returns `404 WORKSPACE_NOT_FOUND`;
16. cross-tenant session prompt returns `404`;
17. workspace provider list starts empty;
18. workspace provider created (provider ID, package, settings, models);
19. provider list returns masked settings (API key masked as `***<last4>`);
20. provider get returns the created provider;
21. provider update deactivates/activates a provider;
22. cross-tenant provider access returns `404`;
23. provider delete removes the provider;
24. (prompt mode) agent prompt streams a tool-using assistant response;
25. (prompt mode) the deterministic mock tool call created `hello.txt`.

## Browser smoke test and V1 UI audit

The console was exercised in a real browser (in-app browser against `http://localhost:8088`): sign-up → auto workspace/project creation → session prompt → tool call file creation → Files preview → Git status/diff → API keys modal (create/list) → Account modal (tenant/entitlements/models) → sign out → sign in again with workspace restored. No console errors were observed. This was a manual verification, not an automated browser test suite.

The desktop-first iteration also captured four 1600×1200 viewport screenshots of the gateway-served browser surfaces (`/`, `/desktop-auth/authorize` sign-in and create-account tabs, `/desktop-auth/callback` verified) and exercised a live sign-up → callback → PKCE exchange → refresh rotation/reuse → logout flow via the desktop-auth API; see `docs/evidence/v1-ui-audit/README.md`. The real macOS arm64 Rune binary was built and rendered offscreen fixture scenes under `docs/evidence/v1-phase2/native-desktop/` (window title and UMBA Account/settings entries confirmed via live element tree); interactive native clicks, OS keychain dialogs, installers, and updater UI were not exercised. |

## Deployment artifact validation

```bash
UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh config --quiet
UMBA_DEPLOY_PROFILE=dev umba/scripts/deploy.sh config --quiet
UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com umba/scripts/deploy.sh config --quiet

helm lint deploy/charts/umba-code
helm template umba-code deploy/charts/umba-code >/dev/null
kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml   # dry-run validates the manifest; a live kind deployment was also verified (1/1 rollout, health 200, strict 401, read-only rootfs, six caps, NoNewPrivs 1; cleaned up) — see docs/evidence/v1-phase2/kubernetes/
```

These require Docker Compose (for the first three) and optionally Helm/kubectl for the advanced Kubernetes/Helm artifacts. No live Kubernetes deployment is part of the local workflow unless you explicitly apply/build an image yourself.

## Checks

From the repository root:

```bash
bun run check
```

Runs lint (`oxlint`, ast-grep rules, theme checks) and package typechecks. For focused gateway work, run `cd umba && bun test` or `cd umba/gateway && bun test`. The gateway is a standalone Bun package (not part of the root workspace); its source is type-strict TypeScript with `noEmit`.
