import { Database } from "bun:sqlite"
import { createHash } from "node:crypto"
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"

export const BACKUP_FORMAT = "umba-gateway-backup-v1"

const SQLITE_FILES = new Set(["umba.sqlite", "umba.sqlite-wal", "umba.sqlite-shm", "umba.sqlite-journal"])
const NEVER_BACKUP = new Set([...SQLITE_FILES, ".encryption-key"])

export interface BackupFileEntry {
  path: string
  sha256: string
  size: number
}

export interface BackupManifest {
  format: string
  createdAt: string
  files: BackupFileEntry[]
  sqlite: { present: boolean; integrity: "ok" | "missing" }
  notes: string[]
}

export interface BackupVerification {
  ok: boolean
  errors: string[]
  manifest?: BackupManifest
}

function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex")
}

function collectFiles(root: string): string[] {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) files.push(full)
    }
  }
  walk(root)
  return files.sort()
}

function quoteSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

function sqliteIntegrity(dbPath: string): string {
  const database = new Database(dbPath, { readonly: true })
  try {
    const rows = database.query<{ integrity_check: string }, []>("PRAGMA integrity_check").all()
    return rows.map((row) => row.integrity_check).join("; ")
  } finally {
    database.close()
  }
}

/**
 * Snapshot the gateway data directory into a new backup directory.
 *
 * The SQLite registry is captured with VACUUM INTO for a consistent snapshot
 * (including committed WAL content), workspace files and the audit log are
 * copied, and the encryption key is deliberately excluded. The key must be
 * backed up separately in a secret manager; without it encrypted provider keys
 * and BackAI session cookies in the registry cannot be decrypted.
 */
export function createGatewayBackup(dataDir: string, outputDir: string): BackupManifest {
  const source = resolve(dataDir)
  const destination = resolve(outputDir)
  if (!existsSync(source)) throw new Error(`Gateway data directory does not exist: ${source}`)
  if (existsSync(destination)) throw new Error(`Backup destination already exists: ${destination}`)
  const dbPath = join(source, "umba.sqlite")
  if (!existsSync(dbPath)) throw new Error(`Gateway SQLite database not found: ${dbPath}`)

  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
  const stage = join(dirname(destination), `.${basename(destination)}.tmp-${process.pid}-${Date.now()}`)
  rmSync(stage, { recursive: true, force: true })
  mkdirSync(stage, { recursive: true, mode: 0o700 })

  try {
    const shouldSkip = (src: string) => {
      const rel = relative(source, src)
      if (!rel) return false
      const parts = rel.split(/[\\/]/)
      const name = parts[parts.length - 1] ?? ""
      return parts.length === 1 && NEVER_BACKUP.has(name)
    }
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      if (NEVER_BACKUP.has(entry.name)) continue
      const src = join(source, entry.name)
      const dest = join(stage, entry.name)
      if (entry.isDirectory()) {
        // fs.cpSync keeps entries whose filter returns true, so negate shouldSkip.
        cpSync(src, dest, {
          recursive: true,
          filter: (candidate) => !shouldSkip(candidate),
          verbatimSymlinks: true,
        })
      } else if (entry.isFile()) {
        copyFileSync(src, dest)
        chmodSync(dest, 0o600)
      }
    }

    // `.encryption-key` is deliberately excluded and must be backed up separately.
    // Open the source read-write so SQLite can attach to a WAL-mode database even
    // when no -shm/-wal files exist yet (a cleanly stopped gateway leaves none).
    // The only statement executed is VACUUM INTO, which reads the source and writes
    // the staged snapshot.
    const snapshot = join(stage, "umba.sqlite")
    const sourceDb = new Database(dbPath)
    try {
      sourceDb.exec(`VACUUM INTO ${quoteSqlString(snapshot)}`)
    } finally {
      sourceDb.close()
    }
    chmodSync(snapshot, 0o600)
    const integrity = sqliteIntegrity(snapshot)
    if (integrity !== "ok") throw new Error(`Backup SQLite integrity check failed: ${integrity}`)

    const files: BackupFileEntry[] = collectFiles(stage)
      .filter((file) => relative(stage, file) !== "backup-manifest.json")
      .map((file) => ({
        path: relative(stage, file).split(/[\\/]/).join("/"),
        sha256: sha256File(file),
        size: statSync(file).size,
      }))

    const manifest: BackupManifest = {
      format: BACKUP_FORMAT,
      createdAt: new Date().toISOString(),
      files,
      sqlite: { present: true, integrity: "ok" },
      notes: [
        "Encryption keys are not included. Keep UMBA_PROVIDER_ENCRYPTION_KEY separately in a secret manager.",
        "Stop the gateway or quiesce writes before restoring; restore into an empty data directory unless --force is explicit.",
      ],
    }
    writeFileSync(join(stage, "backup-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
    renameSync(stage, destination)
    chmodSync(destination, 0o700)
    return manifest
  } catch (error) {
    rmSync(stage, { recursive: true, force: true })
    throw error
  }
}

export function verifyGatewayBackup(backupDir: string): BackupVerification {
  const dir = resolve(backupDir)
  const errors: string[] = []
  const manifestPath = join(dir, "backup-manifest.json")
  if (!existsSync(dir)) return { ok: false, errors: [`Backup directory does not exist: ${dir}`] }
  if (!existsSync(manifestPath)) return { ok: false, errors: ["backup-manifest.json is missing"] }
  let manifest: BackupManifest
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8")) as Partial<BackupManifest>
    if (parsed.format !== BACKUP_FORMAT || !Array.isArray(parsed.files)) {
      return { ok: false, errors: [`Unsupported backup manifest format: ${String(parsed.format)}`] }
    }
    manifest = parsed as BackupManifest
  } catch (error) {
    return { ok: false, errors: [`Invalid backup manifest: ${error instanceof Error ? error.message : String(error)}`] }
  }
  const listed = new Set<string>()
  for (const entry of manifest.files) {
    if (typeof entry.path !== "string" || typeof entry.sha256 !== "string" || typeof entry.size !== "number") {
      errors.push("Malformed manifest entry")
      continue
    }
    if (entry.path.includes("..") || entry.path.startsWith("/") || entry.path.includes("\\")) {
      errors.push(`Unsafe manifest path: ${entry.path}`)
      continue
    }
    listed.add(entry.path)
    const full = join(dir, ...entry.path.split("/"))
    if (!existsSync(full)) {
      errors.push(`Missing backup file: ${entry.path}`)
      continue
    }
    const stat = statSync(full)
    if (stat.size !== entry.size) errors.push(`Size mismatch: ${entry.path}`)
    if (sha256File(full) !== entry.sha256) errors.push(`SHA-256 mismatch: ${entry.path}`)
  }
  for (const file of collectFiles(dir)) {
    const rel = relative(dir, file).split(/[\\/]/).join("/")
    if (rel !== "backup-manifest.json" && !listed.has(rel)) errors.push(`Unlisted file in backup: ${rel}`)
  }
  const dbPath = join(dir, "umba.sqlite")
  if (!existsSync(dbPath)) {
    errors.push("umba.sqlite is missing from backup")
  } else {
    try {
      const integrity = sqliteIntegrity(dbPath)
      if (integrity !== "ok") errors.push(`SQLite integrity check failed: ${integrity}`)
    } catch (error) {
      errors.push(`SQLite integrity check failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { ok: errors.length === 0, errors, manifest }
}

export function restoreGatewayBackup(
  backupDir: string,
  dataDir: string,
  options: { force?: boolean } = {},
): { restored: true; files: number } {
  const source = resolve(backupDir)
  const target = resolve(dataDir)
  const verification = verifyGatewayBackup(source)
  if (!verification.ok) {
    throw new Error(`Refusing to restore invalid backup: ${verification.errors.join("; ")}`)
  }
  if (existsSync(target) && readdirSync(target).length > 0 && !options.force) {
    throw new Error(`Target data directory is not empty: ${target} (pass --force to replace it)`)
  }
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
  const stage = join(dirname(target), `.${basename(target)}.restore-${process.pid}-${Date.now()}`)
  rmSync(stage, { recursive: true, force: true })
  mkdirSync(stage, { recursive: true, mode: 0o700 })
  try {
    for (const entry of verification.manifest!.files) {
      const src = join(source, ...entry.path.split("/"))
      const dest = join(stage, ...entry.path.split("/"))
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 })
      copyFileSync(src, dest)
      chmodSync(dest, 0o600)
    }
    const integrity = sqliteIntegrity(join(stage, "umba.sqlite"))
    if (integrity !== "ok") throw new Error(`Restored SQLite integrity check failed: ${integrity}`)
    if (existsSync(target)) rmSync(target, { recursive: true, force: true })
    renameSync(stage, target)
    chmodSync(target, 0o700)
    return { restored: true, files: verification.manifest!.files.length }
  } catch (error) {
    rmSync(stage, { recursive: true, force: true })
    throw error
  }
}

function usage(): string {
  return [
    "Usage:",
    "  backup.ts create <output-dir> [data-dir]",
    "  backup.ts verify <backup-dir>",
    "  backup.ts restore <backup-dir> <data-dir> [--force]",
    "",
    "data-dir defaults to UMBA_DATA_DIR or ./data.",
  ].join("\n")
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const command = args[0]
  const defaultDataDir = resolve(process.env.UMBA_DATA_DIR?.trim() || "./data")
  try {
    if (command === "create") {
      const outputDir = args[1]
      if (!outputDir) throw new Error(usage())
      const dataDir = args[2] || defaultDataDir
      const manifest = createGatewayBackup(dataDir, outputDir)
      console.log(JSON.stringify({ ok: true, outputDir: resolve(outputDir), files: manifest.files.length, format: manifest.format }, null, 2))
    } else if (command === "verify") {
      const backupDir = args[1]
      if (!backupDir) throw new Error(usage())
      const result = verifyGatewayBackup(backupDir)
      console.log(JSON.stringify(result, null, 2))
      if (!result.ok) process.exit(1)
    } else if (command === "restore") {
      const backupDir = args[1]
      const dataDir = args[2]
      if (!backupDir || !dataDir) throw new Error(usage())
      const result = restoreGatewayBackup(backupDir, dataDir, { force: args.includes("--force") })
      console.log(JSON.stringify({ ok: true, dataDir: resolve(dataDir), files: result.files }, null, 2))
    } else {
      throw new Error(usage())
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
