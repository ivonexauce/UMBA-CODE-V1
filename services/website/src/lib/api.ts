export type ApiErrorKind = "http" | "unavailable" | "network"

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly kind: ApiErrorKind

  constructor(kind: ApiErrorKind, status: number, code: string, message: string) {
    super(message)
    this.name = "ApiError"
    this.kind = kind
    this.status = status
    this.code = code
  }

  get unavailable(): boolean {
    return this.kind === "unavailable" || this.kind === "network"
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"
  body?: unknown
  timeoutMs?: number
}

function messageFromErrorPayload(payload: unknown, status: number): { code: string; message: string } {
  if (typeof payload === "object" && payload !== null) {
    const record = payload as Record<string, unknown>
    const envelope = record.error
    if (typeof envelope === "object" && envelope !== null) {
      const error = envelope as Record<string, unknown>
      const code = typeof error.code === "string" ? error.code : `HTTP_${status}`
      const message = typeof error.message === "string" ? error.message : `Request failed (${status})`
      return { code, message }
    }
    if (typeof envelope === "string" && envelope) return { code: `HTTP_${status}`, message: envelope }
    if (typeof record.message === "string" && record.message) {
      return { code: typeof record.code === "string" ? record.code : `HTTP_${status}`, message: record.message }
    }
  }
  return { code: `HTTP_${status}`, message: `Request failed (${status})` }
}

export async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000)
  let response: Response
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    })
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError"
    throw new ApiError(
      "network",
      0,
      aborted ? "TIMEOUT" : "NETWORK_ERROR",
      aborted ? "The request timed out before the backend responded." : "The backend could not be reached from this browser.",
    )
  } finally {
    clearTimeout(timeout)
  }

  const text = await response.text()
  let payload: unknown = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      if (!response.ok || (response.headers.get("content-type") ?? "").includes("text/html")) {
        throw new ApiError(
          "unavailable",
          response.status,
          "BACKEND_UNAVAILABLE",
          "This deployment is not serving the UMBA API here. A same-origin UMBA Gateway connection is required.",
        )
      }
      throw new ApiError("unavailable", response.status, "INVALID_RESPONSE", "The backend returned a response that was not JSON.")
    }
  }

  if (!response.ok) {
    const { code, message } = messageFromErrorPayload(payload, response.status)
    throw new ApiError("http", response.status, code, message)
  }

  return payload as T
}

// ─── Account (Better Auth via gateway /api/auth/*) ──────────────────────────

export interface SessionUser {
  id?: string
  name?: string
  email?: string
  emailVerified?: boolean
  createdAt?: string
  updatedAt?: string
}

export interface AccountSession {
  user: SessionUser
  session?: {
    id?: string
    expiresAt?: string
    createdAt?: string
    updatedAt?: string
  }
}

export function parseAccountSession(payload: unknown): AccountSession | null {
  if (typeof payload !== "object" || payload === null) return null
  const record = payload as Record<string, unknown>
  const userValue = record.user
  if (typeof userValue !== "object" || userValue === null) return null
  const userRecord = userValue as Record<string, unknown>
  const user: SessionUser = {}
  if (typeof userRecord.id === "string") user.id = userRecord.id
  if (typeof userRecord.name === "string") user.name = userRecord.name
  if (typeof userRecord.email === "string") user.email = userRecord.email
  if (typeof userRecord.emailVerified === "boolean") user.emailVerified = userRecord.emailVerified
  if (typeof userRecord.createdAt === "string") user.createdAt = userRecord.createdAt
  if (typeof userRecord.updatedAt === "string") user.updatedAt = userRecord.updatedAt

  const sessionValue = record.session
  if (typeof sessionValue === "object" && sessionValue !== null) {
    const sessionRecord = sessionValue as Record<string, unknown>
    const session: NonNullable<AccountSession["session"]> = {}
    if (typeof sessionRecord.id === "string") session.id = sessionRecord.id
    if (typeof sessionRecord.expiresAt === "string") session.expiresAt = sessionRecord.expiresAt
    if (typeof sessionRecord.createdAt === "string") session.createdAt = sessionRecord.createdAt
    if (typeof sessionRecord.updatedAt === "string") session.updatedAt = sessionRecord.updatedAt
    return { user, session }
  }
  return { user }
}

export type SessionLookup =
  | { state: "authenticated"; session: AccountSession }
  | { state: "signed-out" }
  | { state: "unavailable"; message: string }

export async function lookupSession(): Promise<SessionLookup> {
  try {
    const payload = await requestJson<unknown>("/api/auth/get-session", { timeoutMs: 15_000 })
    const session = parseAccountSession(payload)
    if (session) return { state: "authenticated", session }
    if (payload === null) return { state: "signed-out" }
    return { state: "signed-out" }
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "http" && error.status === 401) return { state: "signed-out" }
      if (error.unavailable) {
        return {
          state: "unavailable",
          message:
            "The account backend is unavailable on this origin. Sign-in and sign-up need a same-origin UMBA Gateway that proxies /api/auth/*; this page will not simulate authentication.",
        }
      }
      return { state: "unavailable", message: error.message }
    }
    return { state: "unavailable", message: "The account backend could not be reached." }
  }
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await requestJson<unknown>("/api/auth/sign-in/email", {
    method: "POST",
    body: { email, password },
  })
}

export async function signUpWithEmail(name: string, email: string, password: string): Promise<void> {
  await requestJson<unknown>("/api/auth/sign-up/email", {
    method: "POST",
    body: { name, email, password },
  })
}

export async function signOutAccount(): Promise<void> {
  await requestJson<unknown>("/api/auth/sign-out", {
    method: "POST",
    body: {},
    timeoutMs: 15_000,
  })
}

// ─── Gateway API (/api/umba/*) ──────────────────────────────────────────────

export interface AccountIdentity {
  tenantId: string
  userId: string
}

export interface MeResponse {
  identity: AccountIdentity
  entitlements: unknown
  raw: unknown
}

export async function getMe(): Promise<MeResponse> {
  const payload = await requestJson<unknown>("/api/umba/me")
  if (typeof payload !== "object" || payload === null) {
    throw new ApiError("unavailable", 502, "INVALID_RESPONSE", "The gateway returned an unexpected profile response.")
  }
  const record = payload as Record<string, unknown>
  const identityRecord = typeof record.identity === "object" && record.identity !== null ? (record.identity as Record<string, unknown>) : {}
  return {
    identity: {
      tenantId: typeof identityRecord.tenantId === "string" ? identityRecord.tenantId : "",
      userId: typeof identityRecord.userId === "string" ? identityRecord.userId : "",
    },
    entitlements: record.entitlements ?? null,
    raw: payload,
  }
}

export interface CatalogModel {
  id: string
  display_name: string
  provider: string
  providerID: string
  supports_tools: boolean
  supports_streaming: boolean
  prompt_usd_per_1m: number
  completion_usd_per_1m: number
}

export function normalizeCatalogModel(raw: unknown): CatalogModel | null {
  if (typeof raw !== "object" || raw === null) return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== "string" || !record.id) return null
  return {
    id: record.id,
    display_name: typeof record.display_name === "string" && record.display_name ? record.display_name : record.id,
    provider: typeof record.provider === "string" ? record.provider : "BackAI",
    providerID: typeof record.providerID === "string" ? record.providerID : "backai",
    supports_tools: record.supports_tools !== false,
    supports_streaming: record.supports_streaming !== false,
    prompt_usd_per_1m: typeof record.prompt_usd_per_1m === "number" && Number.isFinite(record.prompt_usd_per_1m) ? record.prompt_usd_per_1m : 0,
    completion_usd_per_1m:
      typeof record.completion_usd_per_1m === "number" && Number.isFinite(record.completion_usd_per_1m) ? record.completion_usd_per_1m : 0,
  }
}

export interface CatalogResponse {
  models: CatalogModel[]
  default: string
}

export async function getCatalog(): Promise<CatalogResponse> {
  const payload = await requestJson<unknown>("/api/umba/models")
  if (typeof payload !== "object" || payload === null) {
    throw new ApiError("unavailable", 502, "INVALID_RESPONSE", "The gateway returned an unexpected model catalog response.")
  }
  const record = payload as Record<string, unknown>
  const models = Array.isArray(record.models)
    ? record.models.map(normalizeCatalogModel).filter((model): model is CatalogModel => model !== null)
    : []
  const fallbackDefault = models.find((model) => model.supports_tools)?.id ?? models[0]?.id ?? ""
  return {
    models,
    default: typeof record.default === "string" && record.default ? record.default : fallbackDefault,
  }
}

export interface WorkspaceRecord {
  id: string
  name: string
  createdAt?: number | string
  projectCount?: number
}

function normalizeWorkspace(raw: unknown): WorkspaceRecord | null {
  if (typeof raw !== "object" || raw === null) return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== "string" || typeof record.name !== "string") return null
  return {
    id: record.id,
    name: record.name,
    createdAt: typeof record.createdAt === "number" || typeof record.createdAt === "string" ? record.createdAt : undefined,
    projectCount: typeof record.projectCount === "number" ? record.projectCount : undefined,
  }
}

export async function listWorkspaces(): Promise<WorkspaceRecord[]> {
  const payload = await requestJson<unknown>("/api/umba/workspaces")
  const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {}
  const list = Array.isArray(record.workspaces) ? record.workspaces : []
  return list.map(normalizeWorkspace).filter((workspace): workspace is WorkspaceRecord => workspace !== null)
}

export async function createWorkspace(name: string): Promise<WorkspaceRecord> {
  const payload = await requestJson<unknown>("/api/umba/workspaces", { method: "POST", body: { name } })
  const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {}
  const workspace = normalizeWorkspace(record.workspace)
  if (!workspace) throw new ApiError("unavailable", 502, "INVALID_RESPONSE", "The gateway did not return the created workspace.")
  return workspace
}

export interface ProjectRecord {
  id: string
  workspaceId: string
  name: string
  slug: string
  createdAt?: number | string
}

function normalizeProject(raw: unknown): ProjectRecord | null {
  if (typeof raw !== "object" || raw === null) return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== "string" || typeof record.name !== "string") return null
  return {
    id: record.id,
    workspaceId: typeof record.workspaceId === "string" ? record.workspaceId : "",
    name: record.name,
    slug: typeof record.slug === "string" ? record.slug : "",
    createdAt: typeof record.createdAt === "number" || typeof record.createdAt === "string" ? record.createdAt : undefined,
  }
}

export async function listProjects(workspaceId: string): Promise<ProjectRecord[]> {
  const payload = await requestJson<unknown>(`/api/umba/workspaces/${encodeURIComponent(workspaceId)}/projects`)
  const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {}
  const list = Array.isArray(record.projects) ? record.projects : []
  return list.map(normalizeProject).filter((project): project is ProjectRecord => project !== null)
}

export async function createProject(workspaceId: string, name: string): Promise<ProjectRecord> {
  const payload = await requestJson<unknown>(`/api/umba/workspaces/${encodeURIComponent(workspaceId)}/projects`, {
    method: "POST",
    body: { name },
  })
  const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {}
  const project = normalizeProject(record.project)
  if (!project) throw new ApiError("unavailable", 502, "INVALID_RESPONSE", "The gateway did not return the created project.")
  return project
}

export interface ApiKeyRecord {
  id: string
  name: string
  prefix?: string
  scopes: string[]
  created_at?: number | string | null
  last_used_at?: number | string | null
  expires_at?: number | string | null
  revoked_at?: number | string | null
  tenant_id?: string
  created_by?: string
}

export function normalizeApiKey(raw: unknown): ApiKeyRecord | null {
  if (typeof raw !== "object" || raw === null) return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== "string" || !record.id) return null
  const scopes = Array.isArray(record.scopes) ? record.scopes.filter((scope): scope is string => typeof scope === "string") : []
  const time = (value: unknown) => (typeof value === "number" || typeof value === "string" ? value : null)
  return {
    id: record.id,
    name: typeof record.name === "string" && record.name ? record.name : "(unnamed key)",
    prefix: typeof record.prefix === "string" ? record.prefix : undefined,
    scopes,
    created_at: time(record.created_at),
    last_used_at: time(record.last_used_at),
    expires_at: time(record.expires_at),
    revoked_at: time(record.revoked_at),
    tenant_id: typeof record.tenant_id === "string" ? record.tenant_id : undefined,
    created_by: typeof record.created_by === "string" ? record.created_by : undefined,
  }
}

export function normalizeApiKeyList(payload: unknown): ApiKeyRecord[] {
  if (Array.isArray(payload)) {
    return payload.map(normalizeApiKey).filter((key): key is ApiKeyRecord => key !== null)
  }
  if (typeof payload !== "object" || payload === null) return []
  const record = payload as Record<string, unknown>
  const list = Array.isArray(record.keys) ? record.keys : Array.isArray(record.data) ? record.data : []
  return list.map(normalizeApiKey).filter((key): key is ApiKeyRecord => key !== null)
}

export async function listApiKeys(): Promise<ApiKeyRecord[]> {
  const payload = await requestJson<unknown>("/api/umba/keys")
  return normalizeApiKeyList(payload)
}

export function extractOneTimeSecret(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null
  const record = payload as Record<string, unknown>
  for (const field of ["value", "api_key", "key"]) {
    const candidate = record[field]
    if (typeof candidate === "string" && candidate.length > 0) return candidate
  }
  return null
}

export interface CreatedApiKey {
  secret: string | null
  payload: unknown
}

export async function createApiKey(name: string): Promise<CreatedApiKey> {
  const payload = await requestJson<unknown>("/api/umba/keys", {
    method: "POST",
    body: { name },
    timeoutMs: 35_000,
  })
  return { secret: extractOneTimeSecret(payload), payload }
}

export async function revokeApiKey(keyId: string): Promise<void> {
  await requestJson<unknown>(`/api/umba/keys/${encodeURIComponent(keyId)}`, { method: "DELETE" })
}

export type ProviderSettings = Record<string, unknown>
export type ProviderModels = Record<string, unknown>

export interface WorkspaceProvider {
  id: string
  provider_id: string
  package: string
  name: string
  settings: ProviderSettings
  models: ProviderModels
  is_active: boolean
  created_at?: number | string
  updated_at?: number | string
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function normalizeProvider(raw: unknown): WorkspaceProvider | null {
  if (!isPlainObject(raw)) return null
  if (typeof raw.provider_id !== "string" || typeof raw.package !== "string") return null
  return {
    id: typeof raw.id === "string" ? raw.id : raw.provider_id,
    provider_id: raw.provider_id,
    package: raw.package,
    name: typeof raw.name === "string" ? raw.name : raw.provider_id,
    settings: isPlainObject(raw.settings) ? raw.settings : {},
    models: isPlainObject(raw.models) ? raw.models : {},
    is_active: raw.is_active !== false,
    created_at: typeof raw.created_at === "number" || typeof raw.created_at === "string" ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === "number" || typeof raw.updated_at === "string" ? raw.updated_at : undefined,
  }
}

export async function listProviders(workspaceId: string): Promise<WorkspaceProvider[]> {
  const payload = await requestJson<unknown>(`/api/umba/workspaces/${encodeURIComponent(workspaceId)}/providers`)
  const record = isPlainObject(payload) ? payload : {}
  const list = Array.isArray(record.providers) ? record.providers : []
  return list.map(normalizeProvider).filter((provider): provider is WorkspaceProvider => provider !== null)
}

export interface ProviderInput {
  provider_id: string
  name?: string
  package: string
  settings: ProviderSettings
  models: ProviderModels
}

export async function createProvider(workspaceId: string, input: ProviderInput): Promise<WorkspaceProvider> {
  const payload = await requestJson<unknown>(`/api/umba/workspaces/${encodeURIComponent(workspaceId)}/providers`, {
    method: "POST",
    body: input,
  })
  const record = isPlainObject(payload) ? payload : {}
  const provider = normalizeProvider(record.provider)
  if (!provider) throw new ApiError("unavailable", 502, "INVALID_RESPONSE", "The gateway did not return the created provider.")
  return provider
}

export interface ProviderPatch {
  name?: string
  settings?: ProviderSettings
  models?: ProviderModels
  is_active?: boolean
}

export async function updateProvider(workspaceId: string, providerId: string, patch: ProviderPatch): Promise<WorkspaceProvider> {
  const payload = await requestJson<unknown>(
    `/api/umba/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(providerId)}`,
    { method: "PATCH", body: patch },
  )
  const record = isPlainObject(payload) ? payload : {}
  const provider = normalizeProvider(record.provider)
  if (!provider) throw new ApiError("unavailable", 502, "INVALID_RESPONSE", "The gateway did not return the updated provider.")
  return provider
}

export async function deleteProvider(workspaceId: string, providerId: string): Promise<void> {
  await requestJson<unknown>(
    `/api/umba/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(providerId)}`,
    { method: "DELETE" },
  )
}

export interface HealthResponse {
  status: "ok" | "degraded" | string
  backai: boolean
}

export async function getHealth(): Promise<HealthResponse> {
  const payload = await requestJson<unknown>("/api/umba/health")
  const record = isPlainObject(payload) ? payload : {}
  return {
    status: typeof record.status === "string" ? record.status : "unknown",
    backai: record.backai === true,
  }
}

export const RESERVED_PROVIDER_IDS = ["backai", "ollama", "opencode"] as const
export const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
export const PROVIDER_PACKAGE_PATTERN = /^@opencode\/ai\/providers\/[a-z0-9-]+$/

export function validateProviderFormBasics(input: { provider_id: string; package: string }): string | null {
  if (!PROVIDER_ID_PATTERN.test(input.provider_id)) {
    return "Provider ID must be a lowercase slug (letters, numbers, hyphens), starting with a letter or number."
  }
  if ((RESERVED_PROVIDER_IDS as readonly string[]).includes(input.provider_id)) {
    return `The provider ID "${input.provider_id}" is reserved by the engine.`
  }
  if (!PROVIDER_PACKAGE_PATTERN.test(input.package)) {
    return 'Provider package must match "@opencode/ai/providers/<name>".'
  }
  return null
}

export function parseJsonObjectInput(text: string, label: string): { value: Record<string, unknown> } | { error: string } {
  const trimmed = text.trim()
  if (!trimmed) return { value: {} }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (!isPlainObject(parsed)) return { error: `${label} must be a JSON object.` }
    return { value: parsed }
  } catch {
    return { error: `${label} is not valid JSON.` }
  }
}
