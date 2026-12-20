import { describe, expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { db, getWorkspace, insertWorkspace, migrateWorkspaceSecrets, nextWorkspaceSlot } from "../src/db"
import { buildConfig, config, isValidEncryptionKey, validateConfig } from "../src/config"
import { decryptSecret, encryptSecret, resetEncryptionKeyCache } from "../src/crypto"
import { sha256Hex } from "../src/desktop-auth"
import { handle } from "../src/server"

function base64url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

const validKey = Buffer.alloc(32, 7).toString("base64")
const otherKey = Buffer.alloc(32, 9).toString("base64")

describe("gateway configuration validation", () => {
  test("development config permits loopback HTTP without an env key", () => {
    const cfg = buildConfig({})
    expect(cfg.isProduction).toBe(false)
    expect(validateConfig(cfg, {})).toEqual([])
  })

  test("production requires HTTPS public and redirect origins plus an encryption key", () => {
    const insecure = buildConfig({
      UMBA_ENV: "production",
      UMBA_PUBLIC_URL: "http://code.example.com",
    })
    expect(insecure.isProduction).toBe(true)
    const insecureErrors = validateConfig(insecure, { UMBA_ENV: "production" })
    expect(insecureErrors).toContain("UMBA_PUBLIC_URL must use https:// in production")
    expect(insecureErrors).toContain("UMBA_PROVIDER_ENCRYPTION_KEY is required in production")

    const missingKey = buildConfig({
      NODE_ENV: "production",
      UMBA_PUBLIC_URL: "https://code.example.com",
      UMBA_DESKTOP_REDIRECT_URI: "http://code.example.com/desktop-auth/callback",
    })
    const errors = validateConfig(missingKey, {})
    expect(errors).toContain("UMBA_PROVIDER_ENCRYPTION_KEY is required in production")
    expect(errors).toContain("UMBA_DESKTOP_REDIRECT_URI must use https:// in production")

    const valid = buildConfig({
      UMBA_ENV: "production",
      UMBA_PUBLIC_URL: "https://code.example.com",
      UMBA_DESKTOP_REDIRECT_URI: "https://code.example.com/desktop-auth/callback",
      UMBA_PROVIDER_ENCRYPTION_KEY: validKey,
    })
    expect(validateConfig(valid, { UMBA_ENV: "production" })).toEqual([])
  })

  test("rejects malformed URLs, keys, credentials, paths, and numeric bounds", () => {
    const cfg = buildConfig({
      UMBA_PUBLIC_URL: "https://user:pass@code.example.com/path?x=1",
      BACKAI_RUNTIME_URL: "ftp://runtime:8080",
      UMBA_PROVIDER_ENCRYPTION_KEY: "not-a-key",
      UMBA_PORT: "0",
      UMBA_DESKTOP_ACCESS_TTL_SECONDS: "-1",
      UMBA_DESKTOP_CLIENT_ID: "",
    })
    const errors = validateConfig(cfg, {})
    expect(errors.some((message) => message.includes("UMBA_PUBLIC_URL"))).toBe(true)
    expect(errors.some((message) => message.includes("BACKAI_RUNTIME_URL"))).toBe(true)
    expect(errors.some((message) => message.includes("UMBA_PROVIDER_ENCRYPTION_KEY"))).toBe(true)
    expect(errors.some((message) => message.includes("UMBA_PORT"))).toBe(true)
    expect(errors.some((message) => message.includes("UMBA_DESKTOP_ACCESS_TTL_SECONDS"))).toBe(true)
    expect(
      validateConfig({ ...cfg, desktopClientId: "" }, {}).some((message) =>
        message.includes("UMBA_DESKTOP_CLIENT_ID"),
      ),
    ).toBe(true)
    expect(isValidEncryptionKey(validKey)).toBe(true)
    expect(isValidEncryptionKey("short")).toBe(false)
    expect(isValidEncryptionKey(Buffer.alloc(16, 1).toString("base64"))).toBe(false)
  })
})

describe("secret encryption at rest", () => {
  test("round-trips AES-256-GCM secrets and rejects tampering", () => {
    const sealed = encryptSecret("sk-phase2-test")
    const second = encryptSecret("sk-phase2-test")
    expect(sealed).not.toContain("sk-phase2-test")
    expect(sealed).not.toBe(second)
    expect(decryptSecret(sealed)).toBe("sk-phase2-test")
    expect(decryptSecret(second)).toBe("sk-phase2-test")
    const tampered = Buffer.from(sealed, "base64")
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff
    expect(() => decryptSecret(tampered.toString("base64"))).toThrow()
    const tamperedSalt = Buffer.from(sealed, "base64")
    tamperedSalt[0] = tamperedSalt[0]! ^ 0xff
    expect(() => decryptSecret(tamperedSalt.toString("base64"))).toThrow()
    expect(() => decryptSecret("short")).toThrow("too short")
  })

  test("workspace engine credentials are encrypted at rest and legacy rows migrate", () => {
    const tenant = `tenant-secret-${randomBytes(4).toString("hex")}`
    const id = `ws_secret_${randomBytes(6).toString("hex")}`
    const legacyId = `ws_legacy_${randomBytes(6).toString("hex")}`
    const legacyPassId = `ws_legacy_pass_${randomBytes(6).toString("hex")}`
    try {
      insertWorkspace({
        id,
        tenant_id: tenant,
        name: "Encrypted",
        created_at: Date.now(),
        slot: nextWorkspaceSlot(),
        engine_key: "sk-engine-plaintext-secret",
        engine_password: "engine-basic-password",
      })
      const raw = db
        .query<{ engine_key: string; engine_password: string }, [string]>(
          "SELECT engine_key, engine_password FROM workspaces WHERE id = ?",
        )
        .get(id)!
      expect(raw.engine_key.startsWith("enc:v1:")).toBe(true)
      expect(raw.engine_key).not.toContain("plaintext-secret")
      expect(raw.engine_password.startsWith("enc:v1:")).toBe(true)
      expect(raw.engine_password).not.toContain("engine-basic-password")
      const opened = getWorkspace(tenant, id)!
      expect(opened.engine_key).toBe("sk-engine-plaintext-secret")
      expect(opened.engine_password).toBe("engine-basic-password")

      db.query(
        "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(legacyId, tenant, "Legacy", Date.now(), nextWorkspaceSlot(), "legacy-engine-key", "legacy-password")
      db.query(
        "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(legacyPassId, tenant, "Legacy pass", Date.now(), nextWorkspaceSlot(), "", "legacy-only-password")
      expect(migrateWorkspaceSecrets()).toBeGreaterThanOrEqual(2)
      const migrated = db
        .query<{ engine_key: string; engine_password: string }, [string]>(
          "SELECT engine_key, engine_password FROM workspaces WHERE id = ?",
        )
        .get(legacyId)!
      expect(migrated.engine_key.startsWith("enc:v1:")).toBe(true)
      expect(migrated.engine_key).not.toContain("legacy-engine-key")
      expect(migrated.engine_password.startsWith("enc:v1:")).toBe(true)
      expect(getWorkspace(tenant, legacyId)).toMatchObject({
        engine_key: "legacy-engine-key",
        engine_password: "legacy-password",
      })
      const migratedPass = db
        .query<{ engine_key: string; engine_password: string }, [string]>(
          "SELECT engine_key, engine_password FROM workspaces WHERE id = ?",
        )
        .get(legacyPassId)!
      expect(migratedPass.engine_key).toBe("")
      expect(migratedPass.engine_password.startsWith("enc:v1:")).toBe(true)
      expect(migrateWorkspaceSecrets()).toBe(0)
    } finally {
      db.query("DELETE FROM workspaces WHERE tenant_id = ?").run(tenant)
    }
  })

  test("uses the configured key and fails closed with a different key or in production without one", () => {
    const previousKey = config.providerEncryptionKey
    const previousProduction = config.isProduction
    try {
      config.isProduction = false
      config.providerEncryptionKey = validKey
      resetEncryptionKeyCache()
      const sealed = encryptSecret("provider-secret")

      config.providerEncryptionKey = otherKey
      resetEncryptionKeyCache()
      expect(() => decryptSecret(sealed)).toThrow()

      config.providerEncryptionKey = validKey
      resetEncryptionKeyCache()
      expect(decryptSecret(sealed)).toBe("provider-secret")

      config.providerEncryptionKey = undefined
      config.isProduction = true
      resetEncryptionKeyCache()
      expect(() => encryptSecret("nope")).toThrow("required in production")
    } finally {
      config.providerEncryptionKey = previousKey
      config.isProduction = previousProduction
      resetEncryptionKeyCache()
    }
  })

  test("development fallback creates a mode 0600 key file in the private data directory", () => {
    const previousKey = config.providerEncryptionKey
    const previousProduction = config.isProduction
    try {
      config.providerEncryptionKey = undefined
      config.isProduction = false
      resetEncryptionKeyCache()
      expect(decryptSecret(encryptSecret("dev-file-secret"))).toBe("dev-file-secret")
      const keyPath = join(config.dataDir, ".encryption-key")
      const info = statSync(keyPath)
      expect(info.mode & 0o777).toBe(0o600)
      expect(isValidEncryptionKey(readFileSync(keyPath, "utf8").trim())).toBe(true)
    } finally {
      config.providerEncryptionKey = previousKey
      config.isProduction = previousProduction
      resetEncryptionKeyCache()
    }
  })
})

describe("gateway authentication hardening", () => {
  test("malformed or invalid Authorization headers never fall back to cookies", async () => {
    for (const authorization of ["Basic abc", "Bearer", "Bearer two words", "Bearer umba_at_fake"]) {
      const response = await handle(
        new Request("http://localhost:8088/api/umba/workspaces", {
          headers: { authorization, cookie: "better-auth.session_token=valid-cookie" },
        }),
      )
      expect(response.status).toBe(401)
      expect((await response.json()).error.code).toBe("INVALID_TOKEN")
    }
  })

  test("a valid desktop bearer token authenticates without calling BackAI whoami", async () => {
    const now = Date.now()
    const sessionId = `das_phase2_${randomBytes(8).toString("hex")}`
    const accessToken = `umba_at_${base64url(randomBytes(32))}`
    const workspaceId = `ws_phase2_${randomBytes(8).toString("hex")}`
    db.query(
      "INSERT INTO desktop_auth_sessions (id, tenant_id, user_id, email, name, session_enc, created_at, last_refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(sessionId, "tenant-phase2", "user-phase2", null, null, encryptSecret("cookie"), now, now)
    db.query(
      "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'access', ?, ?)",
    ).run(sha256Hex(accessToken), sessionId, now + 60_000, now)
    db.query(
      "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(workspaceId, "tenant-phase2", "Phase 2", now, nextWorkspaceSlot(), "", "")
    try {
      const response = await handle(
        new Request("http://localhost:8088/api/umba/workspaces", {
          headers: { authorization: `Bearer ${accessToken}`, cookie: "better-auth.session_token=other" },
        }),
      )
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.workspaces.map((workspace: { id: string }) => workspace.id)).toContain(workspaceId)
      expect(JSON.stringify(body)).not.toContain(accessToken)
    } finally {
      db.query("DELETE FROM workspaces WHERE id = ?").run(workspaceId)
      db.query("DELETE FROM desktop_auth_sessions WHERE id = ?").run(sessionId)
    }
  })

  test("cookie-authenticated mutations require the exact public origin", async () => {
    const runtime = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        const path = new URL(req.url).pathname
        if (path === "/api/v1/auth/whoami") {
          return Response.json({ authenticated: true, tenant_id: "tenant-csrf", user_id: "user-csrf" })
        }
        if (path === "/api/v1/me/keys" && req.method === "POST") {
          return Response.json({ value: "sk-mock-workspace-key" })
        }
        return Response.json({ error: "not found" }, { status: 404 })
      },
    })
    const previous = config.backaiRuntimeUrl
    config.backaiRuntimeUrl = `http://127.0.0.1:${runtime.port}`
    const tenant = "tenant-csrf"
    db.query("DELETE FROM workspaces WHERE tenant_id = ?").run(tenant)
    try {
      const cookie = "better-auth.session_token=valid-cookie"
      const create = (headers: Record<string, string>) =>
        handle(
          new Request("http://localhost:8088/api/umba/workspaces", {
            method: "POST",
            headers: { cookie, "content-type": "application/json", ...headers },
            body: JSON.stringify({ name: "CSRF Test" }),
          }),
        )

      const missing = await create({})
      expect(missing.status).toBe(403)
      expect((await missing.json()).error.code).toBe("ORIGIN_NOT_ALLOWED")

      const cross = await create({ origin: "https://evil.example" })
      expect(cross.status).toBe(403)
      expect((await cross.json()).error.code).toBe("ORIGIN_NOT_ALLOWED")

      const same = await create({ origin: "http://localhost:8088" })
      expect(same.status).toBe(201)
      const body = await same.json()
      expect(body.workspace.name).toBe("CSRF Test")
      expect(JSON.stringify(body)).not.toContain("sk-mock-workspace-key")
      const workspaceId = body.workspace.id as string
      const raw = db
        .query<{ engine_key: string }, [string]>("SELECT engine_key FROM workspaces WHERE id = ?")
        .get(workspaceId)!
      expect(raw.engine_key.startsWith("enc:v1:")).toBe(true)
      expect(raw.engine_key).not.toContain("sk-mock-workspace-key")

      const read = await handle(new Request("http://localhost:8088/api/umba/workspaces", { headers: { cookie } }))
      expect(read.status).toBe(200)
      expect(JSON.stringify(await read.json())).not.toContain("sk-mock-workspace-key")
    } finally {
      config.backaiRuntimeUrl = previous
      runtime.stop(true)
      db.query("DELETE FROM workspaces WHERE tenant_id = ?").run(tenant)
    }
  })

  test("BackAI outage returns a generic 503 without leaking credentials", async () => {
    const previous = config.backaiRuntimeUrl
    config.backaiRuntimeUrl = "http://127.0.0.1:1"
    try {
      const response = await handle(
        new Request("http://localhost:8088/api/umba/workspaces", {
          headers: { cookie: "better-auth.session_token=secret-cookie-value" },
        }),
      )
      expect(response.status).toBe(503)
      const body = await response.text()
      expect(JSON.parse(body).error.code).toBe("SAAS_UNAVAILABLE")
      expect(body).not.toContain("secret-cookie-value")
    } finally {
      config.backaiRuntimeUrl = previous
    }
  })

  test("desktop approve requires same-origin, valid JSON, bounded bodies and escapes callback state", async () => {
    const missingOrigin = await handle(
      new Request("http://localhost:8088/api/desktop-auth/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "st-" + "a".repeat(24) }),
      }),
    )
    expect(missingOrigin.status).toBe(403)
    expect((await missingOrigin.json()).error.code).toBe("ORIGIN_NOT_ALLOWED")

    const badJson = await handle(
      new Request("http://localhost:8088/api/desktop-auth/approve", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:8088" },
        body: "{",
      }),
    )
    expect(badJson.status).toBe(400)
    expect((await badJson.json()).error.code).toBe("INVALID_JSON")

    const tooLarge = await handle(
      new Request("http://localhost:8088/api/desktop-auth/approve", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:8088" },
        body: JSON.stringify({ state: "st-" + "a".repeat(1_100_000) }),
      }),
    )
    expect(tooLarge.status).toBe(413)
    expect((await tooLarge.json()).error.code).toBe("PAYLOAD_TOO_LARGE")

    const callback = await handle(
      new Request(
        `http://localhost:8088/desktop-auth/callback?state=${encodeURIComponent('"><script>alert(1)</script>')}`,
      ),
    )
    expect(callback.status).toBe(200)
    expect(callback.headers.get("content-security-policy")).toContain("script-src 'self'")
    const html = await callback.text()
    expect(html).toContain("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;")
    expect(html).not.toContain("<script>alert(1)</script>")

    const malformedScheme = await handle(
      new Request("http://localhost:8088/api/desktop-auth/session", {
        headers: { authorization: "Basic secret" },
      }),
    )
    expect(malformedScheme.status).toBe(401)
    expect((await malformedScheme.json()).error.code).toBe("INVALID_TOKEN")
  })

  test("desktop-auth endpoints throttle by trusted client address and ignore spoofed XFF", async () => {
    const address = `203.0.113.${Math.floor(Math.random() * 200) + 1}:${Math.floor(Math.random() * 10000)}`
    for (let index = 0; index < 240; index += 1) {
      const response = await handle(
        new Request("http://localhost:8088/api/desktop-auth/unknown", {
          headers: { "x-forwarded-for": `198.51.100.${index % 250}` },
        }),
        address,
      )
      expect(response.status).toBe(404)
    }
    const limited = await handle(
      new Request("http://localhost:8088/api/desktop-auth/unknown", {
        headers: { "x-forwarded-for": "198.51.100.250" },
      }),
      address,
    )
    expect(limited.status).toBe(429)
    expect((await limited.json()).error.code).toBe("RATE_LIMITED")
  })
})

describe("gateway auth proxy hardening", () => {
  test("derives forwarding headers from config, rejects cross-origin requests and caps bodies", async () => {
    let capturedHeaders: Record<string, string> | null = null
    let capturedBody: unknown = null
    const upstream = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        capturedHeaders = Object.fromEntries(req.headers.entries())
        capturedBody = await req.json()
        return new Response(JSON.stringify({ ok: true }), {
          headers: {
            "content-type": "application/json",
            "set-cookie": "better-auth.session_token=abc; HttpOnly; Secure; SameSite=Lax",
          },
        })
      },
    })
    const previous = config.backaiCustomerAppUrl
    config.backaiCustomerAppUrl = `http://127.0.0.1:${upstream.port}`
    try {
      const response = await handle(
        new Request("http://localhost:8088/api/auth/sign-in/email", {
          method: "POST",
          headers: {
            origin: "http://localhost:8088",
            "content-type": "application/json",
            "x-forwarded-host": "evil.example",
            "x-forwarded-for": "6.6.6.6",
          },
          body: JSON.stringify({ email: "ada@example.com" }),
        }),
        "10.0.0.5",
      )
      expect(response.status).toBe(200)
      expect(response.headers.get("cache-control")).toBe("no-store")
      expect(response.headers.get("set-cookie")).toContain("better-auth.session_token=abc")
      expect(capturedHeaders).not.toBeNull()
      expect(capturedHeaders!["x-forwarded-host"]).toBe("localhost:8088")
      expect(capturedHeaders!["x-forwarded-proto"]).toBe("http")
      expect(capturedHeaders!["x-forwarded-for"]).toBe("10.0.0.5")
      expect(capturedBody).toEqual({ email: "ada@example.com" })
      expect(capturedHeaders!["origin"]).toBe("http://localhost:8088")

      capturedHeaders = null
      const missingOrigin = await handle(
        new Request("http://localhost:8088/api/auth/sign-in/email", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        }),
      )
      expect(missingOrigin.status).toBe(403)
      expect((await missingOrigin.json()).error.code).toBe("ORIGIN_NOT_ALLOWED")
      expect(capturedHeaders).toBeNull()

      const crossOrigin = await handle(
        new Request("http://localhost:8088/api/auth/sign-in/email", {
          method: "POST",
          headers: { origin: "https://evil.example", "content-type": "application/json" },
          body: "{}",
        }),
      )
      expect(crossOrigin.status).toBe(403)
      expect((await crossOrigin.json()).error.code).toBe("ORIGIN_NOT_ALLOWED")
      expect(capturedHeaders).toBeNull()

      const tooLarge = await handle(
        new Request("http://localhost:8088/api/auth/sign-in/email", {
          method: "POST",
          headers: { origin: "http://localhost:8088", "content-type": "application/json" },
          body: JSON.stringify({ padding: "a".repeat(1_100_000) }),
        }),
      )
      expect(tooLarge.status).toBe(413)
      expect(capturedHeaders).toBeNull()
    } finally {
      config.backaiCustomerAppUrl = previous
      upstream.stop(true)
    }
  })

  test("maps upstream auth proxy failures to 503", async () => {
    const previous = config.backaiCustomerAppUrl
    config.backaiCustomerAppUrl = "http://127.0.0.1:1"
    try {
      const response = await handle(
        new Request("http://localhost:8088/api/auth/get-session"),
      )
      expect(response.status).toBe(503)
      expect((await response.json()).error.code).toBe("SAAS_UNAVAILABLE")
    } finally {
      config.backaiCustomerAppUrl = previous
    }
  })
})
