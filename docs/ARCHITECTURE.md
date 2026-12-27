# UMBA CODE Architecture

UMBA CODE is a desktop-first AI engineering workspace built on the open-source OpenCode
codebase and integrated with the open-source BackAI SaaS foundation. The website
(`code.umbaconsulting.com`) is a static marketing/console surface; the desktop app is the
primary product.

## Components

| Component | Path | Role |
| --- | --- | --- |
| Desktop app (Rune native shell + WebGPU web workspace) | `packages/desktop` | Primary UI. Preserves the upstream OpenCode desktop experience with UMBA branding and two optional plugins: `umba-account` (Account sign-in) and `umba-lifecycle` (Docker/Kubernetes assistance). |
| Coding engine (`umba`) | `packages/cli`, `packages/core`, `packages/server`, etc. | Rebranded OpenCode CLI/TUI/server/core/SDK. One engine process is spawned per workspace by the gateway. |
| UMBA Gateway | `umba/gateway` | Bun control plane: authenticates every request against BackAI, enforces tenant and workspace ownership, proxies engine/BackAI routes, brokers desktop sign-in, serves the retained web console, and encrypts provider/workspace credentials at rest. |
| BackAI stack (external, pinned) | `.umba/backai` (gitignored) | Postgres + runtime + customer-app providing Better Auth accounts, tenants, API keys, model catalog, LLM gateway and entitlements. Pinned at `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`. |
| Website | separate `feature/umba-code-website` branch/worktree | Static prerendered site at `https://code.umbaconsulting.com`, hosted on Hostinger (`services/website/dist` committed). |
| Deployment | `deploy/`, `umba/scripts/` | Docker Compose overlay (base/dev/prod profiles), Kubernetes manifest, Helm chart, updater manifest tooling. |

## Request and trust flow

1. **Desktop** holds UMBA Account tokens in the OS secure credential store via the `umba-account` plugin. API calls to the gateway use `Authorization: Bearer <access token>` (never cookies).
2. **Browser console** uses a BackAI Better Auth session cookie on the gateway origin. Every state-changing request must carry an exact `Origin` equal to `UMBA_PUBLIC_URL`.
3. **Gateway** resolves identity from the bearer token (desktop sessions, no cookie fallback) or sanitized BackAI cookie (`whoami`), then routes to BackAI (`/api/auth/*`, `/api/v1/*`) or the workspace engine (`/api/umba/workspaces/...`).
4. **Engine** runs with a workspace-scoped `HOME`, config containing only the `backai` provider and a scoped tenant key, and (on Linux as root) a unique unprivileged UID per workspace via `setpriv`.
5. **Secrets**: provider settings (`settings_enc`) and workspace engine credentials (`engine_key`, `engine_password`, stored with an `enc:v1:` prefix) are AES-256-GCM encrypted using a per-record HKDF key derived from `UMBA_PROVIDER_ENCRYPTION_KEY` (required in production). Legacy plaintext workspace rows are migrated at startup (`migrateWorkspaceSecrets`).

## Security boundaries

- Desktop and browser are untrusted; authorization is enforced server-side in the gateway and BackAI.
- Gateway is the only published service in Compose (loopback-bound by default); BackAI services are internal-only, and the Compose overlay resets runtime volumes including the Docker socket.
- Workspace/project/session ownership is verified on every gateway route; model requests must match the BackAI catalog.
- Default agent permissions require approval for `shell` execution and `external_directory` access; `.env` reads also require approval. This is enforced in `packages/schema/src/agent.ts` and covered by `packages/core/test/permission.test.ts` and `packages/core/test/tool-shell.test.ts`.

## Further reading

- [`UMBA_CODE_V1_ARCHITECTURE.md`](UMBA_CODE_V1_ARCHITECTURE.md), [`V1_PRODUCT_ARCHITECTURE_AUDIT.md`](V1_PRODUCT_ARCHITECTURE_AUDIT.md)
- [`SECURITY.md`](SECURITY.md), [`V1_SECURITY_REPORT.md`](V1_SECURITY_REPORT.md)
- [`API_GATEWAY.md`](API_GATEWAY.md), [`AUTHENTICATION.md`](AUTHENTICATION.md)
