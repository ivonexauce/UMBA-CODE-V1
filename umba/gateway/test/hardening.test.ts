import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { recordAudit, redactAuditValue, sanitizeAuditPath } from "../src/audit"
import {
  createGatewayBackup,
  restoreGatewayBackup,
  verifyGatewayBackup,
} from "../src/backup"
import { config } from "../src/config"
import { encryptSecret } from "../src/crypto"
import { db, nextWorkspaceSlot, recordUsageEvent } from "../src/db"
import { sha256Hex } from "../src/desktop-auth"
import { renderMetrics, resetMetrics } from "../src/metrics"
import { FixedWindowRateLimiter, withRateLimitHeaders } from "../src/ratelimit"
import { handle } from "../src/server"

function base64url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

function desktopBearer(tenantId: string, cookie: string): { accessToken: string; sessionId: string } {
  const now = Date.now()
  const sessionId = `das_hardening_${randomBytes(8).toString("hex")}`
  const accessToken = `umba_at_${base64url(randomBytes(32))}`
  db.query(
    "INSERT INTO desktop_auth_sessions (id, tenant_id, user_id, email, name, session_enc, created_at, last_refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(sessionId, tenantId, `user-${tenantId}`, null, null, encryptSecret(cookie), now, now)
  db.query(
    "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'access', ?, ?)",
  ).run(sha256Hex(accessToken), sessionId, now + 60_000, now)
  return { accessToken, sessionId }
}

describe("gateway rate limiting", () => {
  test("fixed-window limiter enforces limits, reports reset, and bounds memory", () => {
    let now = 1_000_000
    const limiter = new FixedWindowRateLimiter(2, () => now)
    const first = limiter.check("a", 2, 60_000)
    expect(first).toMatchObject({ allowed: true, limit: 2, remaining: 1, retryAfterSeconds: 0 })
    const second = limiter.check("a", 2, 60_000)
    expect(second).toMatchObject({ allowed: true, remaining: 0 })
    const denied = limiter.check("a", 2, 60_000)
    expect(denied).toMatchObject({ allowed: false, remaining: 0 })
    expect(denied.retryAfterSeconds).toBe(60)
    now += 60_001
    expect(limiter.check("a", 2, 60_000).allowed).toBe(true)

    limiter.check("b", 1, 60_000)
    limiter.check("c", 1, 60_000)
    expect(limiter.size).toBeLessThanOrEqual(2)
    limiter.reset()
    expect(limiter.size).toBe(0)
  })

  test("rate-limited responses include Retry-After and limit headers", async () => {
    const limiter = new FixedWindowRateLimiter(10, () => 5_000)
    const decision = limiter.check("headers", 1, 60_000)
    const allowed = withRateLimitHeaders(new Response("ok"), decision)
    expect(allowed.headers.get("x-ratelimit-limit")).toBe("1")
    expect(allowed.headers.get("x-ratelimit-remaining")).toBe("0")
    const denied = limiter.check("headers", 1, 60_000)
    const response = withRateLimitHeaders(Response.json({ error: { code: "RATE_LIMITED" } }, { status: 429 }), denied)
    expect(response.headers.get("retry-after")).toBe("60")
    expect(response.headers.get("x-ratelimit-reset")).toBe(String(Math.ceil(denied.resetAt / 1000)))
  })

  test("auth proxy and authenticated API requests are throttled per client", async () => {
    const previousAuth = config.authRateLimitPerMinute
    const previousApi = config.apiRateLimitPerMinute
    try {
      config.authRateLimitPerMinute = 1
      config.apiRateLimitPerMinute = 1
      const authClient = "203.0.113.10"
      const authFirst = await handle(new Request("http://localhost:8088/api/auth/get-session"), authClient)
      expect(authFirst.status).not.toBe(429)
      expect(authFirst.headers.get("x-ratelimit-limit")).toBe("1")
      const authSecond = await handle(new Request("http://localhost:8088/api/auth/get-session"), authClient)
      expect(authSecond.status).toBe(429)
      expect(authSecond.headers.get("retry-after")).toBe("60")
      expect((await authSecond.json()).error.code).toBe("RATE_LIMITED")

      const apiClient = "203.0.113.11"
      const apiFirst = await handle(new Request("http://localhost:8088/api/umba/workspaces"), apiClient)
      expect(apiFirst.status).toBe(401)
      const apiSecond = await handle(new Request("http://localhost:8088/api/umba/workspaces"), apiClient)
      expect(apiSecond.status).toBe(429)
      expect((await apiSecond.json()).error.code).toBe("RATE_LIMITED")
    } finally {
      config.authRateLimitPerMinute = previousAuth
      config.apiRateLimitPerMinute = previousApi
    }
  })
})

describe("gateway audit log", () => {
  test("redacts sensitive keys and strips query strings and control characters", () => {
    expect(sanitizeAuditPath("/api/auth/callback?code=secret&state=abc\n\u0000evil")).toBe("/api/auth/callback")
    expect(redactAuditValue({ password: "hunter2", nested: { token: "t", ok: 1 }, list: ["a"] })).toEqual({
      password: "[redacted]",
      nested: { token: "[redacted]", ok: 1 },
      list: ["a"],
    })
  })

  test("writes mode 0600 JSON lines without cookies, tokens, or query secrets", async () => {
    const dir = tempDir("umba-audit-")
    const previousPath = config.auditLogPath
    config.auditLogPath = join(dir, "audit.jsonl")
    try {
      const secret = `umba_at_${"s".repeat(40)}`
      await handle(
        new Request(`http://localhost:8088/api/auth/callback?code=super-secret-code&state=state-secret`, {
          headers: { cookie: `better-auth.session_token=${secret}`, authorization: `Bearer ${secret}` },
        }),
        "203.0.113.20",
      )
      recordAudit({
        action: "test.event",
        outcome: "success",
        method: "POST",
        path: "/test",
        detail: { password: "hunter2", email: "person@example.com" },
      })
      const path = config.auditLogPath
      expect(existsSync(path)).toBe(true)
      expect(statSync(path).mode & 0o777).toBe(0o600)
      const contents = readFileSync(path, "utf8")
      expect(contents).not.toContain("super-secret-code")
      expect(contents).not.toContain("state-secret")
      expect(contents).not.toContain(secret)
      expect(contents).not.toContain("hunter2")
      const lines = contents
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { action: string; path: string; detail?: Record<string, unknown> })
      expect(lines.some((line) => line.action === "auth_proxy/callback" && line.path === "/api/auth/callback")).toBe(
        true,
      )
      const custom = lines.find((line) => line.action === "test.event")
      expect(custom?.detail).toEqual({ password: "[redacted]", email: "person@example.com" })
    } finally {
      config.auditLogPath = previousPath
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("gateway metrics and health endpoints", () => {
  test("metrics require a token when configured and redact nothing about auth headers", async () => {
    const previousToken = config.metricsToken
    resetMetrics()
    try {
      config.metricsToken = "metrics-token-0123456789abcdef"
      const localWithout = await handle(new Request("http://localhost:8088/metrics"))
      expect(localWithout.status).toBe(401)
      const remoteWith = await handle(
        new Request("http://localhost:8088/metrics", {
          headers: { authorization: "Bearer metrics-token-0123456789abcdef" },
        }),
        "198.51.100.7",
      )
      expect(remoteWith.status).toBe(200)
      const body = await remoteWith.text()
      expect(body).toContain("umba_gateway_requests_total")
      expect(body).toContain("umba_gateway_uptime_seconds")
      expect(body).toContain("# TYPE umba_gateway_requests_total counter")

      const wrong = await handle(
        new Request("http://localhost:8088/metrics", {
          headers: { "x-metrics-token": "not-the-token-0123456789" },
        }),
      )
      expect(wrong.status).toBe(401)
    } finally {
      config.metricsToken = previousToken
      resetMetrics()
    }
  })

  test("liveness is independent of BackAI and readiness reports BackAI state", async () => {
    const previous = config.backaiRuntimeUrl
    config.backaiRuntimeUrl = "http://127.0.0.1:1"
    try {
      const live = await handle(new Request("http://localhost:8088/healthz"))
      expect(live.status).toBe(200)
      expect(await live.json()).toEqual({ status: "ok" })

      const ready = await handle(new Request("http://localhost:8088/readyz"))
      expect(ready.status).toBe(503)
      expect(await ready.json()).toEqual({ status: "degraded", backai: false })

      const health = await handle(new Request("http://localhost:8088/api/umba/health"))
      expect(health.status).toBe(503)
    } finally {
      config.backaiRuntimeUrl = previous
    }
  })
})

describe("gateway usage accounting", () => {
  test("reports gateway-observed activity and real BackAI billing meters when available", async () => {
    const tenant = `tenant-usage-${randomBytes(4).toString("hex")}`
    const { accessToken, sessionId } = desktopBearer(tenant, "better-auth.session_token=usage-cookie")
    const received: { path: string; cookie: string | null; tenant: string | null }[] = []
    const runtime = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        if (url.pathname === "/api/v1/billing/meters") {
          received.push({ path: url.pathname, cookie: req.headers.get("cookie"), tenant: url.searchParams.get("tenant") })
          return Response.json({
            meters: [{ name: "llm_tokens", quantity: 1200, cost_usd: 0.42 }],
            total_cost_usd: 0.42,
          })
        }
        return Response.json({ error: "not found" }, { status: 404 })
      },
    })
    const previous = config.backaiRuntimeUrl
    config.backaiRuntimeUrl = `http://127.0.0.1:${runtime.port}`
    try {
      recordUsageEvent({ tenantId: tenant, kind: "prompts", quantity: 2 })
      recordUsageEvent({ tenantId: tenant, workspaceId: `ws_${tenant}`, kind: "prompt_chars", quantity: 150 })
      const response = await handle(
        new Request("http://localhost:8088/api/umba/usage?days=7", {
          headers: { authorization: `Bearer ${accessToken}` },
        }),
      )
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.tenantId).toBe(tenant)
      expect(body.periodDays).toBe(7)
      expect(body.gateway.usage).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: "prompts", quantity: 2, events: 1 }),
          expect.objectContaining({ kind: "prompt_chars", quantity: 150, events: 1 }),
        ]),
      )
      expect(body.billing).toEqual({
        available: true,
        bucket: "month",
        meters: [{ name: "llm_tokens", quantity: 1200, cost_usd: 0.42 }],
        totalCostUsd: 0.42,
      })
      expect(received).toEqual([
        { path: "/api/v1/billing/meters", cookie: "better-auth.session_token=usage-cookie", tenant },
      ])
      expect(JSON.stringify(body)).not.toContain(accessToken)
    } finally {
      config.backaiRuntimeUrl = previous
      runtime.stop(true)
      db.query("DELETE FROM gateway_usage_events WHERE tenant_id = ?").run(tenant)
      db.query("DELETE FROM desktop_auth_sessions WHERE id = ?").run(sessionId)
    }
  })

  test("reports billing unavailable instead of fabricating meters when BackAI is down", async () => {
    const tenant = `tenant-usage-down-${randomBytes(4).toString("hex")}`
    const { accessToken, sessionId } = desktopBearer(tenant, "better-auth.session_token=down-cookie")
    const previous = config.backaiRuntimeUrl
    config.backaiRuntimeUrl = "http://127.0.0.1:1"
    try {
      const response = await handle(
        new Request("http://localhost:8088/api/umba/usage", {
          headers: { authorization: `Bearer ${accessToken}` },
        }),
      )
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.gateway.usage).toEqual([])
      expect(body.billing.available).toBe(false)
      expect(body.billing.reason).toContain("unavailable")
      expect(body.billing.meters).toBeUndefined()
    } finally {
      config.backaiRuntimeUrl = previous
      db.query("DELETE FROM desktop_auth_sessions WHERE id = ?").run(sessionId)
    }
  })
})

describe("gateway backup and restore", () => {
  function buildDataDir(root: string): string {
    const dataDir = join(root, "data")
    mkdirSync(join(dataDir, "workspaces", "ws_1"), { recursive: true, mode: 0o700 })
    const database = new Database(join(dataDir, "umba.sqlite"))
    database.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    database.query("INSERT INTO settings (key, value) VALUES (?, ?)").run("theme", "dark")
    database.close()
    writeFileSync(join(dataDir, "workspaces", "ws_1", "notes.txt"), "workspace content", { mode: 0o600 })
    writeFileSync(join(dataDir, ".encryption-key"), "do-not-copy", { mode: 0o600 })
    writeFileSync(join(dataDir, "audit.jsonl"), '{"action":"test"}\n', { mode: 0o600 })
    return dataDir
  }

  test("creates consistent, verified backups without encryption keys and restores safely", () => {
    const root = tempDir("umba-backup-")
    const dataDir = buildDataDir(root)
    const backupDir = join(root, "backup")
    try {
      const manifest = createGatewayBackup(dataDir, backupDir)
      expect(manifest.format).toBe("umba-gateway-backup-v1")
      expect(manifest.sqlite).toEqual({ present: true, integrity: "ok" })
      expect(manifest.files.map((file) => file.path)).not.toContain(".encryption-key")
      expect(existsSync(join(backupDir, ".encryption-key"))).toBe(false)
      expect(verifyGatewayBackup(backupDir)).toMatchObject({ ok: true, errors: [] })
      expect(statSync(backupDir).mode & 0o777).toBe(0o700)

      const restored = join(root, "restored")
      expect(restoreGatewayBackup(backupDir, restored).files).toBe(manifest.files.length)
      const db = new Database(join(restored, "umba.sqlite"), { readonly: true })
      expect(db.query<{ value: string }, []>("SELECT value FROM settings WHERE key = 'theme'").get()?.value).toBe("dark")
      db.close()
      expect(readFileSync(join(restored, "workspaces", "ws_1", "notes.txt"), "utf8")).toBe("workspace content")
      expect(existsSync(join(restored, ".encryption-key"))).toBe(false)
      expect(() => restoreGatewayBackup(backupDir, restored)).toThrow("not empty")
      expect(restoreGatewayBackup(backupDir, restored, { force: true }).restored).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("backs up a WAL-mode database after a clean shutdown removed its sidecar files", () => {
    const root = tempDir("umba-backup-wal-")
    const dataDir = join(root, "data")
    mkdirSync(dataDir, { recursive: true, mode: 0o700 })
    const dbPath = join(dataDir, "umba.sqlite")
    const seed = new Database(dbPath)
    seed.exec("PRAGMA journal_mode = WAL;")
    seed.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    seed.query("INSERT INTO settings (key, value) VALUES (?, ?)").run("theme", "dark")
    seed.exec("PRAGMA wal_checkpoint(TRUNCATE);")
    seed.close()
    for (const suffix of ["-wal", "-shm"]) {
      if (existsSync(`${dbPath}${suffix}`)) unlinkSync(`${dbPath}${suffix}`)
    }
    const backupDir = join(root, "backup")
    const restored = join(root, "restored")
    try {
      const manifest = createGatewayBackup(dataDir, backupDir)
      expect(manifest.sqlite).toEqual({ present: true, integrity: "ok" })
      expect(verifyGatewayBackup(backupDir)).toMatchObject({ ok: true, errors: [] })
      restoreGatewayBackup(backupDir, restored)
      const db = new Database(join(restored, "umba.sqlite"), { readonly: true })
      expect(db.query<{ value: string }, []>("SELECT value FROM settings WHERE key = 'theme'").get()?.value).toBe("dark")
      db.close()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("rejects tampered backups and unsafe manifests", () => {
    const root = tempDir("umba-backup-tamper-")
    const dataDir = buildDataDir(root)
    const backupDir = join(root, "backup")
    try {
      createGatewayBackup(dataDir, backupDir)
      const notes = join(backupDir, "workspaces", "ws_1", "notes.txt")
      chmodSync(notes, 0o600)
      writeFileSync(notes, "tampered content", { mode: 0o600 })
      const tampered = verifyGatewayBackup(backupDir)
      expect(tampered.ok).toBe(false)
      expect(tampered.errors.some((error) => error.includes("SHA-256 mismatch"))).toBe(true)
      expect(() => restoreGatewayBackup(backupDir, join(root, "restored"))).toThrow("Refusing to restore invalid backup")

      const manifestPath = join(backupDir, "backup-manifest.json")
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
      manifest.files.push({ path: "../escape.txt", sha256: "0".repeat(64), size: 1 })
      writeFileSync(manifestPath, JSON.stringify(manifest))
      const unsafe = verifyGatewayBackup(backupDir)
      expect(unsafe.ok).toBe(false)
      expect(unsafe.errors.some((error) => error.includes("Unsafe manifest path"))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe("gateway workspace isolation defaults", () => {
  test("user-created workspaces are isolated by tenant and slot while usage stays scoped", () => {
    const tenant = `tenant-iso-${randomBytes(4).toString("hex")}`
    const workspaceId = `ws_iso_${randomBytes(6).toString("hex")}`
    db.query(
      "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(workspaceId, tenant, "Isolation", Date.now(), nextWorkspaceSlot(), "", "")
    try {
      recordUsageEvent({ tenantId: tenant, workspaceId, kind: "prompts", quantity: 1 })
      recordUsageEvent({ tenantId: `${tenant}-other`, workspaceId, kind: "prompts", quantity: 5 })
      const rows = db
        .query<{ kind: string; quantity: number }, [string]>(
          "SELECT kind, SUM(quantity) AS quantity FROM gateway_usage_events WHERE tenant_id = ? GROUP BY kind",
        )
        .all(tenant)
      expect(rows).toEqual([{ kind: "prompts", quantity: 1 }])
    } finally {
      db.query("DELETE FROM gateway_usage_events WHERE tenant_id LIKE ?").run(`${tenant}%`)
      db.query("DELETE FROM workspaces WHERE id = ?").run(workspaceId)
    }
  })
})
