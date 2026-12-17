import { chmodSync, chownSync, existsSync, mkdirSync, openSync, readFileSync, statSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { join } from "node:path"
import { BackaiHttpError, listModels, type BackaiModel } from "./backai"
import { config, logError, logInfo } from "./config"
import type { ProjectRow, WorkspaceRow } from "./db"

export interface NormalizedModel {
  id: string
  display_name: string
  provider: string
  supports_tools: boolean
  supports_streaming: boolean
  prompt_usd_per_1m: number
  completion_usd_per_1m: number
}

function normalize(model: BackaiModel): NormalizedModel {
  return {
    id: model.id,
    display_name: model.display_name ?? model.id,
    provider: model.provider ?? "backai",
    supports_tools: model.supports_tools !== false,
    supports_streaming: model.supports_streaming !== false,
    prompt_usd_per_1m: typeof model.prompt_usd_per_1m === "number" ? model.prompt_usd_per_1m : 0,
    completion_usd_per_1m: typeof model.completion_usd_per_1m === "number" ? model.completion_usd_per_1m : 0,
  }
}

let catalogCache: { at: number; models: NormalizedModel[] } | null = null

export async function resolveModels(auth: { cookie?: string; apiKey?: string }): Promise<NormalizedModel[]> {
  let base: NormalizedModel[] = []
  if (catalogCache && Date.now() - catalogCache.at < 30_000) {
    base = catalogCache.models
  } else {
    base = (await listModels(auth)).map(normalize)
    catalogCache = { at: Date.now(), models: base }
  }
  const byId = new Map<string, NormalizedModel>()
  for (const model of base) byId.set(model.id, model)
  for (const model of config.extraModels) {
    byId.set(model.id, {
      id: model.id,
      display_name: model.display_name ?? model.id,
      provider: model.provider ?? "custom",
      supports_tools: model.supports_tools !== false,
      supports_streaming: model.supports_streaming !== false,
      prompt_usd_per_1m: model.prompt_usd_per_1m ?? 0,
      completion_usd_per_1m: model.completion_usd_per_1m ?? 0,
    })
  }
  return [...byId.values()]
}

export function pickDefaultModel(models: NormalizedModel[]): string {
  if (config.defaultModel && models.some((model) => model.id === config.defaultModel)) return config.defaultModel
  return models.find((model) => model.supports_tools)?.id ?? models[0]?.id ?? "default"
}

export function modelAllowed(models: NormalizedModel[], modelId: string): boolean {
  return models.some((model) => model.id === modelId)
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

function engineConfigContent(ws: WorkspaceRow, models: NormalizedModel[]) {
  const defaultModel = pickDefaultModel(models)
  const providerModels: Record<string, unknown> = {}
  for (const model of models) {
    providerModels[model.id] = {
      name: model.display_name,
      capabilities: {
        tools: model.supports_tools,
        input: ["text"],
        output: ["text"],
        temperature: true,
        reasoning: { supported: false },
      },
      limit: { context: 200_000, output: 32_000 },
      cost: [{ input: model.prompt_usd_per_1m, output: model.completion_usd_per_1m }],
    }
  }
  if (Object.keys(providerModels).length === 0) {
    providerModels[defaultModel] = {
      name: defaultModel,
      capabilities: { tools: true, input: ["text"], output: ["text"], temperature: true, reasoning: { supported: false } },
    }
  }
  return {
    providers: {
      backai: {
        name: "BackAI",
        package: "@opencode/ai/providers/openai-compatible",
        settings: {
          baseURL: `${config.backaiRuntimeUrl}/api/v1/llm`,
          apiKey: ws.engine_key,
        },
        models: providerModels,
      },
    },
    model: `backai/${defaultModel}`,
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

export async function ensureEngine(ws: WorkspaceRow): Promise<Engine> {
  const existing = engines.get(ws.id)
  if (existing && existing.proc.exitCode === null) return existing
  if (existing) engines.delete(ws.id)
  const inFlight = starting.get(ws.id)
  if (inFlight) return inFlight
  const promise = startEngine(ws).finally(() => starting.delete(ws.id))
  starting.set(ws.id, promise)
  return promise
}

async function startEngine(ws: WorkspaceRow): Promise<Engine> {
  createWorkspaceDirs(ws)
  const models = await resolveModels({ apiKey: ws.engine_key }).catch((error) => {
    if (config.extraModels.length > 0) return resolveModelsWithoutBackai()
    throw error
  })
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
    OPENCODE_CONFIG_CONTENT: JSON.stringify(engineConfigContent(ws, models)),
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
  proc.exited.then((code) => {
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

async function resolveModelsWithoutBackai(): Promise<NormalizedModel[]> {
  return config.extraModels.map((model) => ({
    id: model.id,
    display_name: model.display_name ?? model.id,
    provider: model.provider ?? "custom",
    supports_tools: model.supports_tools !== false,
    supports_streaming: model.supports_streaming !== false,
    prompt_usd_per_1m: model.prompt_usd_per_1m ?? 0,
    completion_usd_per_1m: model.completion_usd_per_1m ?? 0,
  }))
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
