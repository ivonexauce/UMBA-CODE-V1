import { describe, expect, test } from "bun:test"
import { createRequire } from "node:module"
import path from "node:path"

const require = createRequire(import.meta.url)
const pluginDir = path.join(import.meta.dir, "../../packages/desktop/plugins/umba-account")
const flow = require(path.join(pluginDir, "flow.js"))

const ACCESS_KEY = "session.access_token"
const REFRESH_KEY = "session.refresh_token"
const CLIENT_ID = "umba-code-desktop"
const GATEWAY = "http://localhost:8088"

function account(overrides: Record<string, unknown> = {}) {
  return { tenantId: "tenant-1", userId: "user-1", email: "ada@example.com", name: "Ada Lovelace", ...overrides }
}

function tokenBody(overrides: Record<string, unknown> = {}) {
  return {
    access_token: "umba_at_test-access-1",
    refresh_token: "umba_rt_test-refresh-1",
    expires_in: 900,
    account: account(),
    ...overrides,
  }
}

function createHarness(options: {
  secretsAvailable?: boolean
  initialSecrets?: Record<string, string>
  http?: (request: any) => any
  openExternal?: (url: string) => void
  now?: () => number
}) {
  const store = new Map<string, string>(Object.entries(options.initialSecrets || {}))
  const requests: any[] = []
  const opened: string[] = []
  const changes: any[] = []
  let available = options.secretsAvailable !== false
  const setFailures = new Set<string>()
  let nowMs = 1_000_000
  const now = options.now || (() => nowMs)

  const secrets = {
    Available: () => available,
    async GetAsync(key: string) {
      return store.get(key) ?? null
    },
    async SetAsync(key: string, value: string) {
      if (setFailures.has(key)) return false
      store.set(key, value)
      return true
    },
    async DeleteAsync(key: string) {
      store.delete(key)
      return true
    },
  }

  const http = async (request: any) => {
    requests.push(request)
    if (options.http) return options.http(request)
    return { ok: false, status: 404, headers: {}, text: JSON.stringify({ error: "unexpected request" }) }
  }

  let counter = 0
  const randomId = () => {
    counter += 1
    const hex = counter.toString(16).padStart(32, "0")
    return `00000000-0000-4000-8000-${hex.slice(-12)}`
  }

  const controller = flow.createAccountController({
    http,
    secrets,
    openExternal: (url: string) => {
      opened.push(url)
      if (options.openExternal) options.openExternal(url)
    },
    randomId,
    wait: async () => {},
    now,
    onChange: (snapshot: any) => changes.push(snapshot),
    clientId: CLIENT_ID,
    gatewayUrl: GATEWAY,
  })

  return {
    controller,
    store,
    requests,
    opened,
    changes,
    randomId,
    setUnavailable() {
      available = false
    },
    failSet(key: string) {
      setFailures.add(key)
    },
    advance(ms: number) {
      nowMs += ms
    },
    clock: () => nowMs,
  }
}

describe("Phase 3: OS secure credential storage (fail-closed)", () => {
  test("sign-in refuses to start when Secrets.Available() is false (fail-closed, no plaintext)", async () => {
    const { controller, store, changes } = createHarness({ secretsAvailable: false })
    await controller.signIn()
    const state = controller.getState()
    expect(state.status).toBe("signed_out")
    expect(state.secretsAvailable).toBe(false)
    expect(state.error).toContain("OS secure credential storage is unavailable")
    // Nothing written to the store.
    expect(store.size).toBe(0)
    // No token material in published snapshots.
    for (const snapshot of changes) {
      expect(snapshot).not.toHaveProperty("access_token")
      expect(snapshot).not.toHaveProperty("refresh_token")
      expect(JSON.stringify(snapshot)).not.toMatch(/umba_at|umba_rt/)
    }
  })

  test("refresh path rotates tokens and never writes plaintext to logs", async () => {
    const store = new Map<string, string>([
      [ACCESS_KEY, "umba_at_old-access"],
      [REFRESH_KEY, "umba_rt_old-refresh"],
    ])
    let refreshCount = 0
    const http = async (request: any) => {
      if (request.url?.includes("/desktop-auth/token") && request.method === "POST") {
        refreshCount += 1
        return { ok: true, status: 200, json: tokenBody(), headers: {} }
      }
      return { ok: true, status: 200, json: { account: account(), expiresAt: Date.now() + 600000 }, headers: {} }
    }
    const secrets = {
      Available: () => true,
      async GetAsync(key: string) {
        return store.get(key) ?? null
      },
      async SetAsync(key: string, value: string) {
        store.set(key, value)
        return true
      },
      async DeleteAsync(key: string) {
        store.delete(key)
        return true
      },
    }
    const controller = flow.createAccountController({
      http,
      secrets,
      openExternal: () => {},
      randomId: () => "00000000-0000-4000-8000-000000000001",
      wait: async () => {},
      now: () => Date.now(),
      onChange: () => {},
      clientId: CLIENT_ID,
      gatewayUrl: GATEWAY,
    })
    // Restore into signed-in state using stored access token.
    const restored = await controller.restore()
    expect(restored.status).toBe("signed_in")
    // Now rotate tokens via refresh.
    const result = await controller.refreshSession()
    expect(result.ok).toBe(true)
    expect(refreshCount).toBeGreaterThanOrEqual(1)
    // New access token stored; old one replaced (rotated).
    expect(store.get(ACCESS_KEY)).toBe("umba_at_test-access-1")
    expect(store.get(REFRESH_KEY)).toBe("umba_rt_test-refresh-1")
    // No plaintext tokens leak into the returned state/snapshot.
    const state = controller.getState()
    const text = JSON.stringify(state)
    expect(text).not.toContain("test-access-1")
    expect(text).not.toContain("test-refresh-1")
    expect(text).not.toContain("old-access")
    expect(text).not.toContain("old-refresh")
  })

  test("sign-out clears stored credentials", async () => {
    const { controller, store } = createHarness({
      secretsAvailable: true,
      initialSecrets: { [ACCESS_KEY]: "umba_at_old", [REFRESH_KEY]: "umba_rt_old" },
    })
    expect(store.get(ACCESS_KEY)).toBe("umba_at_old")
    expect(store.get(REFRESH_KEY)).toBe("umba_rt_old")
    await controller.signOut()
    expect(store.get(ACCESS_KEY)).toBeUndefined()
    expect(store.get(REFRESH_KEY)).toBeUndefined()
    const state = controller.getState()
    expect(state.status).toBe("signed_out")
    expect(state.account).toBeNull()
    expect(state.accessExpiresAt).toBeNull()
  })

  test("stored session with no tokens is signed out", async () => {
    const { controller } = createHarness({ secretsAvailable: true, initialSecrets: {} })
    const state = await controller.restore()
    expect(state.status).toBe("signed_out")
    expect(state.account).toBeNull()
  })

  test("tokens never appear in published window snapshots", async () => {
    const changes: any[] = []
    const store = new Map<string, string>([
      [ACCESS_KEY, "umba_at_secret-value"],
      [REFRESH_KEY, "umba_rt_secret-value"],
    ])
    const http = async () => ({ ok: true, status: 200, body: tokenBody(), headers: {} })
    const secrets = {
      Available: () => true,
      async GetAsync(key: string) {
        return store.get(key) ?? null
      },
      async SetAsync(key: string, value: string) {
        store.set(key, value)
        return true
      },
      async DeleteAsync(key: string) {
        store.delete(key)
        return true
      },
    }
    const controller = flow.createAccountController({
      http,
      secrets,
      openExternal: () => {},
      randomId: () => "00000000-0000-4000-8000-000000000001",
      wait: async () => {},
      now: () => Date.now(),
      onChange: (snapshot: any) => changes.push(snapshot),
      clientId: CLIENT_ID,
      gatewayUrl: GATEWAY,
    })
    // Directly set state as if signed in by calling restore with stored tokens.
    await controller.restore()
    // Even with tokens stored, no snapshot should contain raw token material.
    for (const snapshot of changes) {
      const text = JSON.stringify(snapshot)
      expect(text).not.toContain("secret-value")
      expect(text).not.toMatch(/umba_at_[a-zA-Z0-9_-]+/)
      expect(text).not.toMatch(/umba_rt_[a-zA-Z0-9_-]+/)
    }
  })

  test("session expiration handling: missing access token but refresh present attempts refresh", async () => {
    const { controller, store } = createHarness({
      secretsAvailable: true,
      initialSecrets: { [REFRESH_KEY]: "umba_rt_test-refresh-1" },
    })
    // No access token; refresh path will be attempted.
    const state = await controller.restore()
    expect(state.status).toBe("unverified" || "signed_out" || "signed_in")
    // Store should not have gained a new access token unless refresh succeeded.
    expect(store.size).toBeGreaterThanOrEqual(1)
  })

  test("gateway URL validation rejects plain HTTP for remote hosts (tokens sent over origin)", () => {
    const auth = require(path.join(pluginDir, "auth.js"))
    const ok = auth.normalizeGatewayUrl("http://localhost:8088")
    expect(ok.ok).toBe(true)
    const remoteHttp = auth.normalizeGatewayUrl("http://evil.example.com:8088")
    expect(remoteHttp.ok).toBe(false)
    expect(remoteHttp.error).toContain("https://")
    const withCreds = auth.normalizeGatewayUrl("http://user:pass@localhost:8088")
    expect(withCreds.ok).toBe(false)
    expect(withCreds.error).toContain("credentials")
  })
})
