<p align="center">
  <picture>
    <source srcset=".github/assets/logo-ornate-dark.png" media="(prefers-color-scheme: dark)">
    <source srcset=".github/assets/logo-ornate-light.png" media="(prefers-color-scheme: light)">
    <img src=".github/assets/logo-ornate-light.png" alt="UMBA CODE">
  </picture>
</p>

<p align="center">AI-powered engineering workspace — built on the open-source OpenCode engine, connected to a self-hosted SaaS control plane.</p>

> **UMBA CODE V1** rebrands and integrates the official OpenCode coding engine with a single open-source SaaS foundation (**BackAI**). UMBA CODE is an independent distribution and is **not affiliated with or endorsed by the OpenCode team**.

## What is in this repository

| Area | Description |
| --- | --- |
| **OpenCode engine** | The upstream OpenCode v2.6.1 monorepo (CLI, TUI, server, core, SDK, plugins, desktop), minimally rebranded for UMBA CODE. Coding-agent functionality is preserved. |
| **UMBA Gateway** (`umba/gateway`) | Bun backend boundary: authenticates every request against BackAI, enforces tenant/workspace/project/session ownership and model authorization, keeps a small SQLite workspace/project registry, spawns one isolated OpenCode server per workspace, serves the console, and proxies the engine API. |
| **UMBA Console** | Self-hosted web console (vanilla ES module, strict CSP): create account / sign in, workspaces and projects, engineering sessions with streaming messages, tool calls and permission prompts, authorized model picker, read-only file browser, Git status/diff, API keys, account/entitlements. |
| **SaaS foundation (external)** | [BackAI](https://github.com/Agent-Field/BackAI) pinned at `eca3e4f3…`: Postgres + runtime + customer-app providing Better Auth sign-up/in, tenants, API keys, model catalog, LLM gateway with usage attribution, and entitlements. Fetched separately, not vendored here. |
| **Deployment** (`deploy/`, `umba/scripts/`) | Docker Compose overlay for the minimal BackAI profile + UMBA gateway image with the compiled Linux engine binary, plus fetch, deploy, and end-to-end test scripts. |
| **Documentation** (`docs/`) | Architecture, upstream tracking, SaaS selection/integration, branding changes, local development, deployment, security, and known limitations. |

## Quick start (Docker Compose)

```bash
# 1. Build the Linux engine binary matching your Docker host architecture
cd packages/cli
OPENCODE_TARGET=linux-arm64 bun run build --skip-web-ui --skip-install   # arm64 host
# or: OPENCODE_TARGET=linux-x64 bun run build --skip-web-ui --skip-install
cd ../..

# 2. Fetch pinned BackAI into .umba/backai and generate local secrets
./umba/scripts/fetch-backai.sh

# 3. Configure deployment settings
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
# edit deploy/.env: UMBA_PUBLIC_URL, UMBA_LLM_REMOTE_URL / UMBA_LLM_REMOTE_TOKEN,
# and UMBA_ENGINE_BIN=packages/cli/dist/cli-linux-arm64/bin/opencode on arm64 hosts

# 4. Validate, then build and start the minimal stack
umba/scripts/deploy.sh config >/dev/null
umba/scripts/deploy.sh up -d --build postgres runtime customer-app gateway

# 5. Open the UMBA Console (default http://localhost:8088)
```

The default LLM adapter is `remote` (`AF_STACK_LLM_GATEWAY_ADAPTER=remote`), which forwards BackAI `/api/v1/llm` calls to an operator-supplied gateway speaking BackAI's `llm-chat-v1` protocol (`UMBA_LLM_REMOTE_URL`, optional `UMBA_LLM_REMOTE_TOKEN`). For offline development and tests, `umba/dev/mock-llm.ts` provides a deterministic local implementation (not for production). BackAI's `litellm` adapter is an alternative requiring its LiteLLM service and provider keys (not exercised in V1).

The first-run journey: open the console → **Create account** → a tenant workspace is auto-provisioned → create a project → open an engineering session → pick an authorized model from the BackAI catalog → prompt the agent → inspect files and Git changes → manage sessions, projects, and API keys. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for deployment details and [`docs/SAAS_INTEGRATION.md`](docs/SAAS_INTEGRATION.md) for the exact integration.

## Local development and tests

```bash
bun install
bun run dev                                      # run the rebranded TUI from source
cd packages/cli && bun run build --single --skip-web-ui   # standalone binary for this host
cd umba/gateway && bun test                      # gateway unit tests (17 tests)
./umba/scripts/e2e-gateway.sh                    # API E2E against a running gateway
UMBA_E2E_PROMPT=1 ./umba/scripts/e2e-gateway.sh  # + agent tool-call round-trip
```

See [`docs/LOCAL_DEVELOPMENT.md`](docs/LOCAL_DEVELOPMENT.md) for running the gateway from source against local BackAI and the dev mock LLM, and for the exact verified test matrix.

## Using the engine with BackAI

The gateway configures each workspace's engine with a `backai` provider (`@opencode/ai/providers/openai-compatible`) whose base URL is `${BACKAI_RUNTIME_URL}/api/v1/llm` and whose API key is the workspace's scoped BackAI tenant key (`llm:read`, `llm:write`). Standalone CLI/TUI users can configure the same provider in their engine config with a tenant API key from the console; every model call is then attributed to the tenant in BackAI's usage ledger. The generated engine config and API contracts are documented in [`docs/SAAS_INTEGRATION.md`](docs/SAAS_INTEGRATION.md).

## Documentation

- [Architecture](docs/UMBA_CODE_V1_ARCHITECTURE.md)
- [Upstream OpenCode](docs/UPSTREAM_OPENCODE.md)
- [SaaS foundation selection](docs/SAAS_FOUNDATION_SELECTION.md)
- [SaaS integration](docs/SAAS_INTEGRATION.md)
- [Branding changes](docs/BRANDING_CHANGES.md)
- [Local development](docs/LOCAL_DEVELOPMENT.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Security](docs/SECURITY.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)

## License and attribution

UMBA CODE is distributed under the MIT License — Copyright (c) 2026 ivonexauce (UMBA CODE), with the upstream OpenCode copyright notice `Copyright (c) 2025 opencode` preserved in [`LICENSE`](LICENSE). See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). The coding engine includes code derived from [OpenCode](https://github.com/anomalyco/opencode) (MIT). The SaaS foundation is [BackAI](https://github.com/Agent-Field/BackAI) (Apache-2.0), fetched at a pinned commit and kept outside the OpenCode source tree.

## Upstream

The `upstream` git remote tracks `anomalyco/opencode` (default branch `dev`). Published `main` is a clean single-root history of UMBA CODE commits authored by `ivonexauce`; the full upstream history is retained locally on the `upstream-history` branch and through the `upstream` remote. See [`docs/UPSTREAM_OPENCODE.md`](docs/UPSTREAM_OPENCODE.md) for how this fork is kept in sync.
