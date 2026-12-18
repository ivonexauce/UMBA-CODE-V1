# Known Limitations (V1)

This file records what was verified in V1 and what was not, so nothing here is claimed beyond what was actually executed.

## Verification matrix

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Rebranded engine build (macOS arm64 native) | Verified | `cd packages/cli && bun run build --single --skip-web-ui --skip-install`; binary reports `umba v0.0.0-main-202612171843`, `--help` shows `UMBA CODE command line interface` and usage `umba <subcommand> ...`; served as the gateway engine in the final E2E run. |
| Rebranded engine cross-compile (Linux arm64) | Verified | `OPENCODE_TARGET=linux-arm64 bun run build --skip-web-ui --skip-install` produced `packages/cli/dist/cli-linux-arm64/bin/opencode` (ELF aarch64, ~244 MB). Linux x64 binary was also produced earlier (~250 MB, ELF x86-64, before the CLI-name fix). |
| Gateway unit tests | Verified | `cd umba/gateway && bun test`: 30 pass, 0 fail across 4 files (`http.test.ts`, `backai.test.ts`, `console.test.ts`, `providers.test.ts`), 109 `expect()` assertions. Includes provider validation (`validateProviderId`, `validateProviderPackage`, `validateProviderSettings`, `validateProviderModels`) and `resolveModelRef`. |
| Gateway end-to-end API tests | Verified | `UMBA_E2E_PROMPT=1 ./umba/scripts/e2e-gateway.sh`: 25 checks passed against gateway from source + local BackAI minimal stack + mock remote LLM. Includes provider create/list/get/update/delete, masked settings, cross-tenant provider isolation, and provider lifecycle (engine stop on mutation). |
| Provider settings encryption | Verified (unit) | `encryptSecret`/`decryptSecret` (AES-256-GCM) round-trip; keys derived from `UMBA_PROVIDER_ENCRYPTION_KEY` or per-salt scrypt. Encrypted-at-rest column `settings_enc`; plaintext never returned by the API. `UMBA_PROVIDER_ENCRYPTION_KEY` rotation not tested. |
| Real provider API keys (OpenAI/Anthropic/etc.) | Not tested | Provider CRUD and masking verified against local BackAI/mock LLM. No real third-party provider keys were exercised; provider model catalogs are declared by the operator in `models` and not auto-discovered from models.dev (`OPENCODE_DISABLE_MODELS_FETCH=true`). |
| Console browser flow | Verified (manual) | In-app browser at `http://localhost:8088`: sign-up → auto workspace/project → session prompt with tool call creating `hello.txt` → Files preview → Git status/diff → API key create/list → Account entitlements/models → sign-out → sign-in with workspace restored. No console errors. |
| Usage attribution | Verified | BackAI `suite_cost_events` rows (`tenant_id`, `cost_usd`) accumulated for test tenants after gateway prompts. |
| Tenant isolation API checks | Verified | Cross-tenant workspace/session access returns 404; anonymous requests 401; path traversal 400; unauthorized model 400. |
| Docker gateway image build | Verified (arm64) | `deploy/Dockerfile.gateway` rebuilt with `UMBA_ENGINE_BIN=packages/cli/dist/cli-linux-arm64/bin/opencode`; build-time `/usr/local/bin/umba --version` printed `umba v0.0.0-main-202612171844`; image ≈ 919 MB. |
| Docker compose config merge | Verified | `umba/scripts/deploy.sh config` exits 0; overlay removes internal ports, runtime volumes (no Docker socket), sets env and healthcheck. |
| BackAI image builds via `deploy.sh build` | Not completed on dev host | Overlay `docker compose build runtime customer-app` was attempted; the `runtime` Go build did not complete in ~40 minutes on the 3.8 GB host and was terminated. Pre-existing BackAI images from the pinned checkout were used for the local stack and E2E (see below). |
| Full Docker stack `up` + Docker E2E | Not executed on dev host | Due to host resources (see below). Documented in `DEPLOYMENT.md`. |
| Root `bun run check` (lint + full monorepo typecheck) | Verified | Run by the repository pre-push hook: `lint:changed --committed` passed and `bun run check` passed (35/35 turbo typecheck tasks, 0 errors; oxlint/ast-grep clean). |
| Desktop Rune app (native/WebGPU) | Not built/run | Only branding assets/metadata/strings updated; building requires Rust/Rune toolchain and web bundle. |
| Upstream OpenCode web UI embedded bundle | Not built | Engine binaries were built with `--skip-web-ui`; hosted UX is the UMBA Console. |
| Desktop/mobile app branding runtime check | Not executed | Icons, manifests, titles updated in source; no device/desktop run. |
| Localized README files | Not updated | Only root `README.md` and `NOTICE` carry UMBA branding. |
| Real LLM providers (OpenAI/Anthropic/etc.) | Not tested | No provider API keys available; agent round-trip tested with `umba/dev/mock-llm.ts` via BackAI's `remote` adapter. |
| BackAI `litellm` adapter path | Not tested | Documented alternative; minimal deployment uses `remote` adapter. |
| BackAI full stack (dashboard, AgentField, MinIO, browser sidecar, E2B sandbox) | Not started/tested | Deliberately excluded from minimal profile; sandbox adapter set to `e2b` without key. |
| Live billing / Stripe / plan limits | Not tested | Entitlements response displayed; no paid infrastructure or billing provider configured. Only model allowlist enforcement verified. |
| TLS / reverse proxy | Not configured/tested | Operator-provided in production; documented in `DEPLOYMENT.md`. |
| Backups/restore | Not executed | Procedure documented only. |
| OAuth/social login, 2FA, email verification, password reset | Not tested | Email + password sign-up/sign-in only. |
| Permission approval UI with a live pending request | Not verified end-to-end | Console renders permission prompts and posts decisions; default engine behavior auto-approved shell calls in observed runs, so the reply path was not exercised with a real pending request. |
| Symlink escape via engine file APIs | Not tested | Gateway path validation is lexical. See `SECURITY.md`. |
| Container escape / multi-tenant load / penetration test | Not performed | Out of scope for V1 acceptance. |

## Docker stack on the development host

- The dev machine has ~3.8 GB RAM and ~11–14 GB free disk. `deploy.sh build gateway` completes (~0.9 GB image), but `deploy.sh build runtime customer-app` was attempted through the overlay and the `runtime` Go build was still running after ~40 minutes with the host under memory pressure, so it was terminated. It did not complete or fail on a build error; it simply was not feasible within this session on this host. Pre-existing BackAI images (`backai-runtime:latest`, `backai-customer-app:latest`) from the pinned BackAI checkout were used for the locally running BackAI stack and all E2E tests. Starting the full compose stack alongside the local test stack was not attempted. On a normal Docker host with adequate resources, follow `DEPLOYMENT.md`.
- Because of this, all functional E2E verification (18 checks + browser flow) ran against the gateway started from source with Bun, a locally published BackAI minimal stack, and the compiled engine binary — the same gateway code, BackAI images, and engine binary that the Docker deployment packages. The container path differs in networking (container names), the per-workspace UID `setpriv` switch (root in container vs non-root on macOS), and the remote LLM URL routing (`host.docker.internal` via `extra_hosts`).

## Functional and integration limitations

- **Per-workspace UID isolation requires Linux + root**: `setpriv` UID dropping only runs when `process.platform === "linux"` and the gateway is root (default in the Docker image). On macOS/dev or non-root runs, all engines run as the same user; filesystem confining is not equivalent. Use the container deployment for real isolation.
- **Engine shell/tool approval**: observed engine runs auto-executed the `shell` tool without a permission request under the generated config. The console supports permission events and replies (`once`, `always`, `reject`), but admin-configurable engine permission policies were not added in V1. Treat agent command execution as permitted inside each workspace/container; add engine permission config or stronger sandboxing if approvals are required.
- **No engine idle shutdown**: engines stay running per workspace until the gateway stops or the engine exits; one process per active workspace. With many workspaces, memory grows accordingly. Docker memory/CPU/PID limits per workspace are not configured.
- **Single gateway instance**: the workspace/project registry is a local SQLite file and engine processes are local; running multiple gateway replicas against the same volume is not supported. No Kubernetes manifests are included in V1 (Compose single-host only).
- **Project vs workspace engine sharing**: one engine process serves all projects in a workspace (with separate project directories and session-location checks at the gateway). Tenant isolation is across workspaces/tenants; project-level separation inside one workspace relies on gateway session checks, not OS-level separation between projects of the same workspace.
- **Symlinks and filesystem access**: file listing/preview and Git operations validate paths lexically and ask the engine; symlink escape outside the project directory was not tested and is not blocked at the gateway. Shell commands run with the engine user's filesystem access inside the container.
- **Console scope**: the console exposes session list/create/rename/delete, prompt/interrupt, message history, permission prompts, model switch, agent switch, read-only file browse/preview (2 MiB preview limit) with in-console file edit/save, git status/diff, API keys, account entitlement JSON, workspace provider management (create/list/get/update/delete with masked settings), and OpenCode capability surfaces (agents, commands, skills, MCP servers, engine config). File edits go through `POST /api/experimental/fs/write` with gateway path confinement. Full upstream web UI features (terminal UI, rich editor, plugin/integration UI, Rune web bundle) are not reproduced in the console.
- **BackAI key creation latency**: creating tenant API keys via BackAI can take longer than 8 seconds; the gateway timeout for `/api/v1/me/keys` is 30 seconds and console actions show a busy state. Very slow BackAI deployments may still time out.
- **Prompt/token limits**: prompt length limit is `UMBA_MAX_PROMPT_CHARS` (default 100,000 chars), request body 4 MiB; file preview capped at 2 MiB; message pagination caps at 200 per request.
- **SQLite `engine_key` storage**: workspace BackAI engine keys and random engine Basic Auth passwords are stored in plaintext in `umba.sqlite` (gateway data volume, mode 0600, root-owned in container). Protect backups and host access accordingly. Key rotation/revocation upon workspace deletion is not automated (BackAI keys remain until revoked manually).
- **Error mapping/observability**: gateway logs are basic JSON lines; no metrics/tracing/alerting integration, no audit log export, no rate limiting at the gateway (BackAI upstream may impose its own).
- **BackAI Postgres superuser**: pinned BackAI compose keeps the development superuser password `afstack`; internal-only in the overlay but not rotated automatically. See `SECURITY.md` / `DEPLOYMENT.md`.
- **Backups**: documented but not exercised.
- **Localized docs and desktop/mobile**: localized READMEs, desktop Rune build, and mobile/web-bundle runtime checks are outside V1 execution. Desktop icon/metadata/branding files are updated in the tree.

## Upstream-specific notes

- The engine's internal identifiers remain `opencode`-named in some places (package names, `opencode` binary filename in `dist`, `OPENCODE_*` env vars, config schema identifiers, `opencode` user-agent string in the build script). The user-facing command name baked into compiled binaries is `umba` (`OPENCODE_CLI_NAME='umba'` in `packages/cli/script/build.ts`), and help/version/errors say UMBA CODE (with a few internal strings intentionally left for compatibility).
- Published `main` is a clean single-root UMBA CODE history authored by `ivonexauce`; upstream commit history is not part of `origin`. Full upstream `dev` history is retained locally on the `upstream-history` branch and the `upstream` remote for attribution/provenance and sync. See `UPSTREAM_OPENCODE.md` for sync steps (squash snapshot merge because histories are unrelated).
- Root `bun run check` passed (35/35 typecheck tasks via turbo, lint clean) when the UMBA commits were pushed.
