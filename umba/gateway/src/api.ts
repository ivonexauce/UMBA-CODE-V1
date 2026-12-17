import { randomBytes } from "node:crypto"
import { rmSync } from "node:fs"
import { entitlements, meKeys, type Identity } from "./backai"
import { config, logError, logInfo } from "./config"
import {
  deleteWorkspaceRow,
  getProject,
  getWorkspace,
  insertProject,
  insertWorkspace,
  listProjects,
  listWorkspaces,
  nextWorkspaceSlot,
  projectSlugExists,
  type ProjectRow,
  type WorkspaceRow,
} from "./db"
import {
  createProjectDir,
  createWorkspaceDirs,
  engineFetch,
  ensureEngine,
  modelAllowed,
  pickDefaultModel,
  projectDir,
  resolveModels,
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
      if (segment.startsWith(":")) params[segment.slice(1)] = decodeURIComponent(rest[i]!)
      else if (segment !== rest[i]) {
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

async function listModelsFor(cookie: string, apiKey: string): Promise<NormalizedModel[]> {
  try {
    return await resolveModels({ cookie })
  } catch (error) {
    logError("model catalog lookup failed, trying workspace key", { error: String(error) })
    return resolveModels({ apiKey })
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
    rmSync(projectDir(workspace.id, project), { recursive: true, force: true })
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
  const engine = await ensureEngine(workspace)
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
  const engine = await ensureEngine(workspace)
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
  const engine = await ensureEngine(workspace)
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
  const engine = await ensureEngine(workspace)
  return relayJson(await engineFetch(engine, `/api/vcs/diff?${locationQuery(dir, extra)}`))
})

// ─── sessions (OpenCode engine proxy) ───────────────────────────────────────

route("GET", "workspaces/:ws/projects/:projectId/sessions", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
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
    const allowed = await listModelsFor(cookie, workspace.engine_key).catch(() => [])
    if (allowed.length > 0 && !modelAllowed(allowed, modelId)) {
      throw new HttpError(400, "MODEL_NOT_ALLOWED", "That model is not available on your plan")
    }
    payload.model = { providerID: "backai", id: modelId }
  }
  const engine = await ensureEngine(workspace)
  const response = await engineFetch(engine, "/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
  await verifySession(engine, dir, params.sid!)
  return relayJson(await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}`))
})

route("PATCH", "workspaces/:ws/projects/:projectId/sessions/:sid", async ({ req, identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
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
  const engine = await ensureEngine(workspace)
  await verifySession(engine, dir, params.sid!)
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}`, {
    method: "DELETE",
  })
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid/messages", async ({ identity, params, url }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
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
  const engine = await ensureEngine(workspace)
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
  return relayJson(response)
})

route("POST", "workspaces/:ws/projects/:projectId/sessions/:sid/model", async ({ req, identity, cookie, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
  await verifySession(engine, dir, params.sid!)
  const body = await readJson(req)
  const modelId =
    typeof body.model === "string"
      ? body.model
      : typeof body.model === "object" && body.model !== null && typeof (body.model as { id?: unknown }).id === "string"
        ? (body.model as { id: string }).id
        : null
  if (!modelId) throw new HttpError(400, "VALIDATION_FAILED", "model.id is required")
  const allowed = await listModelsFor(cookie, workspace.engine_key).catch(() => [])
  if (allowed.length > 0 && !modelAllowed(allowed, modelId)) {
    throw new HttpError(400, "MODEL_NOT_ALLOWED", "That model is not available on your plan")
  }
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/model`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: { providerID: "backai", id: modelId } }),
  })
  return relayJson(response)
})

route("POST", "workspaces/:ws/projects/:projectId/sessions/:sid/interrupt", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
  await verifySession(engine, dir, params.sid!)
  const response = await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/interrupt`, {
    method: "POST",
  })
  return relayJson(response)
})

route("GET", "workspaces/:ws/projects/:projectId/sessions/:sid/permission", async ({ identity, params }) => {
  const { workspace, project } = loadProject(identity, params.ws!, params.projectId!)
  const dir = projectDir(workspace.id, project)
  const engine = await ensureEngine(workspace)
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
    const engine = await ensureEngine(workspace)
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
  const engine = await ensureEngine(workspace)
  await verifySession(engine, dir, params.sid!)
  return relayJson(await engineFetch(engine, `/api/session/${encodeURIComponent(params.sid!)}/diff`))
})

export async function handleUmbaApi(
  req: Request,
  url: URL,
  identity: Identity,
  cookie: string,
): Promise<Response> {
  const rest = url.pathname.split("/").filter(Boolean).slice(2)
  const match = matchRoute(req.method, rest)
  if (!match) {
    return errorResponse(404, "NOT_FOUND", "Unknown UMBA API endpoint")
  }
  try {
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
