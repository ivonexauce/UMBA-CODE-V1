export type DocCategory = "Getting started" | "Using UMBA CODE" | "Accounts & platform" | "Operations & reference"

export type DocBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "code"; language: string; label?: string; code: string }
  | { type: "callout"; tone: "note" | "warning" | "important"; title: string; text: string }
  | { type: "table"; head: string[]; rows: string[][] }
  | { type: "steps"; items: { title: string; text: string }[] }

export interface DocSection {
  slug: string
  title: string
  description: string
  category: DocCategory
  readMinutes: number
  updated: string
  blocks: DocBlock[]
}

export const docsUpdated = "2026-12-26"
export const docsUpdatedLabel = "26 December 2026"
export const docsVersionLabel = "V1 development preview"

const p = (text: string): DocBlock => ({ type: "paragraph", text })
const h = (text: string): DocBlock => ({ type: "heading", text })
const ul = (items: string[]): DocBlock => ({ type: "list", items })
const ol = (items: string[]): DocBlock => ({ type: "list", ordered: true, items })
const code = (language: string, value: string, label?: string): DocBlock => ({ type: "code", language, code: value, label })
const note = (title: string, text: string): DocBlock => ({ type: "callout", tone: "note", title, text })
const warn = (title: string, text: string): DocBlock => ({ type: "callout", tone: "warning", title, text })
const important = (title: string, text: string): DocBlock => ({ type: "callout", tone: "important", title, text })
const table = (head: string[], rows: string[][]): DocBlock => ({ type: "table", head, rows })
const steps = (items: { title: string; text: string }[]): DocBlock => ({ type: "steps", items })

export const docs: DocSection[] = [
  {
    slug: "introduction",
    title: "Introduction",
    description: "What UMBA CODE is, what is implemented in V1, and what remains a development preview.",
    category: "Getting started",
    readMinutes: 4,
    updated: docsUpdated,
    blocks: [
      p("**UMBA CODE** is an AI-powered engineering workspace built on the open-source OpenCode engine. It brings an agentic coding workspace, a desktop app, a command-line interface and a self-hosted gateway and console together under the UMBA CODE identity from UMBA Consulting Engineers."),
      p("This documentation describes only behaviour that is present in the repository and verified to the extent recorded in [Known limitations](/docs/limitations). Where a feature is unavailable, unverified or operator-dependent, that is stated directly."),
      h("What ships in the repository"),
      table(["Area", "What it does", "Status"], [
        ["Desktop app", "Native Rune desktop client (OpenCode Desktop, minimally rebranded) with UMBA Account and optional Docker/Kubernetes lifecycle plugins.", "CI builds passed for macOS arm64/x64, Windows x64 and Linux x64/arm64; macOS arm64 runtime and offscreen renders verified; no public installers published."],
        ["Engine and CLI", "OpenCode v2.6.1 coding engine, CLI/TUI/server/core, with the `umba` command name.", "Built and exercised in prior V1 verification."],
        ["UMBA Gateway", "Bun control plane for identity checks, tenant/workspace/project ownership, model authorization, provider management, sessions, files and Git.", "Gateway tests and local end-to-end checks verified."],
        ["Web console", "Self-hosted gateway console for account workflows, projects, sessions, keys and workspace providers.", "Retained companion interface; not the primary product UI."],
        ["BackAI foundation", "External, pinned Open-source (Apache-2.0) backend for accounts, tenants, API keys, catalog and entitlements.", "Fetched separately; Beta/pre-alpha, not production-ready as shipped."],
      ]),
      h("Current release status"),
      important("No public installers are published yet", "The GitHub repository has no published releases or tags at the time of writing. The Download Centre reads GitHub Releases directly and will list artifacts only after maintainers publish them. Do not install UMBA CODE from unofficial sources."),
      p("V1 is a desktop-first development preview. Production auto-updates are disabled until a UMBA-owned signed update feed and signing keys exist. The browser extension and Browser Bridge described in planning notes are not present in this branch."),
      h("How to read this documentation"),
      ul([
        "Start with [Getting started](/docs/getting-started) if you want to run the workspace from source.",
        "Read [Free AI and BYOK](/docs/free-ai) before assuming UMBA Account grants third-party AI access — it does not.",
        "Use the [Developer portal](/developers) for the HTTP API and [Models directory](/models) for independently verified third-party provider facts.",
      ]),
    ],
  },
  {
    slug: "getting-started",
    title: "Getting started",
    description: "Choose a path: wait for signed installers, run the workspace from source, or deploy the gateway stack.",
    category: "Getting started",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("There is no published public installer yet. Until GitHub Releases contains a signed artifact, the supported ways to evaluate UMBA CODE are running it from source or using the local deployment stack."),
      h("Before you begin"),
      table(["Requirement", "Needed for", "Notes"], [
        ["Bun 1.4.x", "Repository scripts, gateway, tests", "The root package pins `bun@1.4.4`."],
        ["Rust toolchain", "Native desktop app (Rune)", "CI builds passed for macOS, Windows and Linux; local runtime verification exercised on macOS arm64."],
        ["Docker Compose", "Self-hosted gateway and BackAI stack", "Full-stack startup was not completed on the constrained verification host."],
        ["Node.js 20.19+ or 22.12+", "This website's Vite build", "Only needed if you are developing the website in `services/website`."],
      ]),
      h("Run the coding workspace from source"),
      code("bash", "bun install\nbun run dev", "TUI from source (UMBA CODE engine)"),
      p("`bun run dev` launches the rebranded terminal workspace from source. To build a standalone engine binary for the current host, run the CLI build from `packages/cli`."),
      code("bash", "cd packages/cli\nbun run build --single --skip-web-ui", "Standalone CLI/TUI binary"),
      h("Run the website locally"),
      code("bash", "cd services/website\nbun install\nbun run dev", "Official website at http://127.0.0.1:4173"),
      p("The website is a static Vite + React build with per-route prerendering. Account and console pages call same-origin `/api/auth/*` and `/api/umba/*` endpoints. Without a same-origin gateway proxy those pages show an explicit backend-unavailable state rather than pretending to succeed."),
      h("Run the gateway stack"),
      p("The base Compose profile starts Postgres, the BackAI runtime, the customer-app and the gateway. Copy `deploy/.env.example` to `deploy/.env`, set `UMBA_PUBLIC_URL`, a 32-byte `UMBA_PROVIDER_ENCRYPTION_KEY` and the LLM adapter settings, then use the deploy helper."),
      code("bash", "cp deploy/.env.example deploy/.env\nchmod 600 deploy/.env\numba/scripts/deploy.sh config\numba/scripts/deploy.sh up -d postgres runtime customer-app gateway", "Base Compose profile"),
      note("Deployment verification boundary", "Compose configuration rendering, tests, a real gateway Docker probe and a single-replica Kubernetes probe were verified. A complete Compose build/up of the whole stack, TLS termination, backups and production credential rotation were not executed. See [Deployment](/docs/deployment)."),
    ],
  },
  {
    slug: "desktop-app",
    title: "Desktop app",
    description: "The native UMBA CODE Desktop client, its preserved engine features, plugins and platform verification.",
    category: "Getting started",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("UMBA CODE Desktop is the primary product interface. It is the upstream OpenCode Desktop application (Rune native app and WebGPU web workspace), minimally rebranded with the UMBA navy, cream and gold identity. Sessions, agents, tools, terminal, editor, settings and existing features are preserved."),
      h("Included experiences"),
      ul([
        "Project and session workspace with streaming assistant messages, tool calls and code editing.",
        "Built-in browser panel and developer tooling from the preserved OpenCode desktop feature set.",
        "Settings area with the **UMBA Account** entry for account connection and session status.",
        "Optional **Docker & Kubernetes Lifecycle** panel for allow-listed diagnostics and operations with explicit confirmation.",
      ]),
      h("UMBA Account in the desktop app"),
      p("The account plugin uses a system-browser handoff. The desktop generates a PKCE verifier and state, opens the gateway-hosted sign-in page in your browser, polls for approval, exchanges a one-time code and stores access and refresh tokens in the operating system credential store. Tokens are never shown in the desktop window."),
      steps([
        { title: "Open Settings › UMBA Account", text: "Enter the gateway URL supplied by your operator, for example your HTTPS gateway origin." },
        { title: "Choose Sign in", text: "The system browser opens the gateway sign-in page. Sign in or create your UMBA Account there." },
        { title: "Return to the desktop", text: "The plugin completes the PKCE exchange, stores tokens in the OS secure store and shows the account label." },
      ]),
      warn("Account plugin verification boundary", "The plugin's PKCE, polling, refresh rotation, revocation and fail-closed storage paths have automated tests. Interactive OS credential-store dialogs and real browser-return click-through were not exercised end-to-end. A test or offscreen render is not a signed installer."),
      h("Docker and Kubernetes lifecycle plugin"),
      p("The optional lifecycle plugin exposes read-only diagnostics plus allow-listed lifecycle actions. It does not mount the Docker socket or handle kubeconfig credentials directly. Production-like targets require typing an explicit `production` confirmation. Command allow-listing and tests are recorded in the repository's V1 Docker and Kubernetes lifecycle reports."),
      h("Platform status"),
      table(["Platform", "Build / render", "Signed installer", "Interactive QA"], [
        ["macOS arm64", "CI build passed; local runtime and offscreen render verified", "Not available", "Native OS dialogs not exercised"],
        ["macOS x64", "CI build passed", "Not available", "Not executed"],
        ["Windows x64", "CI build passed", "Not available", "Not executed"],
        ["Linux x64 / arm64", "CI builds passed", "Not available", "Not executed"],
      ]),
      p("CI build artifacts are private, expiring workflow artifacts — not public downloads. No public installer is published yet."),
      note("Auto-update is disabled", "Upstream update hosts are rejected and production builds fail closed without an UMBA-owned signed feed and signing identity. No such feed exists in this repository, so keep updates under manual control."),
    ],
  },
  {
    slug: "workspace-projects",
    title: "Workspaces and projects",
    description: "How tenant-scoped workspaces, the local gateway registry and project directories fit together.",
    category: "Using UMBA CODE",
    readMinutes: 4,
    updated: docsUpdated,
    blocks: [
      p("The UMBA Gateway keeps a small local SQLite registry of tenant-scoped workspaces and projects. Identity comes from the connected UMBA Account backend; workspace and project ownership is enforced by the gateway on every request."),
      h("Workspaces"),
      p("A workspace groups projects that share one engine process. The first call to `GET /api/umba/workspaces` for a tenant with no stored workspace creates a **Default workspace** and mints a workspace-scoped BackAI engine key. You can create additional workspaces by posting a name."),
      code("http", "GET /api/umba/workspaces\nPOST /api/umba/workspaces\nContent-Type: application/json\n\n{ \"name\": \"Platform team\" }", "Workspaces"),
      warn("One engine per workspace", "A workspace maps to one engine process and one local workspace slot. All projects in that workspace are served by the same engine, with separate project directories and gateway session-location checks. There is no OS-level isolation between projects inside one workspace."),
      h("Projects"),
      p("Projects belong to a workspace. Creating a project allocates a directory on the gateway host and generates a unique slug. There is no project deletion endpoint in the current gateway API."),
      table(["Method and path", "Purpose"], [
        ["`GET /api/umba/workspaces/:ws/projects`", "List projects in a workspace."],
        ["`POST /api/umba/workspaces/:ws/projects`", "Create a project from `{ \"name\": \"…\" }`."],
        ["`GET /api/umba/workspaces/:ws/projects/:projectId`", "Read one project."],
      ]),
      h("What is not implemented"),
      ul([
        "No organization, team or RBAC endpoints exist in the gateway. Tenancy is the UMBA Account tenant.",
        "No project deletion, rename or member-sharing endpoint exists.",
        "Workspaces and project registries are local to one gateway instance backed by SQLite; multi-replica clustering is not supported.",
      ]),
      note("Storage sensitivity", "Workspace engine keys/passwords and provider secrets are encrypted at rest in gateway SQLite with AES-256-GCM and HKDF-derived per-record keys using `UMBA_PROVIDER_ENCRYPTION_KEY` (production fails closed without it) and are never returned by API responses. Protect gateway data volumes and store the encryption key separately in a secret manager; the gateway backup CLI intentionally excludes `.encryption-key`. See [Security and privacy](/docs/security-privacy)."),
    ],
  },
  {
    slug: "sessions-agents",
    title: "Sessions, agents and tools",
    description: "Gateway routes for engineering sessions, prompts, permissions, files, Git and engine capabilities.",
    category: "Using UMBA CODE",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("Sessions are owned by a project. The gateway checks project ownership and verifies that a session's engine location belongs to the project directory before proxying session requests to the workspace engine."),
      h("Session lifecycle"),
      table(["Endpoint under `/api/umba/workspaces/:ws/projects/:projectId`", "Purpose"], [
        ["`GET /sessions`", "List sessions for this project directory (up to 100, newest first)."],
        ["`POST /sessions`", "Create a session with optional `title`, `agent` and `model`."],
        ["`GET /sessions/:sid`", "Read session metadata."],
        ["`PATCH /sessions/:sid`", "Rename or update the title."],
        ["`DELETE /sessions/:sid`", "Delete a session."],
        ["`GET /sessions/:sid/messages`", "Read messages (`order=asc|desc`, `limit` 1–200)."],
        ["`POST /sessions/:sid/prompt`", "Send prompt text (`text`, optional `delivery`)."],
        ["`POST /sessions/:sid/model`", "Switch the session model if allowed by the combined catalog."],
        ["`POST /sessions/:sid/agent`", "Switch the session agent (`agent` slug)."],
        ["`POST /sessions/:sid/interrupt`", "Interrupt the running response."],
        ["`GET /sessions/:sid/permission`", "Read pending permission requests."],
        ["`POST /sessions/:sid/permission/:requestId/reply`", "Reply with `decision`: `once`, `always` or `reject`, plus optional `message`."],
        ["`GET /sessions/:sid/diff`", "Read the session diff."],
      ]),
      p("When creating a session with a model, the gateway checks that the model exists in the combined catalog (BackAI catalog, `UMBA_EXTRA_MODELS` and active workspace provider models). Unknown or unauthorized models return `400 MODEL_NOT_ALLOWED`."),
      code("json", "{\n  \"title\": \"Fix intermittent reconnects\",\n  \"model\": { \"id\": \"<catalog-model-id>\" }\n}", "Create-session body example"),
      h("Prompts and limits"),
      ul([
        "Prompt text must be non-empty and no longer than `UMBA_MAX_PROMPT_CHARS` (default 100,000 characters).",
        "Prompt request bodies are accepted up to 4 MiB. Other JSON bodies are capped at 1 MiB.",
        "There is no in-memory tool loop in the gateway: sessions are proxied to the engine, and each model call runs through the engine.",
      ]),
      h("Files and Git"),
      table(["Route", "Behaviour"], [
        ["`GET …/files?path=…`", "List project files through the engine. Paths are lexical project-relative paths."],
        ["`GET …/files/content?path=…`", "Read UTF-8 text previews up to 2 MiB (`FILE_TOO_LARGE` above that)."],
        ["`POST …/files/write?path=…`", "Write a project file through the engine with path validation."],
        ["`GET …/git/status`", "Relay Git status for the project directory."],
        ["`GET …/git/diff`", "Relay Git diff; `mode` is `working`, `branch` or `committed`."],
      ]),
      warn("Observed tool execution behaviour", "In verification runs, the generated engine configuration allowed the agent's shell tool to run without a pending permission prompt. Permission reply routes exist and are proxied, but configurable approval policies were not added in V1. Treat agent command execution as permitted inside the workspace."),
      h("Engine capability routes"),
      p("The gateway also proxies agents, commands, skills, MCP servers and engine config for a project: `agents`, `commands`, `skills`, `mcp`, `mcp/:server` (PUT/DELETE) and `config` (GET/PATCH). These surfaces are what the retained web console's Capabilities tab uses."),
      note("Path checks are lexical", "Gateway path validation rejects absolute paths, `..` segments and control characters. Symlink escapes outside the project directory were not tested or blocked at the gateway layer."),
    ],
  },
  {
    slug: "models-catalog",
    title: "Models and catalog",
    description: "How the gateway resolves models from BackAI, extra configuration and workspace providers.",
    category: "Using UMBA CODE",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("`GET /api/umba/models` returns the model catalog available to the signed-in tenant. The gateway combines the model list from the connected BackAI backend with any operator-configured `UMBA_EXTRA_MODELS`."),
      table(["Field", "Meaning"], [
        ["`id`", "Model identifier used when creating or switching a session."],
        ["`display_name`", "Human-readable label (falls back to the ID)."],
        ["`provider` / `providerID`", "Provider label and engine provider ID (`backai` for catalog models, `custom` for extra models)."],
        ["`supports_tools` / `supports_streaming`", "Capability flags normalized by the gateway."],
        ["`prompt_usd_per_1m` / `completion_usd_per_1m`", "Catalog pricing hints when supplied; missing values normalize to `0`."],
      ]),
      p("The response is `{ \"models\": [...], \"default\": \"<id>\" }`. The default prefers the first tool-capable model and honours `UMBA_DEFAULT_MODEL` when that model is present in the catalog."),
      h("Where workspace provider models appear"),
      note("Global catalog versus workspace catalog", "`GET /api/umba/models` does not merge workspace provider models by itself. Workspace provider models are merged when the gateway resolves models in a workspace context — session creation, session model switching and the workspace engine configuration. Use active workspace providers and the console's Models page to understand what is available."),
      p("When a workspace engine starts, the gateway builds an engine configuration with a `backai` provider (`@opencode/ai/providers/openai-compatible`) pointing at the BackAI LLM endpoint, plus each active workspace provider. `OPENCODE_DISABLE_MODELS_FETCH=true` keeps model discovery off the public network, so workspace provider models come from the declarations stored in the gateway."),
      h("Authorization behaviour"),
      ul([
        "The gateway re-checks requested models on session creation and model change against the combined catalog.",
        "Disallowed models fail with `400 MODEL_NOT_ALLOWED`.",
        "Model calls made through the engine traverse the BackAI LLM gateway using the workspace's tenant key.",
        "If the backend catalog cannot be loaded, `GET /api/umba/models` returns `502 MODELS_UNAVAILABLE`.",
      ]),
      note("Directory versus catalog", "The public [Models directory](/models) is a dated, independent review of third-party providers and free access. It is not the catalog of your deployment. Your actual catalog depends on your BackAI backend, operator configuration and workspace providers."),
    ],
  },
  {
    slug: "providers-byok",
    title: "Providers and BYOK",
    description: "Add your own model provider credentials per workspace, with encrypted storage and masked API responses.",
    category: "Using UMBA CODE",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("UMBA CODE follows a **bring-your-own-key (BYOK)** model for third-party AI providers. Provider credentials are separate from UMBA Account sign-in and are managed per workspace through the gateway."),
      h("Provider endpoints"),
      table(["Method and path", "Purpose"], [
        ["`GET /api/umba/workspaces/:ws/providers`", "List providers in a workspace. Secret-like settings are masked."],
        ["`POST /api/umba/workspaces/:ws/providers`", "Create a provider (`provider_id`, optional `name`, `package`, `settings`, `models`)."],
        ["`GET /api/umba/workspaces/:ws/providers/:providerId`", "Read one provider."],
        ["`PATCH /api/umba/workspaces/:ws/providers/:providerId`", "Update `name`, `settings`, `models` or `is_active`."],
        ["`DELETE /api/umba/workspaces/:ws/providers/:providerId`", "Delete the provider."],
      ]),
      h("Validation rules"),
      ul([
        "`provider_id` must be a lowercase slug (letters, numbers and hyphens) and cannot be reserved: `backai`, `ollama` and `opencode` are reserved engine IDs.",
        "`package` must match `@opencode/ai/providers/<name>`. The console uses `@opencode/ai/providers/openai-compatible` as its example for OpenAI-compatible endpoints.",
        "`settings` accepts JSON scalars, string arrays and nested objects — for example a `baseURL` and an `apiKey`.",
        "`models` is an object mapping model IDs to definitions containing `name`, optional `capabilities`, `limit` and `cost`, capped at 500 entries.",
      ]),
      code("json", "{\n  \"provider_id\": \"my-provider\",\n  \"name\": \"My Provider\",\n  \"package\": \"@opencode/ai/providers/openai-compatible\",\n  \"settings\": {\n    \"baseURL\": \"https://provider.example/v1\",\n    \"apiKey\": \"<your-provider-key>\"\n  },\n  \"models\": {\n    \"model-id\": {\n      \"name\": \"Model label\",\n      \"capabilities\": { \"tools\": true, \"input\": [\"text\"], \"output\": [\"text\"] }\n    }\n  }\n}", "Create-provider body example"),
      h("Encryption and masking"),
      p("Provider settings are encrypted at rest with AES-256-GCM and a per-record HKDF-SHA256 derived key. In production, provide a base64-encoded 32-byte `UMBA_PROVIDER_ENCRYPTION_KEY`; the gateway refuses invalid keys instead of weakening encryption. If unset, a mode-0600 key file is generated for development."),
      p("API responses mask settings whose keys contain `key`, `secret`, `token` or `password` as `***` plus the last four characters. When updating a provider, echo the masked value back to preserve the stored secret; sending a new value replaces it."),
      warn("Rotation and tests", "Key rotation is not automated. Provider CRUD, encryption, masking and cross-tenant isolation were verified against a local stack with a mock LLM. No real third-party provider API keys were exercised."),
      table(["Variable", "Role"], [
        ["`UMBA_PROVIDER_ENCRYPTION_KEY`", "Base64-encoded 32-byte key for provider secrets (required by the production profile)."],
        ["`UMBA_LLM_REMOTE_URL` / `UMBA_LLM_REMOTE_TOKEN`", "Operator-supplied remote LLM gateway used by BackAI's `remote` adapter."],
        ["`UMBA_EXTRA_MODELS`", "Optional JSON array of additional catalog model definitions."],
      ]),
    ],
  },
  {
    slug: "free-ai",
    title: "Free AI and BYOK",
    description: "What 'free' means in UMBA CODE: account identity versus provider quotas, local models and verified free tiers.",
    category: "Using UMBA CODE",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("UMBA Account is an identity and workspace account. **It does not grant access to third-party AI models, free credits or unlimited usage.** Model access comes from your deployment's BackAI catalog or from provider credentials you configure."),
      h("Three separate things"),
      table(["Layer", "Who controls it", "What it means for cost"], [
        ["UMBA Account", "Connected BackAI account backend", "Identity, tenant, session and workspace access. No third-party model entitlement is created by signing in."],
        ["Deployment catalog and entitlements", "Operator of your BackAI deployment", "Determines which hosted models are authorized and what plan entitlements exist. Entitlements are read from the backend; no paid billing was configured for this verification."],
        ["Third-party provider", "You and your chosen provider", "Free tiers, trial credits, rate limits and billing are governed solely by that provider's terms and your own API key."],
      ]),
      h("Bring your own key (BYOK)"),
      steps([
        { title: "Choose a provider", text: "Use the Models directory to compare documented free tiers, trials, self-hosted options and paid APIs. Read the provider's current official terms." },
        { title: "Create a provider key", text: "Create an API key in the provider's own console. Never paste provider keys into this website or into chat." },
        { title: "Sign in to the console", text: "Sign in with UMBA Account and open Console › AI Providers for a workspace." },
        { title: "Register the provider", text: "Add a provider using a package that matches @opencode/ai/providers/<name>. Settings containing keys are encrypted at rest and masked in responses." },
        { title: "Declare models", text: "Declare the model IDs you intend to use (up to 500). They merge into the workspace engine catalog after the engine restarts." },
        { title: "Verify limits", text: "Check your provider dashboard for usage and billing. The gateway does not enforce third-party free-tier quotas for you." },
      ]),
      warn("Keep provider access rules intact", "Adding a personal provider does not bypass your deployment's BackAI catalog or billing for BackAI-owned models. Free-tier and quota rules are third-party terms; the gateway does not guarantee that a provider will continue offering free access."),
      h("Local and self-hosted models"),
      p("Running open-weight models locally avoids hosted per-token bills, but uses your own hardware and is still subject to each model's licence. Ollama's runtime is documented as MIT licensed and supports local inference without an account; Ollama Cloud is a separate plan-based product. The current V1 verification did not exercise real local-model downloads or third-party provider keys through the gateway."),
      h("What we will not claim"),
      ul([
        "No free-tier quota is invented or bundled by UMBA CODE. The [Models directory](/models) records verified official sources and a review date.",
        "Trial credits are not described as ongoing free tiers.",
        "The Free AI guide does not promise that a provider is compatible with a specific workspace configuration — confirm packages, base URLs and model IDs.",
      ]),
    ],
  },
  {
    slug: "api-keys",
    title: "API keys",
    description: "Create, inspect and revoke tenant API keys, and understand what they authenticate.",
    category: "Using UMBA CODE",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("Tenant API keys are issued and enforced by the connected BackAI backend. The gateway exposes them under `/api/umba/keys` and keeps no plaintext copy of the secret after issuance."),
      h("Endpoints"),
      table(["Method and path", "Request", "Response"], [
        ["`GET /api/umba/keys`", "None", "Key metadata list (`{ keys: [...] }`). Secret values are never returned."],
        ["`POST /api/umba/keys`", "`{ \"name\": \"laptop-cli\" }`", "BackAI creation response including the one-time secret in `value`."],
        ["`DELETE /api/umba/keys/:keyId`", "UUID path parameter", "Revokes the key in BackAI."],
      ]),
      p("The gateway requests scopes `llm:read` and `llm:write` for created tenant keys. Observed key metadata includes `id`, `tenant_id`, `prefix`, `name`, `scopes`, `created_by`, `created_at`, `last_used_at`, `expires_at`, `revoked_at` and optional budget or rate-limit fields."),
      h("One-time secret handling"),
      steps([
        { title: "Name the key", text: "Choose a descriptive name for the client or environment that will use it." },
        { title: "Create and copy immediately", text: "The gateway returns the secret once. Copy it into your secret manager, then dismiss it. It cannot be retrieved again." },
        { title: "Use it against the LLM endpoint", text: "Tenant API keys authenticate direct BackAI API usage such as /api/v1/llm/*. They are not browser session cookies and are not used to call /api/umba/*." },
        { title: "Revoke when no longer needed", text: "Revoking a key takes effect in the backend. Any client using it will start failing authentication." },
      ]),
      code("bash", "curl -sS -X POST \"https://code.umbaconsulting.com/api/umba/keys\" \\\n  -H 'Content-Type: application/json' \\\n  --cookie \"$UMBA_SESSION_COOKIE\" \\\n  -d '{\"name\":\"ci-smoke-test\"}'", "Create a key over the gateway (browser session auth)"),
      warn("Secret display rules", "The console shows a new secret only in its temporary closure state and removes it when dismissed. It is never written to localStorage or sessionStorage. Creating a key can take longer than eight seconds in some BackAI deployments; the gateway allows up to 30 seconds."),
      note("Key scope versus gateway auth", "The browser console and website use the same-origin UMBA Account session cookie. Desktop clients use the gateway's desktop access bearer token. Tenant API keys are for the BackAI API surface, including the LLM endpoints — do not assume a tenant key can call `/api/umba/*`."),
    ],
  },
  {
    slug: "cli",
    title: "CLI and TUI",
    description: "Run the rebranded UMBA CODE terminal workspace and build the standalone CLI binary.",
    category: "Using UMBA CODE",
    readMinutes: 4,
    updated: docsUpdated,
    blocks: [
      p("The UMBA CODE CLI and terminal interface come from the OpenCode v2.6.1 engine with minimal UMBA CODE rebranding. The user-facing command name is `umba`; internal OpenCode identifiers and environment variable names are preserved for upstream compatibility."),
      h("Run from source"),
      code("bash", "bun install\nbun run dev", "Start the TUI from source"),
      p("The TUI uses the UMBA CODE theme and splash. On first run, the workspace prompts you to configure an authorized model provider. Provider configuration and third-party keys remain separate from UMBA Account identity."),
      h("Build a standalone binary"),
      code("bash", "cd packages/cli\nbun run build --single --skip-web-ui", "Build for the current host"),
      p("Standalone builds bake in the command name `umba`. The previously verified macOS arm64 build reported `umba v0.0.0-main-…`, `UMBA CODE command line interface` in help text and `umba <subcommand> …` usage. Cross-compiled Linux arm64/x64 engine binaries were also used in gateway images in earlier verification."),
      h("Connect the engine to BackAI"),
      p("The gateway configures each workspace's engine with a `backai` provider whose base URL is the BackAI runtime `/api/v1/llm` endpoint and whose bearer credential is the workspace's scoped tenant key. Standalone CLI/TUI users can configure an equivalent `@opencode/ai/providers/openai-compatible` provider using a tenant API key from the console."),
      table(["Item", "Value"], [
        ["Command name", "`umba`"],
        ["Engine version in V1", "OpenCode v2.6.1 derivative"],
        ["Default engine flag in gateway", "`OPENCODE_DISABLE_MODELS_FETCH=true`"],
        ["Public installer", "Not yet published"],
      ]),
      note("Not verified in this pass", "The CLI/TUI was built and exercised in prior V1 verification. The website work did not rebuild the CLI or test every upstream subcommand. Refer to `umba --help` in your build."),
    ],
  },
  {
    slug: "gateway-api",
    title: "Gateway HTTP API",
    description: "Authentication model, error envelope, limits and endpoint groups for /api/umba/*.",
    category: "Accounts & platform",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("The UMBA Gateway is a Bun HTTP service that fronts the local SQLite registry, workspace engines and the connected BackAI backend. Its JSON API lives under `/api/umba/*`. Browser account routes under `/api/auth/*` are proxied to BackAI customer-app."),
      h("Authentication"),
      table(["Caller", "Credential", "Applies to"], [
        ["Website or console in a browser", "Same-origin UMBA Account session cookie", "`/api/umba/*` and `/api/auth/*`"],
        ["UMBA CODE Desktop", "`Authorization: Bearer umba_at_…` desktop access token", "`/api/umba/*`"],
        ["Health checks", "None", "`GET /api/umba/health`"],
        ["Direct BackAI LLM clients", "Tenant API key from `/api/umba/keys`", "BackAI `/api/v1/llm/*` (not `/api/umba/*`)"],
      ]),
      p("If an `Authorization` header is present, the gateway validates it strictly as a desktop bearer token. An invalid bearer returns `401 INVALID_TOKEN` and never falls back to cookies. Without an Authorization header, the session cookie is checked through BackAI `whoami`."),
      important("Same-origin by design", "The gateway does not add CORS headers. Browser requests must be same-origin, either served from the gateway origin or proxied under the website origin. The website's optional Hostinger Node server provides this same-origin proxy when `UMBA_GATEWAY_ORIGIN` is configured."),
      h("Response conventions"),
      p("JSON responses use `cache-control: no-store`, `pragma: no-store` and `x-content-type-options: nosniff`. Errors share one envelope:"),
      code("json", "{\n  \"error\": {\n    \"code\": \"MODEL_NOT_ALLOWED\",\n    \"message\": \"That model is not available on your plan\"\n  }\n}", "Error envelope"),
      table(["Code", "Typical status", "Meaning"], [
        ["`UNAUTHENTICATED`", "401", "Missing or invalid account session."],
        ["`INVALID_TOKEN`", "401", "Invalid or expired desktop bearer token."],
        ["`FORBIDDEN` / `ORIGIN_NOT_ALLOWED`", "403", "Request is not permitted from this origin."],
        ["`VALIDATION_FAILED`", "400", "Invalid field, path, decision, provider ID or package."],
        ["`INVALID_JSON`", "400", "Body is not a JSON object."],
        ["`PAYLOAD_TOO_LARGE`", "413", "Body exceeds the endpoint limit."],
        ["`NOT_FOUND` / `WORKSPACE_NOT_FOUND` / `PROJECT_NOT_FOUND` / `SESSION_NOT_FOUND` / `PROVIDER_NOT_FOUND`", "404", "Resource missing or outside the caller's tenant scope."],
        ["`MODEL_NOT_ALLOWED`", "400", "Model is not in the combined workspace catalog."],
        ["`MODELS_UNAVAILABLE`", "502", "BackAI model catalog could not be loaded."],
        ["`SAAS_UNAVAILABLE`", "503", "BackAI backend unreachable or failed."],
        ["`ENGINE_KEY_FAILED`", "403/502", "Workspace engine key could not be minted."],
        ["`ENGINE_ERROR` / `INTERNAL_ERROR`", "500/502", "Engine or gateway failure."],
        ["`FILE_TOO_LARGE`", "413", "File preview exceeds 2 MiB."],
        ["`RATE_LIMITED`", "429", "Fixed-window rate limit exceeded; includes `Retry-After` and `x-ratelimit-*` headers."],
        ["`INVALID_GRANT`", "400", "Invalid or expired PKCE grant or authorization code."],
      ]),
      h("Endpoint groups"),
      table(["Group", "Routes"], [
        ["Health", "`GET /api/umba/health` (no auth; `{status, backai}` 200/503), `GET /healthz` liveness, `GET /readyz` readiness, `GET /metrics` Prometheus (loopback or `UMBA_METRICS_TOKEN`)."],
        ["Profile", "`GET /api/umba/me` — identity and best-effort entitlements."],
        ["Catalog", "`GET /api/umba/models` — BackAI catalog plus `UMBA_EXTRA_MODELS`."],
        ["Usage", "`GET /api/umba/usage?days=N` — gateway-observed counters (90-day retention) plus real BackAI billing meters when available; reports `available:false` instead of inventing meters."],
        ["API keys", "`GET/POST /api/umba/keys`, `DELETE /api/umba/keys/:keyId`."],
        ["Workspaces and projects", "`GET/POST /api/umba/workspaces`, project list/create/get."],
        ["Providers", "Workspace-scoped provider list/create/get/patch/delete."],
        ["Sessions and engine", "Session CRUD, messages, prompt, model, agent, interrupt, permissions, diff, files, Git and capability routes."],
        ["Desktop auth", "`/api/desktop-auth/*` and `/desktop-auth/*` — see [Desktop authentication](/docs/desktop-auth)."],
      ]),
      h("Limits"),
      ul([
        "Default JSON request body limit is 1 MiB; prompt bodies allow 4 MiB. Auth proxy requests are capped at 1 MiB and time out after 20 seconds.",
        "Prompt text defaults to a 100,000-character maximum.",
        "Fixed-window, process-local rate limits: desktop-auth 240/min, `/api/auth/*` 120/min, `/api/umba/*` 600/min per client plus a per-tenant API limit. `429` responses include `Retry-After` and limit headers; forwarded client headers are trusted only with `UMBA_TRUST_PROXY=true`.",
        "Cookie-authenticated mutations require exact `Origin === UMBA_PUBLIC_URL`; mutations and auth failures are written to a mode `0600` JSONL audit log that rotates at 10 MiB, redacts secret fields and strips query strings.",
      ]),
      warn("Not present or not deployed", "There are no organization/RBAC/member endpoints, no project deletion endpoint, and no CORS headers. Independent CSRF testing and penetration testing have not been performed, log shipping/alerting is not configured, and the website console Usage view does not render `/api/umba/usage` yet. The gateway is not deployed on a public production origin."),
    ],
  },
  {
    slug: "umba-account",
    title: "UMBA Account",
    description: "Account sign-up, sign-in and session flow through the gateway to the BackAI backend.",
    category: "Accounts & platform",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("UMBA Account is the user-facing account experience. Under the hood it uses the connected BackAI customer-app's Better Auth email and password flows. UMBA CODE does not run a separate identity system in this repository."),
      important("An account is not an AI allowance", "An UMBA Account grants identity, tenancy and session access to the connected gateway. It does not grant third-party AI provider access, credits or quotas. Model access depends on your deployment's BackAI catalog and entitlements, or on provider keys you configure per workspace — see [Free AI and BYOK](/docs/free-ai)."),
      h("Site and console endpoints"),
      table(["Method and path", "Body", "Purpose"], [
        ["`POST /api/auth/sign-up/email`", "`{ \"name\", \"email\", \"password\" }`", "Create an account and start a session."],
        ["`POST /api/auth/sign-in/email`", "`{ \"email\", \"password\" }`", "Sign in with existing credentials."],
        ["`GET /api/auth/get-session`", "None", "Read the current session; returns no session when signed out."],
        ["`POST /api/auth/sign-out`", "None", "Sign out and clear the session cookie."],
      ]),
      p("The gateway proxies `/api/auth/*` to `BACKAI_CUSTOMER_APP_URL`, allowing only selected request headers and returning `content-type`, `location` and `Set-Cookie`. Cookies are scoped to the public origin, so the website and gateway must share that origin. Downstream responses use `cache-control: no-store`."),
      h("Sign-in journey on this website"),
      steps([
        { title: "Open the account page", text: "Visit /account. The page first asks /api/auth/get-session for an active session." },
        { title: "Sign in or create an account", text: "Submit credentials over the same-origin auth proxy. Passwords are sent only to the auth endpoint and are never stored in browser storage by this website." },
        { title: "Use the console", text: "After sign-in, the gateway checks your session through BackAI whoami before serving /api/umba/*. A new tenant may need a brief moment to be provisioned." },
        { title: "Sign out", text: "Sign out calls /api/auth/sign-out and clears the local page state." },
      ]),
      warn("Deployment requirement", "On a static-only deployment without a same-origin proxy to a UMBA Gateway, the account page cannot talk to an auth backend. It shows an explicit backend-unavailable message instead of simulating sign-in."),
      h("What is not verified or not available"),
      ul([
        "Social/OAuth login, SSO, two-factor authentication, email verification, password reset and account deletion were not tested and have no dedicated website UI.",
        "BackAI is Beta/pre-alpha. Tenant auto-provisioning can lag immediately after sign-up; the retained console retries briefly.",
        "Profile editing endpoints were not verified. The console's Account Settings page is read-only for identity.",
      ]),
    ],
  },
  {
    slug: "desktop-auth",
    title: "Desktop authentication",
    description: "How the gateway's PKCE compatibility broker connects UMBA CODE Desktop to UMBA Account.",
    category: "Accounts & platform",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("BackAI provides Better Auth sessions but no native OAuth 2.0 authorization-code plus PKCE server for a desktop public client. Rather than inventing backend endpoints, the UMBA Gateway implements a small compatibility broker over existing BackAI surfaces."),
      h("Flow"),
      steps([
        { title: "Start in the desktop app", text: "The desktop plugin generates PKCE S256 and state values, then opens the gateway /desktop-auth/authorize page in the system browser." },
        { title: "Sign in through UMBA Account", text: "The browser page signs in or creates an account via same-origin /api/auth/*, backed by BackAI." },
        { title: "Approve the request", text: "The page posts the state to /api/desktop-auth/approve with the browser session. The gateway verifies identity, creates a one-time code and returns a redirect to /desktop-auth/callback." },
        { title: "Collect the code and exchange it", text: "The desktop polls GET /api/desktop-auth/poll?state=… then calls POST /api/desktop-auth/token with the authorization code and PKCE verifier." },
        { title: "Store tokens securely", text: "The desktop validates and stores the access and refresh tokens in the OS secure credential store. The gateway stores only SHA-256 token hashes." },
      ]),
      h("Broker endpoints"),
      table(["Method and path", "Auth", "Behaviour"], [
        ["`GET /desktop-auth/authorize`", "Public", "Renders the branded sign-in/create-account page."],
        ["`GET /desktop-auth/callback`", "Public", "Renders the account-verified callback page."],
        ["`POST /api/desktop-auth/approve`", "Browser session + same-origin", "Completes the pending flow and returns a redirect with a one-time code."],
        ["`POST /api/desktop-auth/deny`", "Public + same-origin", "Marks the flow denied."],
        ["`GET /api/desktop-auth/poll?state=`", "Public", "Returns pending, approved with code, denied, expired or consumed."],
        ["`POST /api/desktop-auth/token`", "Public client with PKCE", "Exchanges authorization code or rotates a refresh token."],
        ["`GET /api/desktop-auth/session`", "Bearer access token", "Returns desktop session metadata."],
        ["`POST /api/desktop-auth/revoke`", "Token in body or bearer", "Revokes the session idempotently."],
        ["`POST /api/desktop-auth/logout`", "Bearer or refresh token", "Revokes tokens and best-effort signs out of BackAI."],
      ]),
      h("Security properties"),
      ul([
        "PKCE S256 with state binding; plain challenges and invalid client/redirect bindings are rejected.",
        "Authorization codes are one-time, short-lived (120 seconds default) and PKCE-verified in constant time.",
        "Access tokens (`umba_at_…`, default 900 seconds) and refresh tokens (`umba_rt_…`, default 30 days) are stored hashed; authorization codes and BackAI cookies are encrypted at rest.",
        "Refresh rotates the token pair. Reusing an already-rotated refresh token revokes the whole session and returns `400 INVALID_GRANT`.",
        "A valid desktop bearer can call `/api/umba/*`. An invalid bearer never falls back to cookies.",
        "Unauthenticated desktop-auth routes share an in-memory 240 req/60 s fixed-window throttle per client key.",
      ]),
      warn("What remains unverified", "The broker was verified by gateway tests and a live local flow with a disposable test account. Interactive OS keychain dialogs and system-browser return clicks in the real native app were not exercised. Native OS deep-link callback handling is not implemented; the desktop uses gateway polling."),
    ],
  },
  {
    slug: "console",
    title: "Web console",
    description: "The gateway console and the website console: what they manage, and what they deliberately do not.",
    category: "Accounts & platform",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      p("The repository includes a self-hosted gateway console (served by the gateway at `/`) and this website includes a gateway-connected developer console at `/console`. Both use only real gateway and auth endpoints. Neither is a replacement for the desktop app's full workspace."),
      h("What the website console covers"),
      table(["Section", "Route", "Backing API"], [
        ["Overview", "`/console`", "`/api/umba/me`, `/api/umba/models`"],
        ["Organizations", "`/console/organizations`", "No organization API exists — read-only explanation and tenant context."],
        ["Projects", "`/console/projects`", "Workspace list and project list/create."],
        ["API Keys", "`/console/api-keys`", "Key list/create/revoke via `/api/umba/keys`."],
        ["AI Providers", "`/console/providers`", "Workspace provider list/create/toggle/delete."],
        ["Models", "`/console/models`", "`GET /api/umba/models` with honest catalog notes."],
        ["Usage", "`/console/usage`", "Explicit unavailable state; this website console does not render `GET /api/umba/usage` yet."],
        ["Documentation", "`/console/documentation`", "In-console quick reference and links."],
        ["Account Settings", "`/console/settings`", "Session identity, entitlements summary and sign-out; read-only where no API exists."],
      ]),
      h("What the retained gateway console covers"),
      p("The gateway-served console is a vanilla ES module app with a strict CSP. It covers sign-in/create-account, workspaces and projects, sessions with streaming messages/tool calls/permission prompts, model picker, read-only file preview plus edit/save, Git status/diff, API keys, account/entitlements and workspace provider management, plus capability listings for agents, commands, skills, MCP servers and engine config."),
      note("Not the full desktop UI", "The web console does not reproduce the desktop terminal pane, rich editor, plugin system, terminal integration or Rune web bundle. Use the desktop app for the complete workspace experience."),
      h("Console safety behaviour on this website"),
      ul([
        "If the gateway is unreachable or returns a non-JSON response, console pages show a backend-unavailable state and do not invent data.",
        "Authentication failures show a sign-in-required state linking to /account.",
        "API key secrets exist only in temporary React state while the creation confirmation is open. They are never written to localStorage, sessionStorage or cookies by the website.",
        "No analytics or behavioural tracking is loaded.",
      ]),
    ],
  },
  {
    slug: "browser-extension",
    title: "Browser extension",
    description: "The honest status of the Browser Extension and Browser Bridge: not available in this branch.",
    category: "Operations & reference",
    readMinutes: 3,
    updated: docsUpdated,
    blocks: [
      important("No browser extension is available", "There is no Chrome extension or browser-bridge package in this repository branch, and no extension is published on the Chrome Web Store by this project. The Download Centre and homepage label the extension as unavailable rather than offering a placeholder download."),
      h("What exists instead"),
      p("The desktop app preserves OpenCode Desktop's built-in browser tooling. The desktop's browser panel is an in-app capability, not a separately installable browser extension, and it does not expose a Chrome extension package."),
      h("If you see an extension offered elsewhere"),
      p("Treat any third-party page offering an \"UMBA CODE Browser Extension\" or \"UMBA Browser Bridge\" download as unofficial. Check the GitHub repository's releases and source tree before installing anything. The website's external links point only to this repository and UMBA Consulting Engineers."),
      h("Status"),
      table(["Item", "Status"], [
        ["Chrome extension package", "Not present in this branch"],
        ["Browser bridge protocol", "Not present in this branch"],
        ["Desktop in-app browser panel", "Preserved from the OpenCode desktop feature set"],
        ["Download Centre state", "Marked unavailable"],
      ]),
    ],
  },
  {
    slug: "deployment",
    title: "Deployment",
    description: "Gateway deployment profiles, hardening, Kubernetes options and website hosting topology.",
    category: "Operations & reference",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("UMBA CODE has two separately deployable pieces: the self-hosted backend stack (BackAI foundation plus UMBA Gateway) and the official static website. Deploy them independently and connect them only through explicit environment configuration."),
      h("Gateway stack profiles"),
      table(["Profile", "Services", "Intended use"], [
        ["`base`", "Postgres, BackAI runtime, customer-app, gateway. Extra BackAI services excluded.", "Minimal local or self-hosted evaluation."],
        ["`dev`", "Adds source watch mounts, loopback BackAI ports and deterministic mock LLM.", "Local development only; never production."],
        ["`prod`", "Requires HTTPS `UMBA_PUBLIC_URL` and 32-byte encryption key; gateway read-only rootfs, tmpfs `/tmp`, no-new-privileges and six required capabilities.", "Hardening baseline; not production-verified as shipped."],
      ]),
      h("Production requirements and blockers"),
      ul([
        "BackAI is Beta/pre-alpha. Rotate default database credentials, use managed Postgres/S3 where required, set real auth/KMS/encryption secrets and terminate TLS at a trusted reverse proxy with WAF and monitoring.",
        "A single gateway instance backs one SQLite registry and local workspace engines on a ReadWriteOnce volume. Multiple gateway replicas are unsupported.",
        "Kubernetes manifest and Helm chart cover the gateway only (single replica, `Recreate`, RWO PVC) and expect BackAI to be external.",
        "Backup/restore, TLS termination, full-stack Compose startup and production provider keys were not executed in V1 verification.",
      ]),
      h("Website deployment on Hostinger"),
      p("The website is a static Vite build with per-route pre-rendered HTML. The recommended Hostinger setup is a **Node.js Web App** connected to GitHub, with root directory `services/website`, build script `build` and an optional Node entry server that adds clean URLs, security headers and a same-origin `/api/*` proxy to your gateway."),
      table(["Mode", "What works", "What needs a proxy"], [
        ["Static-only deployment", "Every marketing, docs, models, pricing, download and legal page; GitHub Releases stays live.", "Account and console show backend unavailable."],
        ["Node Web App + `UMBA_GATEWAY_ORIGIN`", "All pages plus UMBA Account sign-in and developer console through same-origin `/api/*`.", "Requires a reachable HTTPS gateway and gateway `UMBA_PUBLIC_URL` set to the website origin."],
      ]),
      note("Plan capability check", "Hostinger's official docs state that Node.js Web Apps are available on Web and Cloud hosting plans and support GitHub connection, Bun/Node runtimes, root directory and build output settings. Exact labels and resource limits vary by plan. Confirm your plan supports Node.js Web Apps before deploying; static HTML/PHP Git integration does not document a build step. See the repository deployment guide for full steps and caveats."),
      h("Environment for the optional Node server"),
      code("bash", "PORT=<provided by Hostinger>\nUMBA_GATEWAY_ORIGIN=https://gateway.example.com\nUMBA_FORCE_HTTPS=1   # optional if TLS is terminated upstream", "Server environment"),
      warn("No production DNS or deployment without approval", "Do not change production DNS records or publish the site from an unapproved branch. The GitHub connection should target the branch your team designates after review."),
    ],
  },
  {
    slug: "security-privacy",
    title: "Security and privacy",
    description: "Verified security properties, privacy choices on this website, and residual risks that remain open.",
    category: "Operations & reference",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("This page summarises verified controls and explicit gaps. It is not an independent security audit. The repository records the full scope and residual risk list in its security reassessment and V1 security report."),
      h("Verified controls"),
      ul([
        "Production configuration fails closed on missing HTTPS public URL, weak encryption keys and invalid bounds.",
        "Provider settings, workspace engine keys and random engine passwords are encrypted at rest with AES-256-GCM and HKDF-SHA256 per-record keys; API responses mask secrets or omit them.",
        "Cookie-authenticated state-changing requests to `/api/auth/*` and `/api/umba/*` require an exact same-origin `Origin` header; missing or cross-origin requests return `403 ORIGIN_NOT_ALLOWED`. Desktop-auth approve/deny check Origin too, and bearer requests are exempt.",
        "Default agent permissions require approval for `shell` execution and `external_directory` access; explicit user rules can override intentionally.",
        "Fixed-window gateway rate limits cover desktop-auth, auth proxy and `/api/umba/*` with `Retry-After` headers; audit logging redacts secrets and strips query strings; `/metrics` requires a token or loopback access.",
        "Desktop bearer tokens are validated strictly and never fall back to cookies; refresh tokens rotate with reuse detection.",
        "Desktop authorization codes are single-use, PKCE S256 verified in constant time, and stored hashed or encrypted.",
        "Gateway console pages and desktop-auth pages use a strict CSP and DOM text rendering rather than untrusted HTML.",
        "Kubernetes and Docker hardening: gateway runs non-root where configured, read-only rootfs in prod, dropped capabilities except the minimum set, no Docker socket mount and no service-account token in probes.",
        "Updater trust fails closed: upstream update hosts are rejected and signatures are required when a production feed is configured.",
      ]),
      h("This website's privacy posture"),
      ul([
        "No analytics, advertising pixels, third-party fonts, external scripts or tracking cookies are loaded.",
        "No API keys, tokens, passwords, provider secrets or account credentials are written to localStorage, sessionStorage or cookies by the website.",
        "Theme choice and form state live in memory for the current page view only.",
        "Download Centre fetches public release metadata directly from the GitHub REST API from your browser; no proxy is involved for that request.",
      ]),
      h("Open risks and untested areas"),
      table(["Area", "Status"], [
        ["CSRF on `/api/umba/*` cookie routes", "Exact-Origin enforcement is implemented and tested for cookie mutations; there is no per-session CSRF token and no independent penetration test."],
        ["Rate limiting", "Process-local fixed-window limits exist for desktop-auth, auth proxy and `/api/umba/*`. They are not distributed; edge limiting/WAF was not configured or executed."],
        ["Audit, metrics and alerting", "Redacted rotating JSONL audit log, Prometheus `/metrics` and `/healthz`/`/readyz` probes exist. Log/metric shipping, tracing and alerting are not configured or deployed."],
        ["Gateway workspace secrets", "Workspace engine keys/passwords are encrypted at rest (`enc:v1:` AES-256-GCM/HKDF); no automated key rotation, and backups omit the key file."],
        ["Symlink escape", "Path validation is lexical; symlink escape through the engine outside a project directory was not tested or blocked."],
        ["Permissions", "Default agent rules now require approval for shell execution and external directory access; explicit user allow overrides and interactive OS prompts were not exercised end-to-end."],
        ["Desktop auth and token storage", "PKCE S256, single-use hashed codes, hashed tokens, refresh rotation/reuse revocation and fail-closed OS credential-store plugin paths are tested; no production gateway endpoint, live browser handoff or interactive OS keychain dialog was exercised."],
        ["Production hardening", "No deployed production gateway/TLS reverse proxy, backup/restore drill, WAF/monitoring or independent penetration test has been executed."],
      ]),
      h("Reporting security issues"),
      p("Report suspected vulnerabilities privately through the contact route listed on the GitHub repository profile or open a minimal issue without exploit details. Do not include secrets, tokens or personal data in public issues."),
    ],
  },
  {
    slug: "limitations",
    title: "Known limitations",
    description: "Consolidated list of release blockers, unverified surfaces and unsupported operations.",
    category: "Operations & reference",
    readMinutes: 6,
    updated: docsUpdated,
    blocks: [
      p("V1 is **No-Go for production/public release as-is** and ready for review and development/pilot evaluation with explicit blockers. Nothing incomplete is described as finished on this website."),
      h("Release blockers"),
      ol([
        "**No signed installers or release feed.** No public releases, tags, signed macOS/Windows/Linux installers or OS keychain dialogs have been verified. Auto-updates stay disabled until a UMBA-signed feed and trust root exist.",
        "**Native platform gaps.** CI builds passed for macOS arm64/x64, Windows x64 and Linux x64/arm64. Desktop runtime and offscreen rendering were exercised only on macOS arm64; Windows and Linux desktop UI flows and interactive clicks were not exercised. CI artifacts are not public installers.",
        "**BackAI readiness.** BackAI is Beta/pre-alpha with rough edges: no idempotency keys, missing standard rate-limit headers, boot migrations and incomplete workload modules. The pinned minimal stack keeps dev-oriented database credentials and has not been production-hardened.",
        "**Full deployment runtime.** A full Compose build/up, production TLS/reverse proxy, backup/restore drills, WAF and monitoring were not completed.",
        "**Single-instance gateway.** SQLite registry plus local engines on one volume; no multi-replica clustering. Rate limits are per process, and audit/metrics stay local with no shipping or alerting configured.",
        "**Residual security gaps.** Exact-Origin CSRF enforcement is tested but there is no per-session CSRF token or independent penetration test; path validation is lexical and symlink escape is untested; encryption-key rotation is manual; no shell permission auto-execution gap remains under default rules.",
      ]),
      h("Product and console gaps"),
      ul([
        "No organizations, teams, RBAC or member management API; the console marks Organizations unavailable.",
        "The gateway exposes `GET /api/umba/usage` (gateway counters plus BackAI billing meters when available), but this website console does not render it yet and says so rather than inventing analytics.",
        "No project delete endpoint; workspace deletion automation and key rotation are not implemented.",
        "Web console does not reproduce terminal pane, rich editor, plugin UI or Rune web bundle.",
        "No browser extension or Browser Bridge in this branch.",
        "No social/OAuth login, SSO, 2FA, email verification, password reset or account deletion flows were tested; the website exposes email/password only.",
        "The former gateway console stored only UI selections such as model/workspace IDs in localStorage. This website stores no secrets or credentials in browser storage.",
        "Only English desktop locale catalogs and root README were rebranded; localized non-English docs remain upstream-branded.",
      ]),
      h("Provider and billing gaps"),
      ul([
        "No real third-party provider API keys were exercised through the gateway; provider CRUD and masking were verified with local fixtures.",
        "No paid billing, Stripe checkout or plan-limit infrastructure is configured or tested. This website sells no plans.",
        "UMBA Account does not grant third-party AI access or quotas.",
        "Free-tier facts in the Models directory are dated editorial summaries of official provider docs. Providers change terms without notice; always confirm on official pages.",
      ]),
      h("What was verified"),
      p("Gateway/provider/security unit tests, integration tests against a pinned local BackAI stack and mock LLM, real gateway Docker and Kubernetes probes, a live desktop-auth browser flow, and a native macOS arm64 offscreen desktop render. Website builds and tests are recorded in the repository's website acceptance report with their own evidence and fixture boundaries."),
    ],
  },
  {
    slug: "troubleshooting",
    title: "Troubleshooting",
    description: "Practical diagnosis for account, console, release, docs and deployment problems.",
    category: "Operations & reference",
    readMinutes: 5,
    updated: docsUpdated,
    blocks: [
      h("Account or console says the backend is unavailable"),
      p("This website calls same-origin `/api/auth/*` and `/api/umba/*`. On a static-only deployment, or when the gateway is unreachable, these endpoints cannot answer with JSON."),
      ul([
        "Check `GET /api/umba/health` on the same origin. `{ \"status\": \"ok\", \"backai\": true }` with HTTP 200 means the gateway can reach BackAI.",
        "HTTP 503 with `degraded` means the gateway is running but BackAI whoami failed.",
        "If you get HTML or 404 instead of JSON, no same-origin gateway proxy is configured. On a Hostinger Node Web App set `UMBA_GATEWAY_ORIGIN` and redeploy.",
        "Confirm gateway `UMBA_PUBLIC_URL` equals your website origin (for example `https://code.umbaconsulting.com`) so cookies and Origin checks align.",
      ]),
      h("Download Centre shows no releases"),
      p("The page reads `api.github.com/repos/ivonexauce/UMBA-CODE-V1/releases` in your browser. No releases or tags are published yet, so \"no releases\" is the accurate state. If the request fails, check GitHub rate limits or network access and use the \"View all releases on GitHub\" link."),
      h("Sign-up succeeds but the console returns 401"),
      p("BackAI tenant provisioning can lag briefly after account creation. Wait a moment and reload. If the problem persists, check gateway logs and whoami responses. An invalid desktop bearer token returns `INVALID_TOKEN` and never falls back to cookies."),
      h("API key creation fails or returns 403/502"),
      ul([
        "Key names must be 1–80 characters and non-empty.",
        "BackAI key creation can take more than eight seconds; the gateway timeout is 30 seconds.",
        "`ENGINE_KEY_FAILED` usually means the BackAI `/api/v1/me/keys` call failed during workspace creation.",
        "Ensure the key ID you revoke is a valid UUID; malformed IDs return `400 VALIDATION_FAILED`.",
      ]),
      h("Models list is empty or unavailable"),
      ul([
        "`502 MODELS_UNAVAILABLE` means the gateway could not load the catalog from BackAI.",
        "`.env` may not set `UMBA_DEFAULT_MODEL`; the gateway falls back to the first tool-capable model.",
        "Workspace provider models only participate in workspace-context resolution. Adding a provider stops the workspace engine so the next request rebuilds config from active providers.",
      ]),
      h("Provider creation or update is rejected"),
      ul([
        "Use a lowercase slug for `provider_id` and avoid reserved IDs `backai`, `ollama` and `opencode`.",
        "The `package` must match `@opencode/ai/providers/<name>`.",
        "Keep `models` as a JSON object with valid model IDs and at most 500 entries.",
        "When editing a provider, echo masked settings back to preserve stored secrets, or supply a new value to replace them.",
      ]),
      h("Docs search or copy button does not work"),
      p("Search runs locally in the browser over the bundled documentation index. Copy buttons use the Clipboard API, which requires a secure context (HTTPS or localhost). If clipboard access is denied, select the code text and copy it manually."),
    ],
  },
  {
    slug: "faq",
    title: "FAQ",
    description: "Straight answers about pricing, account access, AI quotas, installers and self-hosting.",
    category: "Operations & reference",
    readMinutes: 4,
    updated: docsUpdated,
    blocks: [
      h("Is UMBA CODE free?"),
      p("The UMBA CODE source is released under the MIT License and includes upstream OpenCode code under its preserved MIT notice. This website does not sell subscriptions or process payments, and no paid pricing has been announced. Running the software still has real costs you control: hardware, hosting for the gateway/BackAI stack, and any third-party AI provider usage under your own account."),
      h("Does UMBA Account give me free AI access?"),
      p("No. UMBA Account is identity, tenancy and session access. It does not create third-party provider quotas or free credits. AI access depends on the model catalog and entitlements of your connected BackAI deployment, or on provider API keys that you add per workspace. See [Free AI and BYOK](/docs/free-ai)."),
      h("How is UMBA CODE related to OpenCode?"),
      p("UMBA CODE is an independent distribution built on the open-source OpenCode project (v2.6.1 in V1), minimally rebranded for UMBA Consulting Engineers. It is not affiliated with, sponsored by or endorsed by the OpenCode team or Anomaly Innovations. The repository's LICENSE and NOTICE preserve upstream attribution."),
      h("Can I download an installer today?"),
      p("Not yet. No GitHub Releases or tags are published for the repository. The Download Centre reads GitHub Releases directly and will show real artifacts, dates, checksums and signatures only when they exist. Never use an unofficial mirror."),
      h("Why does Organizations or Usage look empty in the console?"),
      p("Organizations have no gateway API, so the console explains that instead of showing one. The gateway exposes `GET /api/umba/usage` for gateway-observed counters and real BackAI billing meters when available, but this website console does not render it yet and shows an explicit unavailable state rather than fabricated numbers. Provider dashboards remain the source of truth for third-party usage and cost."),
      h("Where do my provider API keys go?"),
      p("On this website, nowhere. The website never asks for provider keys. In the console's AI Providers page, credentials you submit go to your configured gateway, are encrypted at rest with AES-256-GCM and HKDF-derived per-record keys, and are masked in API responses. Your browser does not save them to web storage."),
      h("Does the website store keys or track me?"),
      p("No. The website has no analytics, no third-party scripts and no web-storage persistence for account data or API keys. A newly created tenant API key is held only in temporary page state until you dismiss it, and you must copy it before leaving."),
      h("Can I self-host the website and the backend?"),
      p("Yes, both are in the repository. The website builds to static files and can run static or behind the provided optional Node server. The backend deployment profiles are documented, but production hardening, TLS, backup/restore and full-stack verification remain release blockers — see [Deployment](/docs/deployment)."),
      h("Is there a browser extension?"),
      p("No. This branch contains no Chrome extension or browser bridge. The desktop app's built-in browser tooling is not a browser extension. See [Browser extension](/docs/browser-extension)."),
    ],
  },
]

export function getDoc(slug: string): DocSection | undefined {
  return docs.find((doc) => doc.slug === slug)
}

export function getDocIndex(slug: string): number {
  return docs.findIndex((doc) => doc.slug === slug)
}

export function getAdjacentDocs(slug: string): { previous: DocSection | null; next: DocSection | null } {
  const index = getDocIndex(slug)
  if (index === -1) return { previous: null, next: null }
  return {
    previous: index > 0 ? docs[index - 1]! : null,
    next: index < docs.length - 1 ? docs[index + 1]! : null,
  }
}

export const docCategories: DocCategory[] = ["Getting started", "Using UMBA CODE", "Accounts & platform", "Operations & reference"]

export function docsByCategory(): { category: DocCategory; docs: DocSection[] }[] {
  return docCategories.map((category) => ({ category, docs: docs.filter((doc) => doc.category === category) }))
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function docHeadings(doc: DocSection): { id: string; text: string }[] {
  return doc.blocks
    .filter((block): block is { type: "heading"; text: string } => block.type === "heading")
    .map((block) => ({ id: slugifyHeading(block.text), text: block.text }))
}

export function docPlainText(doc: DocSection): string {
  const parts: string[] = [doc.title, doc.description]
  for (const block of doc.blocks) {
    switch (block.type) {
      case "paragraph":
      case "heading":
        parts.push(block.text)
        break
      case "list":
        parts.push(...block.items)
        break
      case "callout":
        parts.push(block.title, block.text)
        break
      case "code":
        parts.push(block.label ?? "", block.code)
        break
      case "table":
        parts.push(block.head.join(" "), ...block.rows.map((row) => row.join(" ")))
        break
      case "steps":
        parts.push(...block.items.flatMap((item) => [item.title, item.text]))
        break
    }
  }
  return parts.join(" ")
}
