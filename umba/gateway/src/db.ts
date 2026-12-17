import { Database } from "bun:sqlite"
import { chmodSync, existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { config } from "./config"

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
`)
for (const suffix of ["-wal", "-shm"]) {
  const file = `${dbPath}${suffix}`
  if (existsSync(file)) chmodSync(file, 0o600)
}

export function listWorkspaces(tenantId: string): WorkspaceRow[] {
  return db
    .query<WorkspaceRow, [string]>("SELECT * FROM workspaces WHERE tenant_id = ? ORDER BY created_at ASC")
    .all(tenantId)
}

export function getWorkspace(tenantId: string, workspaceId: string): WorkspaceRow | null {
  return (
    db
      .query<WorkspaceRow, [string, string]>("SELECT * FROM workspaces WHERE tenant_id = ? AND id = ?")
      .get(tenantId, workspaceId) ?? null
  )
}

export function nextWorkspaceSlot(): number {
  const row = db.query<{ slot: number | null }, []>("SELECT MAX(slot) AS slot FROM workspaces").get()
  return (row?.slot ?? 0) + 1
}

export function insertWorkspace(row: WorkspaceRow) {
  db.query(
    "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(row.id, row.tenant_id, row.name, row.created_at, row.slot, row.engine_key, row.engine_password)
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
