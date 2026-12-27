// Local contract fixture for the UMBA Gateway HTTP API.
//
// This is NOT the production gateway. It mirrors the documented request and
// response shapes of umba/gateway/src/{api,server}.ts so the website's real
// fetch client, proxy and UI can be exercised without BackAI credentials.
// Fictional model IDs, tenant IDs and keys below are test data only.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http"

export interface FixtureOptions {
  modelsUnavailable?: boolean
  omitKeySecret?: boolean
  meUnauthorized?: boolean
}

export interface FixtureRequest {
  method: string
  path: string
  body: unknown
}

export interface FixtureApiKey {
  id: string
  tenant_id: string
  name: string
  prefix: string
  scopes: string[]
  created_by: string
  created_at: number
  last_used_at: number | null
  expires_at: number | null
  revoked_at: number | null
  budget_max_usd: number | null
  rate_limit_rpm: number | null
  rate_limit_tpm: number | null
}

export interface FixtureWorkspace {
  id: string
  tenant_id: string
  name: string
  created_at: number
}

export interface FixtureProject {
  id: string
  workspace_id: string
  tenant_id: string
  name: string
  slug: string
  created_at: number
}

export interface FixtureProvider {
  id: string
  workspace_id: string
  tenant_id: string
  provider_id: string
  package: string
  name: string
  settings: Record<string, unknown>
  models: Record<string, unknown>
  is_active: boolean
  created_at: number
  updated_at: number
}

export interface FixtureState {
  currentUser: {
    id: string
    name: string
    email: string
    emailVerified: boolean
    createdAt: string
    updatedAt: string
  }
  validTokens: Set<string>
  keys: FixtureApiKey[]
  workspaces: FixtureWorkspace[]
  projects: FixtureProject[]
  providers: FixtureProvider[]
  models: Record<string, unknown>[]
  defaultModel: string
}

export interface FixtureGateway {
  url: string
  port: number
  state: FixtureState
  requests: FixtureRequest[]
  close: () => Promise<void>
}

export const FIXTURE_USER = {
  id: "user_fixture_local",
  name: "Fixture Tester",
  email: "tester@example.test",
  emailVerified: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
}

export const FIXTURE_PASSWORD = "correct-horse-battery"
export const FIXTURE_TENANT = "tenant_fixture_local"
const SESSION_TOKEN = "fixture-session-token"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const PROVIDER_PACKAGE_PATTERN = /^@opencode\/ai\/providers\/[a-z0-9-]+$/
const MODEL_ID_PATTERN = /^[a-zA-Z0-9/._:-]+$/
const RESERVED_PROVIDER_IDS = new Set(["backai", "ollama", "opencode"])

class FixtureHttpError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

function json(res: ServerResponse, status: number, payload: unknown, extraHeaders: Record<string, string | string[]> = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": String(Buffer.byteLength(body)),
    ...extraHeaders,
  })
  res.end(body)
}

function errorJson(res: ServerResponse, status: number, code: string, message: string) {
  json(res, status, { error: { code, message } })
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
    total += buffer.byteLength
    if (total > 1_000_000) throw new FixtureHttpError(413, "PAYLOAD_TOO_LARGE", "Body too large")
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString("utf8")
  if (!text) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new FixtureHttpError(400, "VALIDATION_FAILED", "Request body must be a JSON object")
    }
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof FixtureHttpError) throw error
    throw new FixtureHttpError(400, "VALIDATION_FAILED", "Request body is not valid JSON")
  }
}

function parseCookies(header: string | undefined): Map<string, string> {
  const map = new Map<string, string>()
  if (!header) return map
  for (const part of header.split(";")) {
    const index = part.indexOf("=")
    if (index === -1) continue
    map.set(part.slice(0, index).trim(), part.slice(index + 1).trim())
  }
  return map
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug || "project"
}

function isSecretSettingKey(key: string): boolean {
  const lower = key.toLowerCase()
  return lower.includes("key") || lower.includes("secret") || lower.includes("token") || lower.includes("password")
}

function maskSecretValue(value: string): string {
  return value.length > 0 ? `***${value.slice(-4)}` : ""
}

function validateSettings(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new FixtureHttpError(400, "VALIDATION_FAILED", "settings must be an object")
  }
  const cleaned: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === null || value === undefined) continue
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") cleaned[key] = value
    else if (Array.isArray(value) && value.every((item) => typeof item === "string")) cleaned[key] = value
    else if (typeof value === "object") cleaned[key] = value
  }
  return cleaned
}

function maskSettings(settings: Record<string, unknown>): Record<string, unknown> {
  const masked: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(settings)) {
    if (isSecretSettingKey(key)) masked[key] = typeof value === "string" ? maskSecretValue(value) : ""
    else masked[key] = value
  }
  return masked
}

function preserveMaskedSecrets(incoming: Record<string, unknown>, existing: Record<string, unknown>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...incoming }
  for (const [key, value] of Object.entries(incoming)) {
    if (!isSecretSettingKey(key) || typeof value !== "string") continue
    const previous = existing[key]
    if (typeof previous === "string" && value.startsWith("***") && maskSecretValue(previous) === value) merged[key] = previous
  }
  return merged
}

function validateModels(raw: unknown): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result
  let count = 0
  for (const [modelId, model] of Object.entries(raw as Record<string, unknown>)) {
    if (!MODEL_ID_PATTERN.test(modelId)) continue
    if (typeof model !== "object" || model === null || Array.isArray(model)) continue
    count += 1
    if (count > 500) break
    const record = model as Record<string, unknown>
    result[modelId] = {
      name: typeof record.name === "string" ? record.name : modelId,
      capabilities: record.capabilities,
      limit: record.limit,
      cost: record.cost,
    }
  }
  return result
}

function publicProvider(provider: FixtureProvider) {
  return {
    id: provider.id,
    provider_id: provider.provider_id,
    package: provider.package,
    name: provider.name,
    settings: maskSettings(provider.settings),
    models: provider.models,
    is_active: provider.is_active,
    created_at: provider.created_at,
    updated_at: provider.updated_at,
  }
}

function requireString(value: unknown, name: string, min: number, max: number): string {
  if (typeof value !== "string") throw new FixtureHttpError(400, "VALIDATION_FAILED", `${name} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new FixtureHttpError(400, "VALIDATION_FAILED", `${name} must be between ${min} and ${max} characters`)
  }
  return trimmed
}

export async function startFixtureGateway(options: FixtureOptions = {}): Promise<FixtureGateway> {
  const state: FixtureState = {
    currentUser: { ...FIXTURE_USER },
    validTokens: new Set<string>(),
    keys: [],
    workspaces: [],
    projects: [],
    providers: [],
    models: [
      {
        id: "fixture/chat-pro",
        display_name: "Fixture Chat Pro",
        provider: "FixtureAI",
        providerID: "fixtureai",
        supports_tools: true,
        supports_streaming: true,
        prompt_usd_per_1m: 0.5,
        completion_usd_per_1m: 1.5,
      },
      {
        id: "fixture/chat-lite",
        display_name: "Fixture Chat Lite",
        provider: "FixtureAI",
        providerID: "fixtureai",
        supports_tools: false,
        supports_streaming: true,
        prompt_usd_per_1m: 0,
        completion_usd_per_1m: 0,
      },
    ],
    defaultModel: "fixture/chat-pro",
  }
  const requests: FixtureRequest[] = []
  let keyCounter = 0
  let workspaceCounter = 0
  let projectCounter = 0
  let providerCounter = 0

  function sessionTokenFrom(req: IncomingMessage): string | null {
    const cookies = parseCookies(req.headers.cookie)
    const token = cookies.get("umba_session")
    if (token && state.validTokens.has(token)) return token
    return null
  }

  function requireSession(req: IncomingMessage): string {
    const token = sessionTokenFrom(req)
    if (!token) throw new FixtureHttpError(401, "UNAUTHENTICATED", "Sign in to UMBA CODE")
    return token
  }

  function nextUuid(prefix: string): string {
    const n = String(keyCounter).padStart(12, "0")
    return `${prefix}${n}`
  }

  function ensureDefaultWorkspace(): FixtureWorkspace {
    let existing = state.workspaces[0]
    if (existing) return existing
    workspaceCounter += 1
    existing = {
      id: `ws_fixture_${workspaceCounter}`,
      tenant_id: FIXTURE_TENANT,
      name: "Default workspace",
      created_at: Date.now(),
    }
    state.workspaces.push(existing)
    return existing
  }

  function findWorkspace(id: string): FixtureWorkspace {
    const workspace = state.workspaces.find((item) => item.id === id)
    if (!workspace) throw new FixtureHttpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found")
    return workspace
  }

  function publicWorkspace(workspace: FixtureWorkspace) {
    return {
      id: workspace.id,
      name: workspace.name,
      createdAt: workspace.created_at,
      projectCount: state.projects.filter((project) => project.workspace_id === workspace.id).length,
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const method = req.method ?? "GET"
    const url = new URL(req.url ?? "/", "http://fixture.local")
    const path = url.pathname
    const body = method === "GET" || method === "HEAD" ? {} : await readJsonBody(req)
    if (!path.startsWith("/api/auth/get-session")) {
      requests.push({ method, path, body: method === "GET" || method === "HEAD" ? undefined : body })
    }

    // ── /api/auth/* (Better Auth proxy surface) ─────────────────────────────
    if (path === "/api/auth/get-session" && method === "GET") {
      if (!sessionTokenFrom(req)) {
        json(res, 200, null)
        return
      }
      json(res, 200, {
        user: state.currentUser,
        session: {
          id: "sess_fixture_local",
          expiresAt: "2027-02-01T10:00:00.000Z",
          createdAt: "2026-12-20T10:00:00.000Z",
          updatedAt: "2026-12-20T10:00:00.000Z",
        },
      })
      return
    }

    if (path === "/api/auth/sign-in/email" && method === "POST") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
      const password = typeof body.password === "string" ? body.password : ""
      if (email !== FIXTURE_USER.email || password !== FIXTURE_PASSWORD) {
        json(res, 401, { code: "INVALID_CREDENTIALS", message: "Invalid email or password." })
        return
      }
      state.validTokens.add(SESSION_TOKEN)
      state.currentUser = { ...FIXTURE_USER }
      // Deliberately includes a Domain attribute so tests can verify that the
      // website proxy strips it before the browser stores the cookie.
      json(
        res,
        200,
        { user: state.currentUser, session: { id: "sess_fixture_local" } },
        { "set-cookie": `umba_session=${SESSION_TOKEN}; Domain=fixture.invalid; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600` },
      )
      return
    }

    if (path === "/api/auth/sign-up/email" && method === "POST") {
      const name = requireString(body.name, "name", 1, 120)
      const email = requireString(body.email, "email", 3, 200).toLowerCase()
      const password = typeof body.password === "string" ? body.password : ""
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new FixtureHttpError(400, "VALIDATION_FAILED", "Email is not valid")
      }
      if (password.length < 8) throw new FixtureHttpError(400, "VALIDATION_FAILED", "Password must be at least 8 characters")
      if (email === FIXTURE_USER.email) {
        json(res, 422, { code: "USER_EXISTS", message: "A user with that email already exists." })
        return
      }
      state.validTokens.add(SESSION_TOKEN)
      state.currentUser = { ...state.currentUser, name, email }
      json(
        res,
        200,
        { user: state.currentUser, session: { id: "sess_fixture_local" } },
        { "set-cookie": `umba_session=${SESSION_TOKEN}; Domain=fixture.invalid; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600` },
      )
      return
    }

    if (path === "/api/auth/sign-out" && method === "POST") {
      const token = parseCookies(req.headers.cookie).get("umba_session")
      if (token) state.validTokens.delete(token)
      json(
        res,
        200,
        { success: true },
        { "set-cookie": "umba_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" },
      )
      return
    }

    if (!path.startsWith("/api/umba/")) {
      throw new FixtureHttpError(404, "NOT_FOUND", "Not found")
    }

    const token = requireSession(req)
    void token
    const rest = path.split("/").filter(Boolean).slice(2)
    const [first, second, third, fourth, fifth] = rest

    if (first === "health" && method === "GET" && rest.length === 1) {
      json(res, 200, { status: "ok", backai: true })
      return
    }

    if (first === "me" && method === "GET" && rest.length === 1) {
      if (options.meUnauthorized) {
        throw new FixtureHttpError(401, "UNAUTHENTICATED", "The gateway rejected the session for this profile request")
      }
      json(res, 200, {
        identity: { tenantId: FIXTURE_TENANT, userId: state.currentUser.id },
        entitlements: { plan: "fixture-free", features: ["workspace"], note: "Local contract fixture — not production data" },
      })
      return
    }

    if (first === "models" && method === "GET" && rest.length === 1) {
      if (options.modelsUnavailable) {
        throw new FixtureHttpError(502, "MODELS_UNAVAILABLE", "Could not load models from the SaaS backend")
      }
      json(res, 200, { models: state.models, default: state.defaultModel })
      return
    }

    // ── /api/umba/keys ──────────────────────────────────────────────────────
    if (first === "keys" && rest.length === 1) {
      if (method === "GET") {
        json(res, 200, { keys: state.keys })
        return
      }
      if (method === "POST") {
        const name = requireString(body.name, "name", 1, 80)
        keyCounter += 1
        const id = nextUuid("11111111-1111-4111-8111-")
        const record: FixtureApiKey = {
          id,
          tenant_id: FIXTURE_TENANT,
          name,
          prefix: `umba_sk_fixture_${keyCounter}`,
          scopes: ["llm:read", "llm:write"],
          created_by: state.currentUser.id,
          created_at: Date.now(),
          last_used_at: null,
          expires_at: null,
          revoked_at: null,
          budget_max_usd: null,
          rate_limit_rpm: null,
          rate_limit_tpm: null,
        }
        state.keys.push(record)
        if (options.omitKeySecret) {
          json(res, 201, { key: record, warning: "fixture intentionally omits the one-time secret" })
          return
        }
        json(res, 201, { value: `umba_sk_fixture_${keyCounter}_full_secret_${keyCounter}`, key: record })
        return
      }
    }

    if (first === "keys" && second && method === "DELETE" && rest.length === 2) {
      if (!UUID_PATTERN.test(second)) throw new FixtureHttpError(400, "VALIDATION_FAILED", "Invalid key ID")
      const record = state.keys.find((item) => item.id === second)
      if (!record) throw new FixtureHttpError(404, "KEY_NOT_FOUND", "API key not found")
      record.revoked_at = Date.now()
      json(res, 200, { ok: true })
      return
    }

    // ── /api/umba/workspaces ────────────────────────────────────────────────
    if (first === "workspaces" && rest.length === 1) {
      if (method === "GET") {
        ensureDefaultWorkspace()
        json(res, 200, { workspaces: state.workspaces.map(publicWorkspace) })
        return
      }
      if (method === "POST") {
        const name = requireString(body.name, "name", 2, 60)
        workspaceCounter += 1
        const workspace: FixtureWorkspace = {
          id: `ws_fixture_${workspaceCounter}`,
          tenant_id: FIXTURE_TENANT,
          name,
          created_at: Date.now(),
        }
        state.workspaces.push(workspace)
        json(res, 201, { workspace: publicWorkspace(workspace) })
        return
      }
    }

    if (first === "workspaces" && second) {
      const workspace = findWorkspace(second)

      if (third === "projects" && rest.length === 3) {
        if (method === "GET") {
          const projects = state.projects
            .filter((project) => project.workspace_id === workspace.id)
            .map((project) => ({
              id: project.id,
              workspaceId: project.workspace_id,
              name: project.name,
              slug: project.slug,
              createdAt: project.created_at,
            }))
          json(res, 200, { projects })
          return
        }
        if (method === "POST") {
          const name = requireString(body.name, "name", 1, 60)
          const base = slugify(name)
          let slug = base
          let suffix = 2
          while (state.projects.some((item) => item.workspace_id === workspace.id && item.slug === slug)) {
            slug = `${base.slice(0, 36)}-${suffix}`
            suffix += 1
          }
          projectCounter += 1
          const project: FixtureProject = {
            id: `prj_fixture_${projectCounter}`,
            workspace_id: workspace.id,
            tenant_id: FIXTURE_TENANT,
            name,
            slug,
            created_at: Date.now(),
          }
          state.projects.push(project)
          json(res, 201, {
            project: {
              id: project.id,
              workspaceId: project.workspace_id,
              name: project.name,
              slug: project.slug,
              createdAt: project.created_at,
            },
          })
          return
        }
      }

      if (third === "providers" && rest.length === 3) {
        if (method === "GET") {
          json(res, 200, {
            providers: state.providers.filter((provider) => provider.workspace_id === workspace.id).map(publicProvider),
          })
          return
        }
        if (method === "POST") {
          const providerId = requireString(body.provider_id, "provider_id", 1, 64)
          if (!PROVIDER_ID_PATTERN.test(providerId) || RESERVED_PROVIDER_IDS.has(providerId)) {
            throw new FixtureHttpError(400, "VALIDATION_FAILED", "Provider ID is invalid or reserved")
          }
          const pkg = requireString(body.package, "package", 1, 200)
          if (!PROVIDER_PACKAGE_PATTERN.test(pkg)) {
            throw new FixtureHttpError(400, "VALIDATION_FAILED", 'Provider package must be "@opencode/ai/providers/<name>"')
          }
          const rawName = body.name === undefined ? undefined : requireString(body.name, "name", 1, 100)
          if (body.settings !== undefined && (typeof body.settings !== "object" || body.settings === null || Array.isArray(body.settings))) {
            throw new FixtureHttpError(400, "VALIDATION_FAILED", "settings must be an object")
          }
          const settings = validateSettings(body.settings ?? {})
          const models = validateModels(body.models)
          if (state.providers.some((provider) => provider.workspace_id === workspace.id && provider.provider_id === providerId)) {
            throw new FixtureHttpError(409, "PROVIDER_EXISTS", "A provider with that ID already exists in this workspace")
          }
          providerCounter += 1
          const now = Date.now()
          const provider: FixtureProvider = {
            id: `prv_fixture_${providerCounter}`,
            workspace_id: workspace.id,
            tenant_id: FIXTURE_TENANT,
            provider_id: providerId,
            package: pkg,
            name: rawName ?? providerId,
            settings,
            models,
            is_active: true,
            created_at: now,
            updated_at: now,
          }
          state.providers.push(provider)
          json(res, 201, { provider: publicProvider(provider) })
          return
        }
      }

      if (third === "providers" && fourth && rest.length === 4) {
        const index = state.providers.findIndex((provider) => provider.workspace_id === workspace.id && provider.provider_id === fourth)
        if (index === -1) throw new FixtureHttpError(404, "PROVIDER_NOT_FOUND", "Provider not found")
        const existing = state.providers[index]!
        if (method === "GET") {
          json(res, 200, { provider: publicProvider(existing) })
          return
        }
        if (method === "PATCH") {
          const patch: Partial<FixtureProvider> = {}
          if (body.name !== undefined) patch.name = requireString(body.name, "name", 1, 100)
          if (body.settings !== undefined) {
            if (typeof body.settings !== "object" || body.settings === null || Array.isArray(body.settings)) {
              throw new FixtureHttpError(400, "VALIDATION_FAILED", "settings must be an object")
            }
            const incoming = body.settings as Record<string, unknown>
            patch.settings = validateSettings(preserveMaskedSecrets(incoming, existing.settings))
          }
          if (body.models !== undefined) patch.models = validateModels(body.models)
          if (body.is_active !== undefined) {
            if (typeof body.is_active !== "boolean") throw new FixtureHttpError(400, "VALIDATION_FAILED", "is_active must be a boolean")
            patch.is_active = body.is_active
          }
          const updated: FixtureProvider = { ...existing, ...patch, updated_at: Date.now() }
          state.providers[index] = updated
          json(res, 200, { provider: publicProvider(updated) })
          return
        }
        if (method === "DELETE") {
          state.providers.splice(index, 1)
          json(res, 200, { ok: true })
          return
        }
      }
    }

    void third
    void fourth
    void fifth
    throw new FixtureHttpError(404, "NOT_FOUND", "Unknown UMBA API endpoint")
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end()
        return
      }
      if (error instanceof FixtureHttpError) {
        errorJson(res, error.status, error.code, error.message)
        return
      }
      errorJson(res, 500, "INTERNAL_ERROR", error instanceof Error ? error.message : "Fixture error")
    })
  })

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Fixture gateway failed to bind a TCP port")
  const port = address.port

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    state,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  }
}
