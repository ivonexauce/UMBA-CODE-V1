import { randomBytes } from "node:crypto"
import { rmSync } from "node:fs"
import { billingMeters, entitlements, meKeys, type Identity } from "./backai"
import { config, logError, logInfo } from "./config"
import {
  deleteProject,
  deleteWorkspaceProvider,
  deleteWorkspaceRow,
  getProject,
  getWorkspace,
  getWorkspaceProvider,
  insertProject,
  insertWorkspace,
  insertWorkspaceProvider,
  listProjects,
  listWorkspaces,
  listWorkspaceProviders,
  nextWorkspaceSlot,
  projectSlugExists,
  recordUsageEvent,
  type ProjectRow,
  type ProviderModel,
  type WorkspaceProviderRow,
  type WorkspaceRow,
  updateWorkspaceProvider,
  usageSummary,
  validateProviderId,
  validateProviderModels,
  validateProviderPackage,
  validateProviderSettings,
} from "./db"
import {
  createProjectDir,
  createWorkspaceDirs,
  engineFetch,
  ensureEngine,
  modelAllowed,
  pickDefaultModel,
  projectDir,
  resolveModelRef,
  resolveModels,
  stopEngine,
  workspaceDir,
  type Engine,
  type NormalizedModel,
} from "./engine"
import {
  encodePathSegments,
  errorResponse,
  HttpError,
  isSessionId,
  isUuid,
  jsonResponse,
  locationQuery,
  newId,
  optionalString,
  readJson,
  relayJson,
  requireString,
  safeRelativePath,
  slugify,
} from "./http"

interface RouteContext {
  req: Request
  url: URL
  identity: Identity
  cookie: string
  params: Record<string, string>
}

type RouteHandler = (ctx: RouteContext) => Promise<Response>

interface Route {
  method: string
  segments: string[]
  handler: RouteHandler
}

const routes: Route[] = []

function route(method: string, pattern: string, handler: RouteHandler) {
  routes.push({ method, segments: pattern.split("/").filter(Boolean), handler })
}

function matchRoute(method: string, rest: string[]): { handler: RouteHandler; params: Record<string, string> } | null {
  for (const candidate of routes) {
    if (candidate.method !== method || candidate.segments.length !== rest.length) continue
    const params: Record<string, string> = {}
    let matched = true
    for (let i = 0; i < rest.length; i++) {
      const segment = candidate.segments[i]!
      if (segment.startsWith(":")) {
        try {
          params[segment.slice(1)] = decodeURIComponent(rest[i]!)
        } catch {
          throw new HttpError(400, "VALIDATION_FAILED", "Invalid URL encoding")
        }
      } else if (segment !== rest[i]) {
        matched = false
        break
      }
    }
    if (matched) return { handler: candidate.handler, params }
  }
  return null
}

function publicWorkspace(ws: WorkspaceRow) {
  return {
    id: ws.id,
    name: ws.name,
    createdAt: ws.created_at,
    projectCount: listProjects(ws.id).length,
  }
}

function publicProject(project: ProjectRow) {
  return {
    id: project.id,
    workspaceId: project.workspace_id,
    name: project.name,
    slug: project.slug,
    createdAt: project.created_at,
  }
}

function loadWorkspace(identity: Identity, workspaceId: string): WorkspaceRow {
  const workspace = getWorkspace(identity.tenantId, workspaceId)
  if (!workspace) throw new HttpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found")
  return workspace
}

function loadProject(identity: Identity, workspaceId: string, projectId: string) {
  const workspace = loadWorkspace(identity, workspaceId)
  const project = getProject(workspace.id, projectId)
  if (!project || project.tenant_id !== identity.tenantId) {
    throw new HttpError(404, "PROJECT_NOT_FOUND", "Project not found")
  }
  return { workspace, project }
}

async function createWorkspace(identity: Identity, cookie: string, name: string): Promise<WorkspaceRow> {
  const id = newId("ws")
  const slot = nextWorkspaceSlot()
  const keyResult = await meKeys(cookie, "POST", "/api/v1/me/keys", {
    name: `umba-engine-${id}`,
    scopes: ["llm:read", "llm:write"],
  })
  const keyBody = keyResult.body as { value?: string } | undefined
  if (keyResult.status !== 201 && keyResult.status !== 200) {
    const message =
      (keyResult.body as { error?: { message?: string } } | undefined)?.error?.message ??
      "Could not mint a workspace model key"
    throw new HttpError(keyResult.status === 403 ? 403 : 502, "ENGINE_KEY_FAILED", message)
  }
  if (!keyBody || typeof keyBody.value !== "string") {
    throw new HttpError(502, "ENGINE_KEY_FAILED", "BackAI did not return an API key value")
  }
  const row: WorkspaceRow = {
    id,
    tenant_id: identity.tenantId,
    name,
    created_at: Date.now(),
    slot,
    engine_key: keyBody.value,
    engine_password: randomBytes(24).toString("hex"),
  }
  insertWorkspace(row)
  try {
    createWorkspaceDirs(row)
  } catch (error) {
    deleteWorkspaceRow(identity.tenantId, id)
    throw error
  }
  logInfo("workspace created", { workspaceId: id, tenantId: identity.tenantId })
  return row
}

function uniqueSlug(workspaceId: string, name: string): string {
  const base = slugify(name)
  let candidate = base
  let suffix = 2
  while (projectSlugExists(workspaceId, candidate)) {
    candidate = `${base.slice(0, 36)}-${suffix}`
    suffix += 1
  }
  return candidate
}

async function verifySession(engine: Engine, projectDirectory: string, sessionId: string) {
  if (!isSessionId(sessionId)) throw new HttpError(400, "VALIDATION_FAILED", "Invalid session ID")
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(sessionId)}`)
  if (response.status === 404) throw new HttpError(404, "SESSION_NOT_FOUND", "Session not found")
  if (!response.ok) {
    throw new HttpError(502, "ENGINE_ERROR", `Engine returned ${response.status} while loading the session`)
  }
  const body = (await response.json()) as { data?: { location?: { directory?: string } } }
  const directory = body.data?.location?.directory
  if (
    typeof directory !== "string" ||
    (directory !== projectDirectory && !directory.startsWith(`${projectDirectory}/`))
  ) {
    throw new HttpError(404, "SESSION_NOT_FOUND", "Session not found")
  }
}

async function listModelsFor(
  cookie: string,
  apiKey: string,
  tenantId?: string,
  workspaceId?: string,
): Promise<NormalizedModel[]> {
  try {
    return await resolveModels({ cookie }, tenantId, workspaceId)
  } catch (error) {
    logError("model catalog lookup failed, trying workspace key", { error: String(error) })
    return resolveModels({ apiKey }, tenantId, workspaceId)
  }
}

// ─── profile & models ───────────────────────────────────────────────────────

route("GET", "me", async ({ identity, cookie }) => {
  let plan: unknown = null
  try {
    plan = await entitlements(cookie, identity.tenantId)
  } catch (error) {
    logError("entitlements lookup failed", { error: String(error) })
  }
  return jsonResponse({
    identity: {
      tenantId: identity.tenantId,
      userId: identity.userId,
    },
    entitlements: plan,
  })
})

route("GET", "models", async ({ cookie }) => {
  const models = await resolveModels({ cookie }).catch(() => {
    throw new HttpError(502, "MODELS_UNAVAILABLE", "Could not load models from the SaaS backend")
  })
  return jsonResponse({ models, default: pickDefaultModel(models) })
})

// ─── usage accounting ────────────────────────────────────────────────────────

route("GET", "usage", async ({ identity, cookie, url }) => {
  const rawDays = Number(url.searchParams.get("days") ?? "30")
  const days = Number.isFinite(rawDays) ? Math.min(Math.max(Math.trunc(rawDays), 1), 365) : 30
  const since = Date.now() - days * 86_400_000
  const gateway = usageSummary(identity.tenantId, since)
  let billing: Record<string, unknown>
  try {
    const result = await billingMeters(cookie, identity.tenantId)
    if (result.status === 200 && typeof result.body === "object" && result.body !== null) {
      const body = result.body as { meters?: unknown; total_cost_usd?: unknown }
      billing = {
        available: true,
        bucket: "month",
        meters: Array.isArray(body.meters) ? body.meters : [],
        totalCostUsd: typeof body.total_cost_usd === "number" ? body.total_cost_usd : 0,
      }
    } else if (result.status === 503 || result.status === 404 || result.status === 400) {
      billing = {
        available: false,
        reason: "Billing or usage meters are not configured on the BackAI runtime",
        upstreamStatus: result.status,
      }
    } else {
      billing = {
        available: false,
        reason: "BackAI rejected the usage meter lookup",
        upstreamStatus: result.status,
      }
    }
  } catch {
    billing = { available: false, reason: "The BackAI runtime is unavailable" }
  }
  return jsonResponse({
    tenantId: identity.tenantId,
    periodDays: days,
    from: new Date(since).toISOString(),
    // Gateway-observed request/prompt activity is separate from provider
    // token/cost meters owned by BackAI billing.
    gateway: { usage: gateway },
    billing,
  })
})

// ─── API keys (BackAI-owned) ─────────────────────────────────────────────────

route("GET", "keys", async ({ cookie }) => {
  const result = await meKeys(cookie, "GET")
  return jsonResponse(result.body ?? {}, result.status)
})

route("POST", "keys", async ({ req, cookie }) => {
  const body = await readJson(req)
  const name = requireString(body.name, "name", { min: 1, max: 80 })
  const result = await meKeys(cookie, "POST", "/api/v1/me/keys", { name, scopes: ["llm:read", "llm:write"] })
  return jsonResponse(result.body ?? {}, result.status)
})

route("DELETE", "keys/:keyId", async ({ cookie, params }) => {
  const keyId = params.keyId!
  if (!isUuid(keyId)) throw new HttpError(400, "VALIDATION_FAILED", "Invalid key ID")
  const result = await meKeys(cookie, "DELETE", `/api/v1/me/keys/${keyId}`)
  return jsonResponse(result.body ?? {}, result.status)
})

// ─── workspaces & projects ───────────────────────────────────────────────────

route("GET", "workspaces", async ({ identity, cookie }) => {
  let workspaces = listWorkspaces(identity.tenantId)
  if (workspaces.length === 0) {
    workspaces = [await createWorkspace(identity, cookie, "Default workspace")]
  }
  return jsonResponse({ workspaces: workspaces.map(publicWorkspace) })
})

route("POST", "workspaces", async ({ req, identity, cookie }) => {
  const body = await readJson(req)
  const name = requireString(body.name, "name", { min: 2, max: 60 })
  const workspace = await createWorkspace(identity, cookie, name)
  return jsonResponse({ workspace: publicWorkspace(workspace) }, 201)
})

route("GET", "workspaces/:ws/projects", async ({ identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  return jsonResponse({ projects: listProjects(workspace.id).map(publicProject) })
})

route("POST", "workspaces/:ws/projects", async ({ req, identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  const body = await readJson(req)
  const name = requireString(body.name, "name", { min: 1, max: 60 })
  const slug = uniqueSlug(workspace.id, name)
  const project: ProjectRow = {
    id: newId("prj"),
    workspace_id: workspace.id,
    tenant_id: identity.tenantId,
    name,
    slug,
    created_at: Date.now(),
  }
  insertProject(project)
  try {
    await createProjectDir(workspace, project)
  } catch (error) {
    deleteProject(workspace.id, project.id)
    try {
      rmSync(projectDir(workspace.id, project), { recursive: true, force: true })
    } catch {
      // Preserve the original directory-creation failure after removing the database row.
    }
    throw error
  }
  logInfo("project created", { workspaceId: workspace.id, projectId: project.id, tenantId: identity.tenantId })
  return jsonResponse({ project: publicProject(project) }, 201)
})

route("GET", "workspaces/:ws/projects/:projectId", async ({ identity, params }) => {
  const { project } = loadProject(identity, params.ws!, params.projectId!)
  return jsonResponse({ project: publicProject(project) })
})

route("GET", "workspaces/:ws/projects/:projectId/files", async ({ identity, params, url }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const rawPath = url.searchParams.get("path") ?? ""
  const relative = safeRelativePath(rawPath)
  if (relative === null) throw new HttpError(400, "VALIDATION_FAILED", "Invalid file path")
  const engine = await ensureEngine(workspace, identity.tenantId)
  const response = await engineFetch(
    engine,
    `/api/fs/list?${locationQuery(dir, { path: relative })}`,
  )
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/files/content", async ({ identity, params, url }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const rawPath = url.searchParams.get("path") ?? ""
  const relative = safeRelativePath(rawPath)
  if (!relative) throw new HttpError(400, "VALIDATION_FAILED", "path is required")
  const engine = await ensureEngine(workspace, identity.tenantId)
  const response = await engineFetch(
    engine,
    `/api/fs/read/${encodePathSegments(relative)}?${locationQuery(dir)}`,
  )
  if (!response.ok) return relayJson(response)
  const size = Number(response.headers.get("content-length") ?? "0")
  if (size > 2 << 20) throw new HttpError(413, "FILE_TOO_LARGE", "File is too large to preview")
  const text = await response.text()
  if (text.length > 2 << 20) throw new HttpError(413, "FILE_TOO_LARGE", "File is too large to preview")
  return new Response(text, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  })
})

route("GET", "workspaces/:ws/projects/:projectId/git/status", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/vcs/status?${locationQuery(dir)}`))
})

route("GET", "workspaces/:ws/projects/:projectId/git/diff", async ({ identity, params, url }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const mode = url.searchParams.get("mode") ?? "working"
  if (!["working", "branch", "committed"].includes(mode)) {
    throw new HttpError(400, "VALIDATION_FAILED", "Invalid git diff mode")
  }
  const extra: Record<string, string> = { mode }
  for (const key of ["base", "context", "untracked"]) {
    const value = url.searchParams.get(key)
    if (value) extra[key] = value.slice(0, 200)
  }
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/vcs/diff?${locationQuery(dir, extra)}`))
})

// ─── sessions (OpenCode engine proxy) ───────────────────────────────────────

route("GET", "workspaces/:ws/projects/:projectId/sessions", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  const query = new URLSearchParams({ directory: dir, order: "desc", limit: "100" })
  const response = await engineFetch(engine, `/api/session?${query.toString()}`)
  if (!response.ok) return relayJson(response)
  const body = (await response.json()) as { data?: Array<{ location?: { directory?: string } }>; cursor?: unknown }
  const data = Array.isArray(body.data)
    ? body.data.filter(
        (session) =>
          session.location?.directory === dir || session.location?.directory?.startsWith(`${dir}/`) === true,
      )
    : []
  return jsonResponse({ data, cursor: body.cursor ?? null })
})

route("POST", "workspaces/:ws/projects/:projectId/sessions", async ({ req, identity, cookie, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const body = await readJson(req)
  const title = body.title === undefined || body.title === null ? undefined : requireString(body.title, "title", { max: 200 })
  const payload: Record<string, unknown> = { location: { directory: dir } }
  if (title) payload.title = title
  if (body.agent !== undefined && body.agent !== null) {
    const agent = requireString(body.agent, "agent", { max: 64 })
    if (!/^[A-Za-z0-9_-]+$/.test(agent)) throw new HttpError(400, "VALIDATION_FAILED", "Invalid agent")
    payload.agent = agent
  }
  if (body.model !== undefined && body.model !== null) {
    const modelId =
      typeof body.model === "string"
        ? body.model
        : typeof body.model === "object" && body.model !== null && typeof (body.model as { id?: unknown }).id === "string"
          ? (body.model as { id: string }).id
          : null
    if (!modelId) throw new HttpError(400, "VALIDATION_FAILED", "model.id is required")
    const workspaceProviders = await listWorkspaceProviders(identity.tenantId, workspace.id)
    const allowed = await listModelsFor(cookie, workspace.engine_key, identity.tenantId, workspace.id).catch(() => [])
    if (allowed.length > 0 && !modelAllowed(allowed, modelId)) {
      throw new HttpError(400, "MODEL_NOT_ALLOWED", "That model is not available on your plan")
    }
    const ref = resolveModelRef(allowed, workspaceProviders, modelId)
    if (!ref) throw new HttpError(400, "MODEL_NOT_ALLOWED", "That model is not available on your plan")
    payload.model = { providerID: ref.providerID, id: ref.id }
  }
  const engine = await ensureEngine(workspace, identity.tenantId)
  const response = await engineFetch(engine, "/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  if (response.ok) {
    recordUsageEvent({ tenantId: identity.tenantId, workspaceId: workspace.id, kind: "sessions_created", quantity: 1 })
  }
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  return relayJson(await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}`))
})

route("PATCH", "workspaces/:ws/projects/:projectId/sessions/:sid", async ({ req, identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const body = await readJson(req)
  const payload: Record<string, unknown> = {}
  if (body.title !== undefined) {
    if (body.title !== null) payload.title = requireString(body.title, "title", { max: 200 })
    else payload.title = null
  }
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  return relayJson(response)
})

route("DELETE", "workspaces/:ws/projects/:projectId/sessions/:sid", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}`, {
    method: "DELETE",
  })
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid/messages", async ({ identity, params, url }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const order = url.searchParams.get("order") === "desc" ? "desc" : "asc"
  const rawLimit = Number(url.searchParams.get("limit") ?? "200")
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 200
  return relayJson(
    await engineFetch(
      engine,
      `/api/session/${encodeURIComponent(params.sid!)}/message?order=${order}&limit=${limit}`,
    ),
  )
})

route("POST", "workspaces/:ws/projects/:projectId/sessions/:sid/prompt", async ({ req, identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const body = await readJson(req, 4 << 20)
  const text = typeof body.text === "string" ? body.text : ""
  if (!text.trim()) throw new HttpError(400, "VALIDATION_FAILED", "Prompt text is required")
  if (text.length > config.maxPromptChars) throw new HttpError(400, "VALIDATION_FAILED", "Prompt is too long")
  const payload: Record<string, unknown> = { text }
  if (typeof body.delivery === "string" && body.delivery.length <= 32) payload.delivery = body.delivery
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/prompt`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  if (response.ok) {
    recordUsageEvent({ tenantId: identity.tenantId, workspaceId: workspace.id, kind: "prompts", quantity: 1 })
    recordUsageEvent({
      tenantId: identity.tenantId,
      workspaceId: workspace.id,
      kind: "prompt_chars",
      quantity: text.length,
    })
  }
  return relayJson(response)
})

route("POST", "workspaces/:ws/projects/:projectId/sessions/:sid/model", async ({ req, identity, cookie, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const body = await readJson(req)
  const modelId =
    typeof body.model === "string"
      ? body.model
      : typeof body.model === "object" && body.model !== null && typeof (body.model as { id?: unknown }).id === "string"
        ? (body.model as { id: string }).id
        : null
  if (!modelId) throw new HttpError(400, "VALIDATION_FAILED", "model.id is required")
  const workspaceProviders = await listWorkspaceProviders(identity.tenantId, workspace.id)
  const allowed = await listModelsFor(cookie, workspace.engine_key, identity.tenantId, workspace.id).catch(() => [])
  if (allowed.length > 0 && !modelAllowed(allowed, modelId)) {
    throw new HttpError(400, "MODEL_NOT_ALLOWED", "That model is not available on your plan")
  }
  const ref = resolveModelRef(allowed, workspaceProviders, modelId)
  if (!ref) throw new HttpError(400, "MODEL_NOT_ALLOWED", "That model is not available on your plan")
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/model`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: { providerID: ref.providerID, id: ref.id } }),
  })
  return relayJson(response)
})

route("POST", "workspaces/:ws/projects/:projectId/sessions/:sid/interrupt", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/interrupt`, {
    method: "POST",
  })
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid/permission", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  return relayJson(
    await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/permission`),
  )
})

route(
  "POST",
  "workspaces/:ws/projects/:projectId/sessions/:sid/permission/:requestId/reply",
  async ({ req, identity, params }) => {
    const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
    const dir = projectDir(workspace.id, project)
    const engine = await ensureEngine(workspace, identity.tenantId)
    await verifySession(engine, dir, params.sid!)
    const body = await readJson(req)
    const decision = body.decision
    if (decision !== "once" && decision !== "always" && decision !== "reject") {
      throw new HttpError(400, "VALIDATION_FAILED", "decision must be once, always, or reject")
    }
    const message = optionalString(body.message, "message", 500) ?? null
    const response = await engineFetch(
      engine,
      `/api/session/${encodeURIComponent(params.sid!)}/permission/${encodeURIComponent(params.requestId!)}/reply`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, message }),
      },
    )
    return relayJson(response)
  },
)

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid/diff", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  return relayJson(await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/diff`))
})

// ─── provider management (workspace-scoped) ──────────────────────────────────

const secretSettingTokens = new Set([
  "key",
  "keys",
  "secret",
  "secrets",
  "token",
  "tokens",
  "password",
  "passwords",
  "passwd",
  "passphrase",
  "authorization",
  "credential",
  "credentials",
  "cookie",
  "cookies",
  "auth",
  "signature",
  "private",
  "cert",
  "certificate",
  "bearer",
])

export function isSecretSettingKey(key: string): boolean {
  const tokens = key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  if (tokens.some((token) => secretSettingTokens.has(token))) return true
  const compact = tokens.join("")
  return ["apikey", "secretkey", "accesstoken", "refreshtoken", "idtoken", "authtoken", "password", "passphrase", "authorization", "credential", "cookie"].some(
    (token) => compact.includes(token),
  )
}

export function maskSecretValue(value: string): string {
  if (value.length === 0) return ""
  if (value.length <= 8) return "***"
  return `***${value.slice(-4)}`
}

function maskSettingValue(value: unknown, secretContext = false): unknown {
  if (typeof value === "string") return secretContext ? maskSecretValue(value) : value
  if (Array.isArray(value)) return value.map((item) => maskSettingValue(item, secretContext))
  if (typeof value === "object" && value !== null) {
    const masked: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value)) {
      masked[key] = maskSettingValue(child, secretContext || isSecretSettingKey(key))
    }
    return masked
  }
  return secretContext ? "" : value
}

export function maskSettings(settings: Record<string, unknown>): Record<string, unknown> {
  return maskSettingValue(settings) as Record<string, unknown>
}

function preserveSettingValue(incoming: unknown, existing: unknown, secretContext = false): unknown {
  if (typeof incoming === "string") {
    if (
      secretContext &&
      typeof existing === "string" &&
      incoming.startsWith("***") &&
      maskSecretValue(existing) === incoming
    ) {
      return existing
    }
    return incoming
  }
  if (Array.isArray(incoming)) {
    const existingArray = Array.isArray(existing) ? existing : []
    return incoming.map((item, index) => preserveSettingValue(item, existingArray[index], secretContext))
  }
  if (typeof incoming === "object" && incoming !== null) {
    const existingObject =
      typeof existing === "object" && existing !== null && !Array.isArray(existing)
        ? (existing as Record<string, unknown>)
        : {}
    const merged: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(incoming)) {
      merged[key] = preserveSettingValue(value, existingObject[key], secretContext || isSecretSettingKey(key))
    }
    return merged
  }
  return incoming
}

/** Keep the stored secret when the client echoes back the masked placeholder. */
export function preserveMaskedSecrets(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  return preserveSettingValue(incoming, existing) as Record<string, unknown>
}

function publicProvider(provider: WorkspaceProviderRow) {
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

route("GET", "workspaces/:ws/providers", async ({ identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  const providers = await listWorkspaceProviders(identity.tenantId, workspace.id)
  return jsonResponse({ providers: providers.map(publicProvider) })
})

route("POST", "workspaces/:ws/providers", async ({ req, identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  const body = await readJson(req)
  const providerId = requireString(body.provider_id, "provider_id", { min: 1, max: 64 })
  validateProviderId(providerId)
  const name = optionalString(body.name, "name", 100) ?? providerId
  const pkg = requireString(body.package, "package")
  validateProviderPackage(pkg)
  const settings = validateProviderSettings(
    (typeof body.settings === "object" && body.settings !== null ? body.settings : {}) as Record<string, unknown>,
  )
  const models = validateProviderModels(body.models)
  const row: WorkspaceProviderRow = {
    id: newId("prv"),
    workspace_id: workspace.id,
    tenant_id: identity.tenantId,
    provider_id: providerId,
    package: pkg,
    name,
    settings,
    models,
    is_active: true,
    created_at: Date.now(),
    updated_at: Date.now(),
  }
  insertWorkspaceProvider(row)
  stopEngine(workspace.id)
  logInfo("workspace provider created", { workspaceId: workspace.id, providerId, tenantId: identity.tenantId })
  return jsonResponse({ provider: publicProvider(row) }, 201)
})

route("GET", "workspaces/:ws/providers/:providerId", async ({ identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  const provider = getWorkspaceProvider(identity.tenantId, workspace.id, params.providerId!)
  if (!provider) throw new HttpError(404, "PROVIDER_NOT_FOUND", "Provider not found")
  return jsonResponse({ provider: publicProvider(provider) })
})

route("PATCH", "workspaces/:ws/providers/:providerId", async ({ req, identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  const existing = getWorkspaceProvider(identity.tenantId, workspace.id, params.providerId!)
  if (!existing) throw new HttpError(404, "PROVIDER_NOT_FOUND", "Provider not found")
  const body = await readJson(req)
  const patch: {
    name?: string
    settings?: Record<string, unknown>
    models?: Record<string, ProviderModel>
    is_active?: boolean
  } = {}
  if (body.name !== undefined) patch.name = requireString(body.name, "name", { min: 1, max: 100 })
  if (body.settings !== undefined) {
    if (typeof body.settings !== "object" || body.settings === null || Array.isArray(body.settings)) {
      throw new HttpError(400, "VALIDATION_FAILED", "settings must be an object")
    }
    patch.settings = validateProviderSettings(
      preserveMaskedSecrets(body.settings as Record<string, unknown>, existing.settings),
    )
  }
  if (body.models !== undefined) patch.models = validateProviderModels(body.models)
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") throw new HttpError(400, "VALIDATION_FAILED", "is_active must be a boolean")
    patch.is_active = body.is_active
  }
  const updated = updateWorkspaceProvider(identity.tenantId, workspace.id, params.providerId!, patch)
  if (!updated) throw new HttpError(404, "PROVIDER_NOT_FOUND", "Provider not found")
  stopEngine(workspace.id)
  logInfo("workspace provider updated", { workspaceId: workspace.id, providerId: params.providerId, tenantId: identity.tenantId })
  return jsonResponse({ provider: publicProvider(updated) })
})

route("DELETE", "workspaces/:ws/providers/:providerId", async ({ identity, params }) => {
  const workspace = loadWorkspace(identity, params.ws!)
  const existing = getWorkspaceProvider(identity.tenantId, workspace.id, params.providerId!)
  if (!existing) throw new HttpError(404, "PROVIDER_NOT_FOUND", "Provider not found")
  const deleted = deleteWorkspaceProvider(identity.tenantId, workspace.id, params.providerId!)
  if (!deleted) throw new HttpError(404, "PROVIDER_NOT_FOUND", "Provider not found")
  stopEngine(workspace.id)
  logInfo("workspace provider deleted", { workspaceId: workspace.id, providerId: params.providerId, tenantId: identity.tenantId })
  return jsonResponse({ ok: true })
})

// ─── OpenCode capability surfaces (proxy to engine) ──────────────────────────

route("GET", "workspaces/:ws/projects/:projectId/agents", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/agent?${locationQuery(dir)}`))
})

route("GET", "workspaces/:ws/projects/:projectId/commands", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/command?${locationQuery(dir)}`))
})

route("GET", "workspaces/:ws/projects/:projectId/skills", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/skill?${locationQuery(dir)}`))
})

route("GET", "workspaces/:ws/projects/:projectId/mcp", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/mcp?${locationQuery(dir)}`))
})

route("PUT", "workspaces/:ws/projects/:projectId/mcp/:server", async ({ req, identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  const body = await readJson(req)
  return relayJson(
    await engineFetch(engine, `/api/experimental/mcp/${encodeURIComponent(params.server!)}?${locationQuery(dir)}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
})

route("DELETE", "workspaces/:ws/projects/:projectId/mcp/:server", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(
    await engineFetch(engine, `/api/experimental/mcp/${encodeURIComponent(params.server!)}?${locationQuery(dir)}`, {
      method: "DELETE",
    }),
  )
})

route("GET", "workspaces/:ws/projects/:projectId/config", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  return relayJson(await engineFetch(engine, `/api/config?${locationQuery(dir)}`))
})

route("PATCH", "workspaces/:ws/projects/:projectId/config", async ({ req, identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  const body = await readJson(req)
  return relayJson(
    await engineFetch(engine, `/api/config?${locationQuery(dir)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
})

route("POST", "workspaces/:ws/projects/:projectId/files/write", async ({ req, identity, params, url }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const rawPath = url.searchParams.get("path") ?? ""
  const relative = safeRelativePath(rawPath)
  if (relative === null) throw new HttpError(400, "VALIDATION_FAILED", "Invalid file path")
  if (!relative) throw new HttpError(400, "VALIDATION_FAILED", "path is required")
  const engine = await ensureEngine(workspace, identity.tenantId)
  const body = await req.arrayBuffer()
  return relayJson(
    await engineFetch(
      engine,
      `/api/experimental/fs/write?${locationQuery(dir, { path: relative })}`,
      { method: "POST", headers: { "content-type": "application/octet-stream" }, body },
    ),
  )
})

route("POST", "workspaces/:ws/projects/:projectId/sessions/:sid/agent", async ({ req, identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace, identity.tenantId)
  await verifySession(engine, dir, params.sid!)
  const body = await readJson(req)
  const agent = requireString(body.agent, "agent", { max: 64 })
  if (!/^[A-Za-z0-9_-]+$/.test(agent)) throw new HttpError(400, "VALIDATION_FAILED", "Invalid agent")
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/agent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ agent }),
  })
  return relayJson(response)
})

export async function handleUmbaApi(
  req: Request,
  url: URL,
  identity: Identity,
  cookie: string,
  auth: "bearer" | "cookie",
): Promise<Response> {
  // Cookie-authenticated mutations need an explicit same-origin header; bearer clients are not
  // ambient browser credentials and are not subject to CSRF.
  if (auth === "cookie" && req.method !== "GET" && req.method !== "HEAD") {
    const origin = req.headers.get("origin")
    if (origin !== config.publicUrl) {
      return errorResponse(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed")
    }
  }
  const rest = url.pathname.split("/").filter(Boolean).slice(2)
  try {
    const match = matchRoute(req.method, rest)
    if (!match) {
      return errorResponse(404, "NOT_FOUND", "Unknown UMBA API endpoint")
    }
    return await match.handler({ req, url, identity, cookie, params: match.params })
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message)
    logError("api handler failed", {
      path: url.pathname,
      method: req.method,
      error: error instanceof Error ? error.message : String(error),
    })
    return errorResponse(500, "INTERNAL_ERROR", "Internal gateway error")
  }
}
