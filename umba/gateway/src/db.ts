import { Database } from "bun:sqlite"
import { chmodSync, existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { config } from "./config"
import { decryptSecret, encryptSecret } from "./crypto"

export interface WorkspaceRow {
  id: string
  tenant_id: string
  name: string
  created_at: number
  slot: number
  engine_key: string
  engine_password: string
}

export interface ProjectRow {
  id: string
  workspace_id: string
  tenant_id: string
  name: string
  slug: string
  created_at: number
}

export interface ProviderSettings {
  baseURL?: string
  apiKey?: string
  [key: string]: unknown
}

export interface ProviderModel {
  name: string
  capabilities?: {
    tools?: boolean
    input?: string[]
    output?: string[]
    temperature?: boolean
    reasoning?: { supported?: boolean }
  }
  limit?: { context?: number; output?: number }
  cost?: Array<{ input: number; output: number }>
}

export interface WorkspaceProviderRow {
  id: string
  workspace_id: string
  tenant_id: string
  provider_id: string
  package: string
  name: string
  settings: ProviderSettings
  models: Record<string, ProviderModel>
  is_active: boolean
  created_at: number
  updated_at: number
}

mkdirSync(config.dataDir, { recursive: true, mode: 0o700 })

const dbPath = join(config.dataDir, "umba.sqlite")
export const db = new Database(dbPath, { create: true })
if (existsSync(dbPath)) chmodSync(dbPath, 0o600)
db.exec("PRAGMA journal_mode = WAL;")
db.exec("PRAGMA foreign_keys = ON;")
db.exec(`
  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    slot INTEGER NOT NULL UNIQUE,
    engine_key TEXT NOT NULL,
    engine_password TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE(workspace_id, slug)
  );
  CREATE TABLE IF NOT EXISTS workspace_providers (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    package TEXT NOT NULL,
    name TEXT NOT NULL,
    settings_enc TEXT NOT NULL,
    models TEXT NOT NULL DEFAULT '{}',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(workspace_id, provider_id)
  );
  CREATE TABLE IF NOT EXISTS desktop_auth_flows (
    state TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    code_challenge_method TEXT NOT NULL DEFAULT 'S256',
    status TEXT NOT NULL DEFAULT 'pending',
    tenant_id TEXT,
    user_id TEXT,
    email TEXT,
    name TEXT,
    session_enc TEXT,
    code_hash TEXT,
    code_enc TEXT,
    code_expires_at INTEGER,
    code_used_at INTEGER,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS desktop_auth_sessions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    email TEXT,
    name TEXT,
    session_enc TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_refreshed_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS desktop_auth_tokens (
    token_hash TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES desktop_auth_sessions(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER,
    replaced_by TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS desktop_auth_tokens_session ON desktop_auth_tokens(session_id);
  CREATE INDEX IF NOT EXISTS desktop_auth_sessions_expiry ON desktop_auth_sessions(revoked_at, created_at);
  CREATE TABLE IF NOT EXISTS gateway_usage_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL,
    workspace_id TEXT,
    kind TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    occurred_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS gateway_usage_tenant_time ON gateway_usage_events(tenant_id, occurred_at);
`)
for (const suffix of ["-wal", "-shm"]) {
  const file = `${dbPath}${suffix}`
  if (existsSync(file)) chmodSync(file, 0o600)
}
// Existing databases may predate at-rest encryption; seal workspace credentials before serving.
migrateWorkspaceSecrets()

const SECRET_PREFIX = "enc:v1:"

function sealSecret(value: string): string {
  if (value === "") return ""
  return `${SECRET_PREFIX}${encryptSecret(value)}`
}

function openSecret(value: string): string {
  if (!value.startsWith(SECRET_PREFIX)) return value
  return decryptSecret(value.slice(SECRET_PREFIX.length))
}

function openWorkspaceRow(row: WorkspaceRow): WorkspaceRow {
  return { ...row, engine_key: openSecret(row.engine_key), engine_password: openSecret(row.engine_password) }
}

export function listWorkspaces(tenantId: string): WorkspaceRow[] {
  return db
    .query<WorkspaceRow, [string]>("SELECT * FROM workspaces WHERE tenant_id = ? ORDER BY created_at ASC")
    .all(tenantId)
    .map(openWorkspaceRow)
}

export function getWorkspace(tenantId: string, workspaceId: string): WorkspaceRow | null {
  const row =
    db
      .query<WorkspaceRow, [string, string]>("SELECT * FROM workspaces WHERE tenant_id = ? AND id = ?")
      .get(tenantId, workspaceId) ?? null
  return row ? openWorkspaceRow(row) : null
}

export function nextWorkspaceSlot(): number {
  const row = db.query<{ slot: number | null }, []>("SELECT MAX(slot) AS slot FROM workspaces").get()
  return (row?.slot ?? 0) + 1
}

export function insertWorkspace(row: WorkspaceRow) {
  db.query(
    "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    row.id,
    row.tenant_id,
    row.name,
    row.created_at,
    row.slot,
    sealSecret(row.engine_key),
    sealSecret(row.engine_password),
  )
}

/** Encrypt any pre-existing plaintext workspace credentials in place. Idempotent and safe to run at startup. */
export function migrateWorkspaceSecrets(): number {
  const rows = db
    .query<{ id: string; engine_key: string; engine_password: string }, []>(
      "SELECT id, engine_key, engine_password FROM workspaces",
    )
    .all()
  const update = db.query("UPDATE workspaces SET engine_key = ?, engine_password = ? WHERE id = ?")
  let migrated = 0
  for (const row of rows) {
    const engineKey = row.engine_key === "" || row.engine_key.startsWith(SECRET_PREFIX) ? row.engine_key : sealSecret(row.engine_key)
    const enginePassword =
      row.engine_password === "" || row.engine_password.startsWith(SECRET_PREFIX)
        ? row.engine_password
        : sealSecret(row.engine_password)
    if (engineKey === row.engine_key && enginePassword === row.engine_password) continue
    update.run(engineKey, enginePassword, row.id)
    migrated += 1
  }
  return migrated
}

export function deleteWorkspaceRow(tenantId: string, workspaceId: string) {
  db.query("DELETE FROM workspaces WHERE tenant_id = ? AND id = ?").run(tenantId, workspaceId)
}

export function listProjects(workspaceId: string): ProjectRow[] {
  return db
    .query<ProjectRow, [string]>("SELECT * FROM projects WHERE workspace_id = ? ORDER BY created_at DESC")
    .all(workspaceId)
}

export function getProject(workspaceId: string, projectId: string): ProjectRow | null {
  return (
    db
      .query<ProjectRow, [string, string]>("SELECT * FROM projects WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, projectId) ?? null
  )
}

export function deleteProject(workspaceId: string, projectId: string): boolean {
  const result = db.query("DELETE FROM projects WHERE workspace_id = ? AND id = ?").run(workspaceId, projectId)
  return (result.changes ?? 0) > 0
}

export function projectSlugExists(workspaceId: string, slug: string): boolean {
  const row = db
    .query<{ n: number }, [string, string]>("SELECT COUNT(*) AS n FROM projects WHERE workspace_id = ? AND slug = ?")
    .get(workspaceId, slug)
  return (row?.n ?? 0) > 0
}

export function insertProject(row: ProjectRow) {
  db.query("INSERT INTO projects (id, workspace_id, tenant_id, name, slug, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    row.id,
    row.workspace_id,
    row.tenant_id,
    row.name,
    row.slug,
    row.created_at,
  )
}

// ─── workspace providers ──────────────────────────────────────────────────────

const RESERVED_PROVIDER_IDS = new Set(["backai", "ollama", "opencode"])

export function isReservedProviderId(providerId: string): boolean {
  return RESERVED_PROVIDER_IDS.has(providerId)
}

export function validateProviderId(providerId: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(providerId)) {
    throw new Error("Provider ID must be a lowercase slug (letters, numbers, hyphens), starting with a letter or number")
  }
  if (isReservedProviderId(providerId)) {
    throw new Error(`The provider ID "${providerId}" is reserved`)
  }
  return providerId
}

export function validateProviderPackage(pkg: string): string {
  if (!/^@opencode\/ai\/providers\/[a-z0-9-]+$/.test(pkg)) {
    throw new Error('Provider package must be "@opencode/ai/providers/<name>"')
  }
  return pkg
}

export function validateProviderSettings(settings: ProviderSettings): ProviderSettings {
  const cleaned: ProviderSettings = {}
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined || value === null) continue
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      cleaned[key] = value
    } else if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      cleaned[key] = value
    } else if (typeof value === "object") {
      cleaned[key] = value
    }
  }
  return cleaned
}

export function validateProviderModels(models: unknown): Record<string, ProviderModel> {
  const result: Record<string, ProviderModel> = {}
  if (!models || typeof models !== "object" || Array.isArray(models)) return result
  let count = 0
  for (const [modelId, model] of Object.entries(models)) {
    if (!/^[a-zA-Z0-9/._:-]+$/.test(modelId)) continue
    if (typeof model !== "object" || model === null || Array.isArray(model)) continue
    count += 1
    if (count > 500) break
    result[modelId] = {
      name: typeof model.name === "string" ? model.name : modelId,
      capabilities: model.capabilities,
      limit: model.limit,
      cost: model.cost,
    }
  }
  return result
}

function providerRowFromDb(row: {
  id: string
  workspace_id: string
  tenant_id: string
  provider_id: string
  package: string
  name: string
  settings_enc: string
  models: string
  is_active: number
  created_at: number
  updated_at: number
}): WorkspaceProviderRow {
  let settings: ProviderSettings = {}
  try {
    const plaintext = decryptSecret(row.settings_enc)
    const parsed = JSON.parse(plaintext) as unknown
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      settings = parsed as ProviderSettings
    }
  } catch {
    settings = {}
  }
  let models: Record<string, ProviderModel> = {}
  try {
    models = JSON.parse(row.models) as Record<string, ProviderModel>
  } catch {
    models = {}
  }
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    tenant_id: row.tenant_id,
    provider_id: row.provider_id,
    package: row.package,
    name: row.name,
    settings,
    models,
    is_active: row.is_active === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function listWorkspaceProviders(
  tenantId: string,
  workspaceId: string,
): Promise<WorkspaceProviderRow[]> {
  const rows = db
    .query(
      "SELECT * FROM workspace_providers WHERE tenant_id = ? AND workspace_id = ? ORDER BY provider_id ASC",
    )
    .all(tenantId, workspaceId) as Array<{
      id: string
      workspace_id: string
      tenant_id: string
      provider_id: string
      package: string
      name: string
      settings_enc: string
      models: string
      is_active: number
      created_at: number
      updated_at: number
    }>
  return rows.map(providerRowFromDb)
}

export function getWorkspaceProvider(
  tenantId: string,
  workspaceId: string,
  providerId: string,
): WorkspaceProviderRow | null {
  const row = db
    .query<{
      id: string
      workspace_id: string
      tenant_id: string
      provider_id: string
      package: string
      name: string
      settings_enc: string
      models: string
      is_active: number
      created_at: number
      updated_at: number
    }, [string, string, string]>(
      "SELECT * FROM workspace_providers WHERE tenant_id = ? AND workspace_id = ? AND provider_id = ?",
    )
    .get(tenantId, workspaceId, providerId)
  if (!row) return null
  return providerRowFromDb(row)
}

export function insertWorkspaceProvider(row: Omit<WorkspaceProviderRow, "id" | "created_at" | "updated_at"> & {
  id: string
  settings: ProviderSettings
  models: Record<string, ProviderModel>
}): WorkspaceProviderRow {
  const id = row.id
  const now = Date.now()
  const settings_enc = encryptSecret(JSON.stringify(row.settings))
  const models = JSON.stringify(row.models)
  db.query(
    "INSERT INTO workspace_providers (id, workspace_id, tenant_id, provider_id, package, name, settings_enc, models, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    id,
    row.workspace_id,
    row.tenant_id,
    row.provider_id,
    row.package,
    row.name,
    settings_enc,
    models,
    row.is_active ? 1 : 0,
    now,
    now,
  )
  return { ...row, id, settings: row.settings, models: row.models, is_active: row.is_active ?? true, created_at: now, updated_at: now }
}

export function updateWorkspaceProvider(
  tenantId: string,
  workspaceId: string,
  providerId: string,
  patch: {
    name?: string
    settings?: ProviderSettings
    models?: Record<string, ProviderModel>
    is_active?: boolean
  },
): WorkspaceProviderRow | null {
  const existing = getWorkspaceProvider(tenantId, workspaceId, providerId)
  if (!existing) return null
  const now = Date.now()
  const settings = patch.settings ?? existing.settings
  const models = patch.models ?? existing.models
  const settings_enc = encryptSecret(JSON.stringify(settings))
  db.query(
    "UPDATE workspace_providers SET name = ?, settings_enc = ?, models = ?, is_active = ?, updated_at = ? WHERE tenant_id = ? AND workspace_id = ? AND provider_id = ?",
  ).run(
    patch.name ?? existing.name,
    settings_enc,
    JSON.stringify(models),
    (patch.is_active ?? existing.is_active) ? 1 : 0,
    now,
    tenantId,
    workspaceId,
    providerId,
  )
  return {
    ...existing,
    name: patch.name ?? existing.name,
    settings,
    models,
    is_active: patch.is_active ?? existing.is_active,
    updated_at: now,
  }
}

export function deleteWorkspaceProvider(tenantId: string, workspaceId: string, providerId: string): boolean {
  const result = db
    .query("DELETE FROM workspace_providers WHERE tenant_id = ? AND workspace_id = ? AND provider_id = ?")
    .run(tenantId, workspaceId, providerId)
  return (result.changes ?? 0) > 0
}

export function setWorkspaceProviderActive(
  tenantId: string,
  workspaceId: string,
  providerId: string,
  isActive: boolean,
): boolean {
  const result = db
    .query("UPDATE workspace_providers SET is_active = ?, updated_at = ? WHERE tenant_id = ? AND workspace_id = ? AND provider_id = ?")
    .run(isActive ? 1 : 0, Date.now(), tenantId, workspaceId, providerId)
  return (result.changes ?? 0) > 0
}

// ─── gateway usage ledger ────────────────────────────────────────────────────

export interface UsageEventInput {
  tenantId: string
  workspaceId?: string
  kind: string
  quantity: number
  occurredAt?: number
}

export interface UsageSummaryRow {
  kind: string
  quantity: number
  events: number
}

/** Record a gateway-observed usage fact (request counts, prompt characters, etc.). */
export function recordUsageEvent(input: UsageEventInput): void {
  const quantity = Math.max(0, Math.trunc(input.quantity))
  db.query(
    "INSERT INTO gateway_usage_events (tenant_id, workspace_id, kind, quantity, occurred_at) VALUES (?, ?, ?, ?, ?)",
  ).run(
    input.tenantId,
    input.workspaceId ?? null,
    input.kind.slice(0, 64),
    quantity,
    input.occurredAt ?? Date.now(),
  )
}

/** Aggregate gateway-observed usage for one tenant since a timestamp. */
export function usageSummary(tenantId: string, sinceMs: number): UsageSummaryRow[] {
  return db
    .query<UsageSummaryRow, [string, number]>(
      "SELECT kind, SUM(quantity) AS quantity, COUNT(*) AS events FROM gateway_usage_events WHERE tenant_id = ? AND occurred_at >= ? GROUP BY kind ORDER BY kind ASC",
    )
    .all(tenantId, sinceMs)
    .map((row) => ({ kind: row.kind, quantity: Number(row.quantity) || 0, events: Number(row.events) || 0 }))
}

export function deleteUsageBefore(cutoffMs: number): number {
  const result = db.query("DELETE FROM gateway_usage_events WHERE occurred_at < ?").run(cutoffMs)
  return result.changes ?? 0
}


