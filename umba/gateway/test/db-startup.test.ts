import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const fixture = join(import.meta.dir, "fixtures", "db-startup-child.ts")
const encryptionKey = Buffer.alloc(32, 7).toString("base64")
let dataDir = ""

interface WorkspaceSnapshot {
  id: string
  engine_key: string
  engine_password: string
}

interface StartupResult {
  ok: boolean
  error?: string
  rows: WorkspaceSnapshot[]
  plain: { engine_key: string; engine_password: string } | null
  sealed: { engine_key: string; engine_password: string } | null
  project: Array<{ id: string; name: string }>
  usage: Array<{ kind: string; quantity: number }>
}

function spawnChild(mode: "prepare" | "startup") {
  const proc = Bun.spawnSync({
    cmd: [process.execPath, fixture, mode],
    env: {
      ...process.env,
      UMBA_ENV: "test",
      NODE_ENV: "test",
      UMBA_DATA_DIR: dataDir,
      UMBA_PROVIDER_ENCRYPTION_KEY: encryptionKey,
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  return {
    exitCode: proc.exitCode,
    stdout: proc.stdout.toString().trim(),
    stderr: proc.stderr.toString().trim(),
  }
}

function parseStartup(result: ReturnType<typeof spawnChild>): StartupResult {
  expect(result.stderr).toBe("")
  expect(result.stdout).not.toBe("")
  const parsed = JSON.parse(result.stdout) as StartupResult
  expect(parsed.ok, parsed.error).toBe(true)
  expect(result.exitCode).toBe(0)
  return parsed
}

function readSnapshot() {
  const sqlite = new Database(join(dataDir, "umba.sqlite"))
  try {
    return {
      workspaces: sqlite
        .query<WorkspaceSnapshot, []>("SELECT id, engine_key, engine_password FROM workspaces ORDER BY id")
        .all(),
      projects: sqlite.query<{ id: string; name: string }, []>("SELECT id, name FROM projects ORDER BY id").all(),
      usage: sqlite
        .query<{ kind: string; quantity: number }, []>("SELECT kind, quantity FROM gateway_usage_events ORDER BY id")
        .all(),
    }
  } finally {
    sqlite.close()
  }
}

describe("gateway database startup migration", () => {
  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "umba-db-startup-"))
  })

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true })
  })

  test("seals legacy workspace secrets during module startup and stays idempotent", () => {
    const prepared = spawnChild("prepare")
    expect(prepared.stderr).toBe("")
    expect(prepared.exitCode).toBe(0)

    const before = readSnapshot()
    expect(before.workspaces.find((row) => row.id === "ws_legacy_plain")).toMatchObject({
      engine_key: "legacy-engine-key",
      engine_password: "legacy-engine-password",
    })
    const sealedBefore = before.workspaces.find((row) => row.id === "ws_already_sealed")!
    expect(sealedBefore.engine_key.startsWith("enc:v1:")).toBe(true)
    expect(sealedBefore.engine_password.startsWith("enc:v1:")).toBe(true)

    const first = parseStartup(spawnChild("startup"))
    expect(first.plain).toMatchObject({
      engine_key: "legacy-engine-key",
      engine_password: "legacy-engine-password",
    })
    expect(first.sealed).toMatchObject({
      engine_key: "sealed-engine-key",
      engine_password: "sealed-engine-password",
    })

    const after = readSnapshot()
    const legacy = after.workspaces.find((row) => row.id === "ws_legacy_plain")!
    expect(legacy.engine_key.startsWith("enc:v1:")).toBe(true)
    expect(legacy.engine_key).not.toContain("legacy-engine-key")
    expect(legacy.engine_password.startsWith("enc:v1:")).toBe(true)
    expect(legacy.engine_password).not.toContain("legacy-engine-password")
    expect(after.workspaces.find((row) => row.id === "ws_already_sealed")).toEqual(sealedBefore)
    expect(after.projects).toEqual(before.projects)
    expect(after.usage).toEqual(before.usage)

    const second = parseStartup(spawnChild("startup"))
    expect(second.plain).toMatchObject({
      engine_key: "legacy-engine-key",
      engine_password: "legacy-engine-password",
    })
    expect(readSnapshot()).toEqual(after)
  })
})
