import { createHash } from "node:crypto"
import { chmodSync, chownSync, existsSync, mkdirSync, openSync, readFileSync, statSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { join } from "node:path"
import { BackaiHttpError, listModels, sanitizeCookie, type BackaiModel } from "./backai"
import { config, logError, logInfo, type ExtraModel } from "./config"
import {
  type ProjectRow,
  type WorkspaceProviderRow,
  type WorkspaceRow,
  getWorkspaceProvider,
  listWorkspaceProviders,
} from "./db"

export interface NormalizedModel {
  id: string
  display_name: string
  provider: string
  providerID: string
  supports_tools: boolean
  supports_streaming: boolean
  prompt_usd_per_1m: number
  completion_usd_per_1m: number
}

function normalizeBackai(model: BackaiModel): NormalizedModel {
  return {
    id: model.id,
    display_name: model.display_name ?? model.id,
    provider: model.provider ?? "BackAI",
    providerID: "backai",
    supports_tools: model.supports_tools !== false,
    supports_streaming: model.supports_streaming !== false,
    prompt_usd_per_1m: typeof model.prompt_usd_per_1m === "number" ? model.prompt_usd_per_1m : 0,
    completion_usd_per_1m: typeof model.completion_usd_per_1m === "number" ? model.completion_usd_per_1m : 0,
  }
}

const CATALOG_TTL_MS = 30_000
const CATALOG_CACHE_MAX_ENTRIES = 100
const catalogCache = new Map<string, { at: number; models: NormalizedModel[] }>()

function catalogCacheKey(auth: { cookie?: string; apiKey?: string }): string | null {
  if (auth.apiKey) return `apiKey:${createHash("sha256").update(auth.apiKey).digest("hex")}`
  if (auth.cookie) {
    const cookie = sanitizeCookie(auth.cookie)
    return `cookie:${createHash("sha256").update(cookie).digest("hex")}`
  }
  return null
}

/** Clear cached BackAI catalogs (tests and administrative resets). */
export function resetBackaiModelCatalogCache(): void {
  catalogCache.clear()
}

export async function resolveBackaiModels(auth: { cookie?: string; apiKey?: string }): Promise<NormalizedModel[]> {
  const cacheKey = catalogCacheKey(auth)
  if (!cacheKey) throw new Error("listModels requires a credential")
  const cached = catalogCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CATALOG_TTL_MS) return cached.models
  const models = (await listModels(auth)).map(normalizeBackai)
  catalogCache.set(cacheKey, { at: Date.now(), models })
  if (catalogCache.size > CATALOG_CACHE_MAX_ENTRIES) {
    const oldest = catalogCache.keys().next()
    if (!oldest.done) catalogCache.delete(oldest.value)
  }
  return models
}

function normalizeExtra(model: ExtraModel): NormalizedModel {
  return {
    id: model.id,
    display_name: model.display_name ?? model.id,
    provider: model.provider ?? "Custom",
    providerID: model.provider ?? "custom",
    supports_tools: model.supports_tools !== false,
    supports_streaming: model.supports_streaming !== false,
    prompt_usd_per_1m: model.prompt_usd_per_1m ?? 0,
    completion_usd_per_1m: model.completion_usd_per_1m ?? 0,
  }
}

/** Merge catalogs in precedence order; later entries replace earlier entries with the same model ID. */
export function mergeModelCatalog(...groups: NormalizedModel[][]): NormalizedModel[] {
  const byId = new Map<string, NormalizedModel>()
  for (const group of groups) {
    for (const model of group) byId.set(model.id, model)
  }
  return [...byId.values()]
}

export async function resolveModels(
  auth: { cookie?: string; apiKey?: string },
  tenantId?: string,
  workspaceId?: string,
): Promise<NormalizedModel[]> {
  const groups: NormalizedModel[][] = [
    await resolveBackaiModels(auth),
    config.extraModels.map(normalizeExtra),
  ]
  if (tenantId && workspaceId) {
    groups.push(await resolveWorkspaceProviderModels(tenantId, workspaceId).catch(() => []))
  }
  return mergeModelCatalog(...groups)
}

function workspaceModelsFromProviders(providers: WorkspaceProviderRow[]): NormalizedModel[] {
  const models: NormalizedModel[] = []
  for (const provider of providers) {
    if (!provider.is_active) continue
    for (const [modelId, model] of Object.entries(provider.models)) {
      models.push({
        id: modelId,
        display_name: model.name ?? modelId,
        provider: provider.name,
        providerID: provider.provider_id,
        supports_tools: model.capabilities?.tools !== false,
        supports_streaming: model.capabilities?.input?.includes("text") !== false,
        prompt_usd_per_1m: model.cost?.[0]?.input ?? 0,
        completion_usd_per_1m: model.cost?.[0]?.output ?? 0,
      })
    }
  }
  return models
}

export async function resolveWorkspaceProviderModels(
  tenantId: string,
  workspaceId: string,
): Promise<NormalizedModel[]> {
  return workspaceModelsFromProviders(await listWorkspaceProviders(tenantId, workspaceId))
}

export function pickDefaultModel(models: NormalizedModel[]): string {
  if (config.defaultModel && models.some((model) => model.id === config.defaultModel)) return config.defaultModel
  return models.find((model) => model.supports_tools)?.id ?? models[0]?.id ?? "default"
}

export function modelAllowed(models: NormalizedModel[], modelId: string): boolean {
  return models.some((model) => model.id === modelId)
}

/** Resolve a model id to the engine `{providerID, id}` reference used by the
 * session create/switch-model endpoints. BackAI-owned models use providerID
 * "backai"; workspace provider models use their provider id. */
export function resolveModelRef(
  models: NormalizedModel[],
  workspaceProviders: WorkspaceProviderRow[],
  modelId: string,
): { providerID: string; id: string } | null {
  const model = models.find((m) => m.id === modelId)
  if (!model) return null
  if (model.providerID === "backai") return { providerID: "backai", id: modelId }
  const provider = workspaceProviders.find((p) => p.provider_id === model.providerID && p.is_active)
  if (!provider) return null
  if (modelId in provider.models) return { providerID: model.providerID, id: modelId }
  const isExtra = config.extraModels.some(
    (extra) => extra.id === modelId && (extra.provider ?? "custom") === model.providerID,
  )
  return isExtra ? { providerID: model.providerID, id: modelId } : null
}

export function workspaceDir(workspaceId: string): string {
  return join(config.dataDir, "workspaces", workspaceId)
}

export function workspaceHome(workspaceId: string): string {
  return join(workspaceDir(workspaceId), "home")
}

export function projectDir(workspaceId: string, project: ProjectRow): string {
  return join(workspaceDir(workspaceId), "projects", project.slug)
}

function engineLogDir(): string {
  const dir = join(config.dataDir, "logs")
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return dir
}

function workspaceUid(ws: WorkspaceRow): number {
  return config.uidBase + ws.slot
}

function canSwitchUid(): boolean {
  return process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0
}

export function createWorkspaceDirs(ws: WorkspaceRow) {
  const root = workspaceDir(ws.id)
  for (const dir of [root, workspaceHome(ws.id), join(root, "projects"), join(root, "tmp")]) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodSync(dir, 0o700)
  }
  if (canSwitchUid()) chownTree(root, workspaceUid(ws))
}

function chownTree(path: string, uid: number) {
  if (!canSwitchUid()) return
  const walk = (target: string) => {
    const stat = statSync(target)
    if (stat.isDirectory()) {
      chownSync(target, uid, uid)
      chmodSync(target, 0o700)
    } else {
      chownSync(target, uid, uid)
    }
  }
  walk(path)
  const result = Bun.spawnSync(["chown", "-R", `${uid}:${uid}`, path], { stdout: "ignore", stderr: "ignore" })
  if (result.exitCode !== 0) logError("chown failed", { path, uid })
}

export async function createProjectDir(ws: WorkspaceRow, project: ProjectRow) {
  const dir = projectDir(ws.id, project)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  chmodSync(dir, 0o700)
  const readme = join(dir, "README.md")
  if (!existsSync(readme)) {
    await writeFile(
      readme,
      `# ${project.name}\n\nUMBA CODE engineering workspace.\n\nStart a session in the UMBA Console and prompt the coding agent to build, edit, and test this project.\n`,
    )
  }
  if (!existsSync(join(dir, ".git"))) {
    Bun.spawnSync(["git", "init", "-q", "-b", "main"], { cwd: dir, stdout: "ignore", stderr: "ignore" })
    Bun.spawnSync(["git", "config", "user.name", "UMBA CODE"], { cwd: dir, stdout: "ignore", stderr: "ignore" })
    Bun.spawnSync(["git", "config", "user.email", "umba@local"], { cwd: dir, stdout: "ignore", stderr: "ignore" })
    Bun.spawnSync(["git", "add", "-A"], { cwd: dir, stdout: "ignore", stderr: "ignore" })
    Bun.spawnSync(["git", "commit", "-q", "-m", "Initial commit"], { cwd: dir, stdout: "ignore", stderr: "ignore" })
  }
  chownTree(workspaceDir(ws.id), workspaceUid(ws))
  return dir
}

export interface Engine {
  workspaceId: string
  port: number
  baseUrl: string
  authHeader: string
  proc: Bun.Subprocess
  logPath: string
}

const engines = new Map<string, Engine>()
const starting = new Map<string, Promise<Engine>>()

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      const port = typeof address === "object" && address ? address.port : 0
      server.close(() => resolvePort(port))
    })
  })
}

function engineCapabilities(supportsTools: boolean): Record<string, unknown> {
  return {
    tools: supportsTools,
    input: ["text"],
    output: ["text"],
    temperature: true,
    reasoning: { supported: false },
  }
}

export function engineConfigContent(
  ws: WorkspaceRow,
  models: NormalizedModel[],
  workspaceProviders: WorkspaceProviderRow[],
): Record<string, unknown> {
  const activeProviderIds = new Set(
    workspaceProviders.filter((provider) => provider.is_active).map((provider) => provider.provider_id),
  )
  const routableModels = mergeModelCatalog(models).filter(
    (model) => model.providerID === "backai" || activeProviderIds.has(model.providerID),
  )
  const backaiModels: Record<string, unknown> = {}
  const providerModelsByProvider: Record<string, Record<string, unknown>> = {}
  for (const model of routableModels) {
    const entry = {
      name: model.display_name,
      capabilities: engineCapabilities(model.supports_tools),
      limit: { context: 200_000, output: 32_000 },
      cost: [{ input: model.prompt_usd_per_1m, output: model.completion_usd_per_1m }],
    }
    if (model.providerID === "backai") {
      backaiModels[model.id] = entry
    } else {
      if (!providerModelsByProvider[model.providerID]) providerModelsByProvider[model.providerID] = {}
      providerModelsByProvider[model.providerID][model.id] = entry
    }
  }
  let selectedModel: string
  if (routableModels.length === 0) {
    // Keep the engine startable with no catalog at all; the provider entry is an explicit placeholder.
    backaiModels.default = {
      name: "default",
      capabilities: engineCapabilities(true),
    }
    selectedModel = "backai/default"
  } else {
    const defaultId = pickDefaultModel(routableModels)
    const defaultEntry = routableModels.find((model) => model.id === defaultId) ?? routableModels[0]!
    selectedModel = `${defaultEntry.providerID}/${defaultEntry.id}`
  }
  const providers: Record<string, unknown> = {
    backai: {
      name: "BackAI",
      package: "@opencode/ai/providers/openai-compatible",
      settings: {
        baseURL: `${config.backaiRuntimeUrl}/api/v1/llm`,
        apiKey: ws.engine_key,
      },
      models: backaiModels,
    },
  }
  for (const provider of workspaceProviders) {
    if (!provider.is_active) continue
    providers[provider.provider_id] = {
      name: provider.name,
      package: provider.package,
      settings: provider.settings,
      models: providerModelsByProvider[provider.provider_id] ?? {},
    }
  }
  return {
    providers,
    model: selectedModel,
    update: "disable",
    share: "disabled",
  }
}

function logTail(logPath: string, lines = 12): string {
  try {
    return readFileSync(logPath, "utf8").split("\n").slice(-lines).join("\n")
  } catch {
    return ""
  }
}

export async function ensureEngine(ws: WorkspaceRow, tenantId: string): Promise<Engine> {
  const existing = engines.get(ws.id)
  if (existing && existing.proc.exitCode === null) return existing
  if (existing) engines.delete(ws.id)
  const inFlight = starting.get(ws.id)
  if (inFlight) return inFlight
  const promise = startEngine(ws, tenantId).finally(() => starting.delete(ws.id))
  starting.set(ws.id, promise)
  return promise
}

async function startEngine(ws: WorkspaceRow, tenantId: string): Promise<Engine> {
  createWorkspaceDirs(ws)
  const workspaceProviders = await listWorkspaceProviders(tenantId, ws.id)
  const workspaceModels = workspaceModelsFromProviders(workspaceProviders)
  const backaiModels = await resolveBackaiModels({ apiKey: ws.engine_key }).catch(() => [] as NormalizedModel[])
  const allModels = mergeModelCatalog(
    backaiModels,
    config.extraModels.map(normalizeExtra),
    workspaceModels,
  )
  const port = await freePort()
  const logPath = join(engineLogDir(), `engine-${ws.id}.log`)
  const logFd = openSync(logPath, "a")
  const home = workspaceHome(ws.id)
  const args = [config.umbaBin, "serve", "--hostname", "127.0.0.1", "--port", String(port)]
  const command = canSwitchUid()
    ? ["setpriv", "--reuid", String(workspaceUid(ws)), "--regid", String(workspaceUid(ws)), "--clear-groups", "--", ...args]
    : args
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    LANG: process.env.LANG ?? "C.UTF-8",
    HOME: home,
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
    XDG_CACHE_HOME: join(home, ".cache"),
    XDG_CONFIG_HOME: join(home, ".config"),
    TMPDIR: join(workspaceDir(ws.id), "tmp"),
    OPENCODE_PASSWORD: ws.engine_password,
    OPENCODE_SERVER_PASSWORD: ws.engine_password,
    OPENCODE_CONFIG_CONTENT: JSON.stringify(engineConfigContent(ws, allModels, workspaceProviders)),
    OPENCODE_DISABLE_MODELS_FETCH: String(config.disableModelsFetch),
    NO_COLOR: "1",
  }
  logInfo("starting engine", { workspaceId: ws.id, port })
  const proc = Bun.spawn(command, {
    cwd: workspaceDir(ws.id),
    env,
    stdout: logFd,
    stderr: logFd,
    stdin: "ignore",
  })
  const authHeader = `Basic ${Buffer.from(`opencode:${ws.engine_password}`).toString("base64")}`
  const engine: Engine = { workspaceId: ws.id, port, baseUrl: `http://127.0.0.1:${port}`, authHeader, proc, logPath }
  proc.exited.then((code: number | null) => {
    if (engines.get(ws.id) === engine) engines.delete(ws.id)
    logInfo("engine exited", { workspaceId: ws.id, code })
  })
  const deadline = Date.now() + config.engineReadyTimeoutMs
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`UMBA engine exited with code ${proc.exitCode}: ${logTail(logPath)}`)
    }
    try {
      const response = await fetch(`${engine.baseUrl}/api/info`, {
        headers: { authorization: authHeader, accept: "application/json" },
        signal: AbortSignal.timeout(1500),
      })
      if (response.ok) {
        await waitForModelCatalog(engine)
        engines.set(ws.id, engine)
        logInfo("engine ready", { workspaceId: ws.id, port })
        return engine
      }
    } catch {
      // not ready yet
    }
    await Bun.sleep(250)
  }
  proc.kill()
  throw new Error(`UMBA engine did not become ready in time: ${logTail(logPath)}`)
}

/** Poll the engine model catalog until it is populated so sessions can resolve
 * provider/model references immediately after startup. */
async function waitForModelCatalog(engine: Engine): Promise<void> {
  const deadline = Date.now() + 15_000
  const Q = `location%5Bdirectory%5D=${encodeURIComponent(workspaceDir(engine.workspaceId))}`
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${engine.baseUrl}/api/model?${Q}`, {
        headers: { authorization: engine.authHeader, accept: "application/json" },
        signal: AbortSignal.timeout(1500),
      })
      if (response.ok) {
        const body = (await response.json()) as { data?: unknown[] }
        if (Array.isArray(body.data) && body.data.length > 0) return
      }
    } catch {
      // not ready yet
    }
    await Bun.sleep(250)
  }
}

export async function stopEngine(workspaceId: string) {
  const engine = engines.get(workspaceId)
  if (!engine) return
  engines.delete(workspaceId)
  engine.proc.kill()
}

export function stopAllEngines() {
  for (const engine of engines.values()) {
    try {
      engine.proc.kill()
    } catch {
      // ignore
    }
  }
  engines.clear()
}

export function engineFetch(engine: Engine, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set("authorization", engine.authHeader)
  if (!headers.has("accept")) headers.set("accept", "application/json")
  return fetch(`${engine.baseUrl}${path}`, { ...init, headers })
}

export function basicAuthHeader(password: string): string {
  return `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`
}

export function isBackaiHttpError(error: unknown): error is BackaiHttpError {
  return error instanceof BackaiHttpError
}
