export interface ApiEndpoint {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"
  path: string
  auth: string
  summary: string
  request?: string
  response?: string
}

export interface ApiGroup {
  id: string
  title: string
  description: string
  endpoints: ApiEndpoint[]
}

export const apiGroups: ApiGroup[] = [
  {
    id: "health",
    title: "Health",
    description: "Unauthenticated readiness check used by container and uptime probes.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/health",
        auth: "Public",
        summary: "Checks whether the gateway can reach the BackAI runtime.",
        response: "200 { status: \"ok\", backai: true } or 503 { status: \"degraded\", backai: false }",
      },
    ],
  },
  {
    id: "account-auth",
    title: "Account authentication",
    description:
      "Proxied to BackAI customer-app Better Auth. Cookies are scoped to the public gateway/website origin and all responses are no-store.",
    endpoints: [
      {
        method: "POST",
        path: "/api/auth/sign-up/email",
        auth: "Public",
        summary: "Create an UMBA Account and start a browser session.",
        request: "{ name: string, email: string, password: string }",
        response: "Better Auth session response and Set-Cookie headers",
      },
      {
        method: "POST",
        path: "/api/auth/sign-in/email",
        auth: "Public",
        summary: "Sign in with email and password.",
        request: "{ email: string, password: string }",
      },
      {
        method: "GET",
        path: "/api/auth/get-session",
        auth: "Session cookie (optional)",
        summary: "Read the active account session, or a null session when signed out.",
      },
      {
        method: "POST",
        path: "/api/auth/sign-out",
        auth: "Session cookie",
        summary: "End the account session.",
      },
    ],
  },
  {
    id: "profile",
    title: "Profile and entitlements",
    description: "Resolves the caller's tenant identity. Requires an UMBA Account session cookie or desktop bearer token.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/me",
        auth: "Session cookie or desktop bearer",
        summary: "Return tenant/user identity and best-effort plan entitlements.",
        response: "{ identity: { tenantId, userId }, entitlements: object | null }",
      },
    ],
  },
  {
    id: "catalog",
    title: "Model catalog",
    description:
      "BackAI catalog plus operator UMBA_EXTRA_MODELS. Workspace provider models are merged only when resolving in a workspace context.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/models",
        auth: "Session cookie or desktop bearer",
        summary: "List catalog models and the default model ID.",
        response: "{ models: Array<{ id, display_name, provider, providerID, supports_tools, supports_streaming, prompt_usd_per_1m, completion_usd_per_1m }>, default: string }",
      },
    ],
  },
  {
    id: "usage",
    title: "Usage",
    description:
      "Aggregates gateway-observed usage events (90-day retention) and proxies real BackAI billing meters when available. Reports available:false instead of inventing meters.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/usage",
        auth: "Session cookie or desktop bearer",
        summary: "Read gateway-observed usage counters for the tenant and BackAI billing meters when the backend supplies them.",
        response: "{ available: boolean, gateway: object, meters: object | null } (exact shape depends on BackAI billing availability)",
      },
    ],
  },
  {
    id: "api-keys",
    title: "Tenant API keys",
    description:
      "BackAI-owned tenant keys for direct API usage such as /api/v1/llm/*. The secret value is returned only once on creation.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/keys",
        auth: "Session cookie or desktop bearer",
        summary: "List key metadata; secret values are never returned.",
        response: "{ keys: Array<{ id, tenant_id, prefix, name, scopes, created_by, created_at, last_used_at, expires_at, revoked_at, ... }> }",
      },
      {
        method: "POST",
        path: "/api/umba/keys",
        auth: "Session cookie or desktop bearer",
        summary: "Create a key with llm:read and llm:write scopes.",
        request: "{ name: string } (1–80 chars)",
        response: "BackAI creation response including one-time value",
      },
      {
        method: "DELETE",
        path: "/api/umba/keys/:keyId",
        auth: "Session cookie or desktop bearer",
        summary: "Revoke a key. keyId must be a UUID.",
      },
    ],
  },
  {
    id: "workspaces-projects",
    title: "Workspaces and projects",
    description:
      "Tenant-scoped registry stored in gateway SQLite. The first GET /workspaces for a tenant creates a Default workspace and mints its engine key.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/workspaces",
        auth: "Session cookie or desktop bearer",
        summary: "List workspaces; provisions Default workspace if none exists.",
        response: "{ workspaces: Array<{ id, name, createdAt, projectCount }> }",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces",
        auth: "Session cookie or desktop bearer",
        summary: "Create a workspace.",
        request: "{ name: string } (2–60 chars)",
        response: "201 { workspace }",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects",
        auth: "Session cookie or desktop bearer",
        summary: "List projects in a workspace.",
        response: "{ projects: Array<{ id, workspaceId, name, slug, createdAt }> }",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects",
        auth: "Session cookie or desktop bearer",
        summary: "Create a project directory and registry row.",
        request: "{ name: string } (1–60 chars)",
        response: "201 { project }",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId",
        auth: "Session cookie or desktop bearer",
        summary: "Read one project.",
      },
    ],
  },
  {
    id: "providers",
    title: "Workspace providers",
    description:
      "Per-workspace BYOK providers. Secret-like settings are encrypted at rest and masked as ***last4 in responses. Mutations stop the workspace engine so config rebuilds on next use.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/providers",
        auth: "Session cookie or desktop bearer",
        summary: "List workspace providers with masked settings.",
        response: "{ providers: Array<{ id, provider_id, package, name, settings, models, is_active, created_at, updated_at }> }",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/providers",
        auth: "Session cookie or desktop bearer",
        summary: "Create a workspace provider. provider_id is a slug; reserved IDs: backai, ollama, opencode.",
        request: "{ provider_id, name?, package: \"@opencode/ai/providers/<name>\", settings, models }",
        response: "201 { provider } with masked settings",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/providers/:providerId",
        auth: "Session cookie or desktop bearer",
        summary: "Read one provider.",
      },
      {
        method: "PATCH",
        path: "/api/umba/workspaces/:ws/providers/:providerId",
        auth: "Session cookie or desktop bearer",
        summary: "Update name, settings, models or is_active. Echoed masked secrets are preserved.",
        request: "{ name?, settings?, models?, is_active? }",
      },
      {
        method: "DELETE",
        path: "/api/umba/workspaces/:ws/providers/:providerId",
        auth: "Session cookie or desktop bearer",
        summary: "Delete a provider.",
        response: "{ ok: true }",
      },
    ],
  },
  {
    id: "sessions",
    title: "Sessions and prompts",
    description:
      "Project-scoped session routes enforce ownership and verify that each session belongs to the project directory before proxying to the workspace engine.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions",
        auth: "Session cookie or desktop bearer",
        summary: "List sessions for the project directory (limit 100).",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions",
        auth: "Session cookie or desktop bearer",
        summary: "Create a session. Model must be in the combined workspace catalog or returns 400 MODEL_NOT_ALLOWED.",
        request: "{ title?, agent?, model?: string | { id: string } }",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid",
        auth: "Session cookie or desktop bearer",
        summary: "Read a session.",
      },
      {
        method: "PATCH",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid",
        auth: "Session cookie or desktop bearer",
        summary: "Update a session title.",
        request: "{ title: string | null }",
      },
      {
        method: "DELETE",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid",
        auth: "Session cookie or desktop bearer",
        summary: "Delete a session.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/messages",
        auth: "Session cookie or desktop bearer",
        summary: "List messages. Query: order=asc|desc, limit=1..200.",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/prompt",
        auth: "Session cookie or desktop bearer",
        summary: "Send a prompt to the engine.",
        request: "{ text: string, delivery?: string } — up to 100,000 chars; 4 MiB body limit",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/model",
        auth: "Session cookie or desktop bearer",
        summary: "Switch the session model after catalog authorization.",
        request: "{ model: string | { id: string } }",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/agent",
        auth: "Session cookie or desktop bearer",
        summary: "Switch the active agent slug.",
        request: "{ agent: string }",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/interrupt",
        auth: "Session cookie or desktop bearer",
        summary: "Interrupt the active response.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/permission",
        auth: "Session cookie or desktop bearer",
        summary: "Read pending permission requests.",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/permission/:requestId/reply",
        auth: "Session cookie or desktop bearer",
        summary: "Reply to a permission request.",
        request: "{ decision: \"once\" | \"always\" | \"reject\", message?: string }",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/sessions/:sid/diff",
        auth: "Session cookie or desktop bearer",
        summary: "Read the session diff.",
      },
    ],
  },
  {
    id: "files-git",
    title: "Files and Git",
    description:
      "Relays file and Git operations to the workspace engine. Paths are project-relative and validated lexically; symlink escape was not tested or blocked.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/files",
        auth: "Session cookie or desktop bearer",
        summary: "List project files. Query: path.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/files/content",
        auth: "Session cookie or desktop bearer",
        summary: "Read a text file preview up to 2 MiB. Query: path.",
      },
      {
        method: "POST",
        path: "/api/umba/workspaces/:ws/projects/:projectId/files/write",
        auth: "Session cookie or desktop bearer",
        summary: "Write a file from the raw request body. Query: path.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/git/status",
        auth: "Session cookie or desktop bearer",
        summary: "Read Git status for the project directory.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/git/diff",
        auth: "Session cookie or desktop bearer",
        summary: "Read Git diff. Query: mode=working|branch|committed, plus optional base, context, untracked.",
      },
    ],
  },
  {
    id: "capabilities",
    title: "Engine capabilities",
    description: "Project-scoped engine capability surfaces used by the retained console's Capabilities tab.",
    endpoints: [
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/agents",
        auth: "Session cookie or desktop bearer",
        summary: "List engine agents.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/commands",
        auth: "Session cookie or desktop bearer",
        summary: "List engine commands.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/skills",
        auth: "Session cookie or desktop bearer",
        summary: "List engine skills.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/mcp",
        auth: "Session cookie or desktop bearer",
        summary: "List MCP servers.",
      },
      {
        method: "PUT",
        path: "/api/umba/workspaces/:ws/projects/:projectId/mcp/:server",
        auth: "Session cookie or desktop bearer",
        summary: "Create or update an MCP server entry.",
      },
      {
        method: "DELETE",
        path: "/api/umba/workspaces/:ws/projects/:projectId/mcp/:server",
        auth: "Session cookie or desktop bearer",
        summary: "Remove an MCP server entry.",
      },
      {
        method: "GET",
        path: "/api/umba/workspaces/:ws/projects/:projectId/config",
        auth: "Session cookie or desktop bearer",
        summary: "Read engine config.",
      },
      {
        method: "PATCH",
        path: "/api/umba/workspaces/:ws/projects/:projectId/config",
        auth: "Session cookie or desktop bearer",
        summary: "Patch engine config.",
      },
    ],
  },
  {
    id: "desktop-auth",
    title: "Desktop authentication broker",
    description:
      "Compatibility broker for UMBA CODE Desktop using PKCE S256 and opaque tokens. Public token/poll routes use a process-local fixed-window rate limit (240 requests/min per client key).",
    endpoints: [
      {
        method: "GET",
        path: "/desktop-auth/authorize",
        auth: "Public browser page",
        summary: "Starts the browser handoff after validating client, redirect URI, S256 challenge and state.",
      },
      {
        method: "GET",
        path: "/desktop-auth/callback",
        auth: "Public browser page",
        summary: "Displays account-verified status after approval.",
      },
      {
        method: "POST",
        path: "/api/desktop-auth/approve",
        auth: "BackAI session cookie + same-origin",
        summary: "Approves a pending flow and returns { redirect } containing a one-time code.",
        request: "{ state: string }",
      },
      {
        method: "POST",
        path: "/api/desktop-auth/deny",
        auth: "Public + same-origin",
        summary: "Denies a pending flow.",
        request: "{ state: string }",
      },
      {
        method: "GET",
        path: "/api/desktop-auth/poll",
        auth: "Public",
        summary: "Poll flow state. Query: state. Returns pending, approved + code, denied, expired or consumed.",
      },
      {
        method: "POST",
        path: "/api/desktop-auth/token",
        auth: "Public client + PKCE",
        summary: "Exchange an authorization code or rotate a refresh token.",
        request: "{ grant_type: \"authorization_code\" | \"refresh_token\", code, code_verifier, client_id, redirect_uri }",
        response: "{ access_token, refresh_token, token_type: \"Bearer\", expires_in, refresh_expires_in, account }",
      },
      {
        method: "GET",
        path: "/api/desktop-auth/session",
        auth: "Desktop bearer",
        summary: "Return { account, expiresAt, scope: \"desktop\" }.",
      },
      {
        method: "POST",
        path: "/api/desktop-auth/revoke",
        auth: "Bearer or token in body",
        summary: "Revoke the token's session.",
      },
      {
        method: "POST",
        path: "/api/desktop-auth/logout",
        auth: "Bearer or refresh token",
        summary: "Revoke tokens and best-effort sign out of BackAI.",
      },
    ],
  },
  {
    id: "backai-external",
    title: "BackAI APIs (external)",
    description:
      "Served by the connected BackAI runtime, not proxied by this website. Direct clients authenticate with an UMBA Account tenant API key carrying llm:read and llm:write. Actual availability and adapters depend on your deployment.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/llm/models",
        auth: "Tenant API key",
        summary: "List BackAI LLM catalog models (external BackAI runtime endpoint).",
      },
      {
        method: "POST",
        path: "/api/v1/llm/chat/completions",
        auth: "Tenant API key",
        summary: "Chat completion endpoint provided by BackAI's LLM gateway (external).",
      },
      {
        method: "POST",
        path: "/api/v1/llm/embeddings",
        auth: "Tenant API key",
        summary: "Embeddings endpoint listed in the pinned BackAI OpenAPI document (external).",
      },
    ],
  },
]

export const errorCodes: { code: string; status: string; meaning: string }[] = [
  { code: "UNAUTHENTICATED", status: "401", meaning: "Missing or invalid UMBA Account session." },
  { code: "INVALID_TOKEN", status: "401", meaning: "Invalid or expired desktop bearer token; no cookie fallback." },
  { code: "ORIGIN_NOT_ALLOWED", status: "403", meaning: "Request Origin does not equal the configured public gateway origin." },
  { code: "VALIDATION_FAILED", status: "400", meaning: "Field, path, provider ID/package or decision failed validation." },
  { code: "INVALID_JSON", status: "400", meaning: "Request body is not a JSON object." },
  { code: "PAYLOAD_TOO_LARGE", status: "413", meaning: "Body exceeds the endpoint's byte limit." },
  { code: "NOT_FOUND", status: "404", meaning: "Unknown route or resource not found." },
  { code: "WORKSPACE_NOT_FOUND", status: "404", meaning: "Workspace does not exist in the caller's tenant." },
  { code: "PROJECT_NOT_FOUND", status: "404", meaning: "Project does not exist in the workspace." },
  { code: "SESSION_NOT_FOUND", status: "404", meaning: "Session is absent or outside the project directory." },
  { code: "PROVIDER_NOT_FOUND", status: "404", meaning: "Workspace provider not found." },
  { code: "MODEL_NOT_ALLOWED", status: "400", meaning: "Model is outside the combined workspace catalog." },
  { code: "MODELS_UNAVAILABLE", status: "502", meaning: "Could not load the catalog from BackAI." },
  { code: "ENGINE_KEY_FAILED", status: "403 / 502", meaning: "Could not mint the workspace's BackAI engine key." },
  { code: "SAAS_UNAVAILABLE", status: "503", meaning: "BackAI backend unreachable or failed." },
  { code: "ENGINE_ERROR", status: "502", meaning: "Workspace engine returned an error status." },
  { code: "FILE_TOO_LARGE", status: "413", meaning: "File preview exceeds 2 MiB." },
  { code: "RATE_LIMITED", status: "429", meaning: "Fixed-window rate limit exceeded; includes Retry-After and x-ratelimit-* headers." },
  { code: "INVALID_GRANT", status: "400 / 401", meaning: "Invalid, expired or reused PKCE grant or refresh token." },
  { code: "INTERNAL_ERROR", status: "500", meaning: "Unexpected gateway failure; details are logged server-side." },
]

export interface CodeSample {
  id: string
  label: string
  language: string
  code: string
}

export const developerSamples: CodeSample[] = [
  {
    id: "health",
    label: "Health check",
    language: "bash",
    code: `curl -sS https://code.umbaconsulting.com/api/umba/health
# 200 {"status":"ok","backai":true}
# 503 {"status":"degraded","backai":false}`,
  },
  {
    id: "profile",
    label: "Profile (browser session)",
    language: "js",
    code: `// Same-origin browser fetch; cookies are sent automatically.
const res = await fetch("/api/umba/me", {
  credentials: "same-origin",
  headers: { accept: "application/json" },
});

if (!res.ok) {
  const { error } = await res.json();
  throw new Error(\`\${error.code}: \${error.message}\`);
}

const { identity, entitlements } = await res.json();
console.log(identity.tenantId, identity.userId, entitlements);`,
  },
  {
    id: "desktop-bearer",
    label: "Desktop bearer",
    language: "bash",
    code: `# Tokens are obtained by the UMBA CODE Desktop PKCE flow.
# Never fall back to cookies when sending a bearer token.
curl -sS https://gateway.example.com/api/umba/workspaces \\
  -H "Authorization: Bearer $UMBA_DESKTOP_ACCESS_TOKEN" \\
  -H "Accept: application/json"`,
  },
  {
    id: "create-key",
    label: "Create a tenant API key",
    language: "js",
    code: `const res = await fetch("/api/umba/keys", {
  method: "POST",
  credentials: "same-origin",
  headers: { "content-type": "application/json", accept: "application/json" },
  body: JSON.stringify({ name: "laptop-cli" }),
});

const data = await res.json();
if (!res.ok) throw new Error(data?.error?.message ?? "Key creation failed");

// Show the one-time secret in memory only. Do not write it to web storage.
const secret = data.value || data.api_key || data.key;`,
  },
  {
    id: "provider",
    label: "Register a workspace provider",
    language: "js",
    code: `const workspaceId = "ws_…";
const res = await fetch(
  \`/api/umba/workspaces/\${encodeURIComponent(workspaceId)}/providers\`,
  {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      provider_id: "my-provider",
      name: "My Provider",
      package: "@opencode/ai/providers/openai-compatible",
      settings: { baseURL: "https://provider.example/v1", apiKey: "…" },
      models: { "model-id": { name: "Model label" } },
    }),
  },
);

const { provider } = await res.json();
// provider.settings.apiKey is masked as "***last4" in the response.`,
  },
]
