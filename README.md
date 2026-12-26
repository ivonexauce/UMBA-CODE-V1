<p align="center">
  <picture>
    <source srcset=".github/assets/logo-ornate-dark.png" media="(prefers-color-scheme: dark)">
    <source srcset=".github/assets/logo-ornate-light.png" media="(prefers-color-scheme: light)">
    <img src=".github/assets/logo-ornate-light.png" alt="UMBA CODE">
  </picture>
</p>

<p align="center">AI-powered software development environment by UMBA Consulting Engineers — a desktop-first native product built on the open-source OpenCode desktop/engine, with UMBA Account sign-in backed by the open-source BackAI foundation and optional Docker/Kubernetes lifecycle assistance.</p>

> **UMBA CODE V1** minimally rebrands and integrates the official OpenCode v2.6.1 (**UMBA CODE Desktop**, Rune) with the open-source **BackAI** foundation for account registration, authentication/identity and session lifecycle. UMBA CODE is an independent distribution and is **not affiliated with or endorsed by the OpenCode team**. BackAI is currently Beta/pre-alpha; see [`docs/V1_RELEASE_READINESS.md`](docs/V1_RELEASE_READINESS.md) for release blockers.

## What is in this repository

| Area | Description |
| --- | --- |
| **UMBA CODE Desktop** (`packages/desktop`) | The primary product interface: upstream OpenCode Desktop (Rune native app + WebGPU web workspace), minimally rebranded with the UMBA navy/cream/gold identity. Existing sessions, agents, tools, terminal, editor, settings and features are preserved. Two optional plugins add UMBA capabilities: `umba-account` (UMBA Account sign-in/session) and `umba-lifecycle` (Docker/Kubernetes assistance). |
| **UMBA engine** | The upstream OpenCode v2.6.1 CLI/TUI/server/core/SDK (minimally rebranded for UMBA CODE, command `umba`); coding-agent functionality is unchanged. |
| **UMBA Gateway** (`umba/gateway`) | Bun control plane: verifies identity against BackAI, enforces tenant/workspace/project/session ownership and model authorization, keeps a small SQLite registry, spawns one isolated workspace engine per workspace, serves the console and desktop-auth browser handoff pages, and proxies the engine API. |
| **Desktop authentication** | UMBA Account sign-in (BackAI Better Auth) through a system-browser handoff hosted by the gateway (`/desktop-auth/*`, `/api/desktop-auth/*`) with PKCE S256, state, one-time code and OS secure credential storage in the desktop plugin. BackAI provides no native OAuth/PKCE server, so the gateway implements the smallest compatibility adapter. Provider API keys remain separate and never use this identity flow. |
| **UMBA Console** | Retained self-hosted web console (vanilla ES module, strict CSP): account sign-in/create, workspaces/projects, sessions with streaming messages/tool calls/permissions, authorized model picker, read-only file preview + edit/save, Git status/diff, API keys, account/entitlements, provider management. Not the primary product UI. |
| **SaaS foundation (external)** | [BackAI](https://github.com/Agent-Field/BackAI) pinned at `eca3e4f3…` (Apache-2.0): Postgres + runtime + customer-app for Better Auth accounts, tenants, API keys, model catalog, LLM gateway with usage attribution, entitlements. Cloned into gitignored `.umba/backai`, not vendored here. |
| **Deployment** (`deploy/`, `umba/scripts/`) | Docker Compose overlay for the minimal BackAI stack + gateway image with the compiled Linux engine binary, optional `dev` and `prod` profiles (`umba/scripts/deploy.sh`), hardened production overlay, Kubernetes manifest and Helm chart (advanced option), plus fetch/deploy/end-to-end scripts. |
| **Tests & evidence** | Bun tests under `umba/tests` (desktop plugins, branding, deployment) and `umba/gateway/test`; UI audit screenshots in `docs/evidence/v1-ui-audit/`. |
| **Documentation** (`docs/`) | V1 architecture audit, BackAI authentication, desktop UI report, Docker and Kubernetes lifecycles, security report, release readiness, plus upstream tracking, branding, local development, deployment, security and known limitations. |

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
# UMBA_PROVIDER_ENCRYPTION_KEY, and UMBA_ENGINE_BIN=packages/cli/dist/cli-linux-arm64/bin/opencode on arm64 hosts

# 4. Validate, build and start the minimal stack
umba/scripts/deploy.sh config >/dev/null
umba/scripts/deploy.sh build gateway
umba/scripts/deploy.sh up -d postgres runtime customer-app gateway

# 5. Open the UMBA Console (default http://localhost:8088) or run UMBA CODE Desktop
```

Deployment profiles (selected by `UMBA_DEPLOY_PROFILE`):

- `base` (default) — minimal stack `postgres`, `runtime`, `customer-app`, `gateway`; BackAI extra services moved to explicit `umba-excluded` profile; no Docker socket or host-published BackAI ports.
- `dev` — gateway source watch mounts, loopback BackAI ports, deterministic mock LLM (`mock-llm` service); never for shared/production use.
- `prod` — requires `UMBA_PUBLIC_URL` as an `https://` origin; gateway read-only root filesystem, tmpfs `/tmp`, no-new-privileges, dropped all capabilities plus the minimum six needed for per-workspace engine UID switching, JSON log rotation.

The default LLM adapter is `remote` (`AF_STACK_LLM_GATEWAY_ADAPTER=remote`), forwarding BackAI `/api/v1/llm` calls to an operator-supplied gateway speaking BackAI's `llm-chat-v1` protocol (`UMBA_LLM_REMOTE_URL`, optional `UMBA_LLM_REMOTE_TOKEN`). For offline development and tests, `umba/dev/mock-llm.ts` provides a deterministic local implementation (not for production). BackAI's `litellm` adapter is an alternative requiring its LiteLLM service and provider keys (not exercised in V1).

## Desktop-first first-run journey

1. Build/download and launch **UMBA CODE Desktop** (OpenCode Desktop build in `packages/desktop`; native packaging is not verified on the development host — see release readiness).
2. In the desktop app open Settings › UMBA Account and choose **Sign in**.
3. The system browser opens the gateway-hosted UMBA Account sign-in/create-account page backed by BackAI; register or sign in, then return via the gateway callback (`/desktop-auth/callback?code=...&state=...`).
4. The desktop plugin polls for approval, validates PKCE/state, exchanges the one-time code with its verifier, stores the access/refresh tokens in the OS secure credential store (`Secrets`), and displays the signed-in account. Refresh rotation, logout/revocation and network-error recovery are handled by the plugin.
5. Continue normal desktop work with the preserved OpenCode experience. Provider API keys are configured separately from account auth.

The retained web console path is: open console → Create account → auto-provisioned workspace → create project → engineering session → authorized model → prompt → inspect files/Git → manage sessions/projects/API keys. See [`docs/V1_BACKAI_AUTHENTICATION.md`](docs/V1_BACKAI_AUTHENTICATION.md) and [`docs/V1_DESKTOP_UI_REPORT.md`](docs/V1_DESKTOP_UI_REPORT.md).

Optional Docker/Kubernetes assistance inside the desktop app is provided by the `umba-lifecycle` plugin (Settings › Lifecycle): read-only diagnostics, build/run/Compose operations, Kubernetes/Helm validation/status/logs/scale/rollback/apply with explicit confirmation, typed `production` for prod-like targets, allow-listed commands only and no credential/Docker-socket exposure.

## Local development and tests

```bash
bun install
bun run dev                                      # run the rebranded TUI from source
cd packages/cli && bun run build --single --skip-web-ui   # standalone binary for this host

cd umba && bun test                              # UMBA + gateway tests (131 tests, 10 files)
cd packages/desktop && bash scripts/guardrails.sh # desktop guardrails (14/14)

umba/scripts/e2e-gateway.sh                      # API E2E against a running gateway
UMBA_E2E_PROMPT=1 umba/scripts/e2e-gateway.sh    # + agent tool-call round-trip (25 checks)

UMBA_DEPLOY_PROFILE=base umba/scripts/deploy.sh config --quiet
UMBA_DEPLOY_PROFILE=dev umba/scripts/deploy.sh config --quiet
UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com umba/scripts/deploy.sh config --quiet
helm lint deploy/charts/umba-code && helm template umba-code deploy/charts/umba-code >/dev/null
kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml
```

Current verified test totals (2026-12-18): `cd umba && bun test` → **131 pass, 0 fail, 1750 expect() calls across 10 files** (`umba/tests`: 73 tests / 4 files; `umba/gateway/test`: 58 tests / 6 files). `cd packages/desktop && bash scripts/guardrails.sh` → `guardrails: ok (14/14 passed)`. The native Rune desktop app was built on macOS arm64 and rendered real offscreen scenes; see [`docs/V1_PHASE2_COMPLETION_REPORT.md`](docs/V1_PHASE2_COMPLETION_REPORT.md) for verification scope and remaining blockers.

See [`docs/LOCAL_DEVELOPMENT.md`](docs/LOCAL_DEVELOPMENT.md) for running the gateway from source against local BackAI and the dev mock LLM.

## Using the engine with BackAI

The gateway configures each workspace's engine with a `backai` provider (`@opencode/ai/providers/openai-compatible`) whose base URL is `${BACKAI_RUNTIME_URL}/api/v1/llm` and whose API key is the workspace's scoped BackAI tenant key (`llm:read`, `llm:write`). Standalone desktop/CLI/TUI users can configure the same provider in their engine config with a tenant API key from the console; every model call is then attributed to the tenant in BackAI's usage ledger. The generated engine config and API contracts are documented in [`docs/SAAS_INTEGRATION.md`](docs/SAAS_INTEGRATION.md).

## Deployment guides

- Compose profiles, gateway image, operations: [`docs/V1_DOCKER_LIFECYCLE.md`](docs/V1_DOCKER_LIFECYCLE.md) and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- Kubernetes manifest and Helm chart (advanced, gateway-only, single replica): [`docs/V1_KUBERNETES_LIFECYCLE.md`](docs/V1_KUBERNETES_LIFECYCLE.md)
- Backups, TLS, secrets and operations: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- Release blockers and verified platform matrix: [`docs/V1_RELEASE_READINESS.md`](docs/V1_RELEASE_READINESS.md)

## Documentation

- [V1 Product Architecture Audit](docs/V1_PRODUCT_ARCHITECTURE_AUDIT.md)
- [V1 BackAI Authentication](docs/V1_BACKAI_AUTHENTICATION.md)
- [V1 Desktop UI Report](docs/V1_DESKTOP_UI_REPORT.md) and [UI audit evidence](docs/evidence/v1-ui-audit/README.md)
- [V1 Docker Lifecycle](docs/V1_DOCKER_LIFECYCLE.md)
- [V1 Kubernetes Lifecycle](docs/V1_KUBERNETES_LIFECYCLE.md)
- [V1 Security Report](docs/V1_SECURITY_REPORT.md)
- [V1 Release Readiness](docs/V1_RELEASE_READINESS.md)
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

UMBA CODE is distributed under the MIT License — Copyright (c) 2026 ivonexauce (UMBA CODE), with the upstream OpenCode copyright notice `Copyright (c) 2025 opencode` preserved in [`LICENSE`](LICENSE). See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). The coding engine/desktop includes code derived from [OpenCode](https://github.com/anomalyco/opencode) (MIT). The SaaS foundation is [BackAI](https://github.com/Agent-Field/BackAI) (Apache-2.0), fetched at a pinned commit and kept outside the OpenCode source tree.

## Upstream

The `upstream` git remote tracks `anomalyco/opencode` (default branch `dev`). Published `main` is a clean single-root history of UMBA CODE commits authored by `ivonexauce`; the full upstream history is retained locally on the `upstream-history` branch and through the `upstream` remote. See [`docs/UPSTREAM_OPENCODE.md`](docs/UPSTREAM_OPENCODE.md) for how this fork is kept in sync.
