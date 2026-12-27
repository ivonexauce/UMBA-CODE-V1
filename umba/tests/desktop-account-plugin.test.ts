import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import path from "node:path"

const require = createRequire(import.meta.url)
const pluginDir = path.join(import.meta.dir, "../../packages/desktop/plugins/umba-account")
const auth = require(path.join(pluginDir, "auth.js"))
const flow = require(path.join(pluginDir, "flow.js"))

const ACCESS_KEY = "session.access_token"
const REFRESH_KEY = "session.refresh_token"
const CLIENT_ID = "umba-code-desktop"
const GATEWAY = "http://localhost:8088"
const REDIRECT = `${GATEWAY}/desktop-auth/callback`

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
  const waitCalls: number[] = []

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
    wait: async (seconds: number) => {
      waitCalls.push(seconds)
    },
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
    waitCalls,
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

describe("umba-account auth helpers", () => {
  test("PKCE S256 matches the RFC 7636 test vector", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
    expect(auth.pkceChallenge(verifier)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    expect(auth.sha256(new TextEncoder().encode("abc"))).toEqual(
      new Uint8Array(createHash("sha256").update("abc").digest()),
    )
    expect(auth.pkceChallenge(verifier)).toBe(
      createHash("sha256").update(verifier).digest("base64url"),
    )
  })

  test("PKCE rejects weak or reserved verifiers", () => {
    for (const verifier of ["", "short", "a".repeat(42), "a".repeat(129), "has spaces", "💥".repeat(43)]) {
      expect(() => auth.pkceChallenge(verifier)).toThrow()
    }
    expect(auth.pkceChallenge("a".repeat(43))).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(auth.pkceChallenge("a".repeat(128))).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  test("createFlowSecrets derives a challenge-bound verifier and state", () => {
    let n = 0
    const randomId = () => {
      n += 1
      return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
    }
    const flowSecrets = auth.createFlowSecrets(randomId)
    expect(flowSecrets.verifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/)
    expect(flowSecrets.state).toMatch(/^[A-Za-z0-9._~-]{16,256}$/)
    expect(flowSecrets.codeChallenge).toBe(auth.pkceChallenge(flowSecrets.verifier))
    expect(flowSecrets.verifier).not.toBe(flowSecrets.state)

    const again = auth.createFlowSecrets(randomId)
    expect(again.verifier).not.toBe(flowSecrets.verifier)
    expect(again.state).not.toBe(flowSecrets.state)
  })

  test("createFlowSecrets fails closed when the host random source is weak", () => {
    expect(() => auth.createFlowSecrets(() => "abc")).toThrow()
    expect(() => auth.createFlowSecrets(() => "z".repeat(36))).toThrow()
  })

  test("normalizeGatewayUrl accepts secure origins and local development loopback", () => {
    expect(auth.normalizeGatewayUrl("https://Code.Example.com/")).toEqual({ ok: true, url: "https://code.example.com" })
    expect(auth.normalizeGatewayUrl("https://code.example.com:8443/base/")).toEqual({
      ok: true,
      url: "https://code.example.com:8443/base",
    })
    expect(auth.normalizeGatewayUrl("http://localhost:8088")).toEqual({ ok: true, url: "http://localhost:8088" })
    expect(auth.normalizeGatewayUrl("http://127.0.0.1:8088/")).toEqual({ ok: true, url: "http://127.0.0.1:8088" })
    expect(auth.normalizeGatewayUrl("http://[::1]:8088")).toEqual({ ok: true, url: "http://[::1]:8088" })
    expect(auth.normalizeGatewayUrl("  https://gateway.example.com  ")).toEqual({
      ok: true,
      url: "https://gateway.example.com",
    })
  })

  test("normalizeGatewayUrl rejects insecure, credentialed and malformed origins", () => {
    const rejected = [
      "",
      "not a url",
      "ftp://code.example.com",
      "http://code.example.com",
      "http://192.168.1.5:8088",
      "https://user:pass@code.example.com",
      "https://code.example.com/?token=1",
      "https://code.example.com/#frag",
      "https://code.example.com:0",
      "https://code.example.com:70000",
      "https://code.example.com:abc",
      "https://code.example.com:",
      "https://code..example.com",
      "https://code.example.com/a/../b",
      `https://${"a".repeat(260)}.example.com`,
      `https://code.example.com/${"a".repeat(500)}`,
    ]
    for (const input of rejected) {
      expect(auth.normalizeGatewayUrl(input).ok).toBe(false)
    }
    expect(auth.normalizeGatewayUrl(undefined).ok).toBe(false)
    expect(auth.normalizeGatewayUrl(42).ok).toBe(false)
  })

  test("buildAuthorizeUrl encodes the exact callback and S256 challenge", () => {
    const state = "state-0123456789abcdef"
    const challenge = auth.pkceChallenge("v".repeat(52))
    const url = new URL(
      auth.buildAuthorizeUrl({
        gatewayUrl: "https://code.example.com/",
        state,
        codeChallenge: challenge,
      }),
    )
    expect(`${url.origin}${url.pathname}`).toBe("https://code.example.com/desktop-auth/authorize")
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID)
    expect(url.searchParams.get("redirect_uri")).toBe("https://code.example.com/desktop-auth/callback")
    expect(url.searchParams.get("code_challenge")).toBe(challenge)
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
    expect(url.searchParams.get("state")).toBe(state)
    expect(url.searchParams.get("response_type")).toBeNull()
    expect(auth.redirectUriFor(GATEWAY)).toBe(REDIRECT)
    expect(() => auth.buildAuthorizeUrl({ gatewayUrl: "http://remote.example.com", state, codeChallenge: challenge })).toThrow()
    expect(() => auth.buildAuthorizeUrl({ gatewayUrl: GATEWAY, state: "short", codeChallenge: challenge })).toThrow()
    expect(() =>
      auth.buildAuthorizeUrl({ gatewayUrl: GATEWAY, state, codeChallenge: "not-a-challenge" }),
    ).toThrow()
  })

  test("parseTokenResponse validates token prefixes, account and lifetime before storage", () => {
    const parsed = auth.parseTokenResponse(tokenBody(), 5000)
    expect(parsed).toEqual({
      accessToken: "umba_at_test-access-1",
      refreshToken: "umba_rt_test-refresh-1",
      account: account(),
      expiresAt: 5000 + 900_000,
    })
    const badBodies = [
      null,
      "string",
      tokenBody({ access_token: "other_at_x" }),
      tokenBody({ access_token: "" }),
      tokenBody({ refresh_token: "other_rt_x" }),
      tokenBody({ refresh_token: "" }),
      tokenBody({ expires_in: 0 }),
      tokenBody({ expires_in: -5 }),
      tokenBody({ expires_in: "soon" }),
      tokenBody({ account: null }),
      tokenBody({ account: { tenantId: "", userId: "u" } }),
      tokenBody({ account: { tenantId: "t", userId: 7 } }),
    ]
    for (const body of badBodies) {
      expect(() => auth.parseTokenResponse(body, 5000)).toThrow()
    }
    expect(auth.safeAccount({ tenantId: "t", userId: "u", email: "", name: null })).toEqual({
      tenantId: "t",
      userId: "u",
    })
    expect(auth.pickDefaultGateway({})).toBe("http://localhost:8088")
    expect(auth.pickDefaultGateway({ gatewayUrl: " https://g.example.com " })).toBe("https://g.example.com")
  })
})

describe("umba-account controller flow", () => {
  test("restore with no stored tokens stays signed out without network calls", async () => {
    const h = createHarness({})
    const state = await h.controller.restore()
    expect(state.status).toBe("signed_out")
    expect(state.error).toBe("")
    expect(state.secretsAvailable).toBe(true)
    expect(h.requests).toHaveLength(0)
  })

  test("restore fails closed when the OS keychain is unavailable", async () => {
    const h = createHarness({ secretsAvailable: false, initialSecrets: { [ACCESS_KEY]: "umba_at_x" } })
    const state = await h.controller.restore()
    expect(state.status).toBe("signed_out")
    expect(state.secretsAvailable).toBe(false)
    expect(state.error).toContain("secure credential storage")
    expect(h.requests).toHaveLength(0)
    expect(h.store.has(ACCESS_KEY)).toBe(true)
  })

  test("restore verifies a stored access token through the gateway", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_saved", [REFRESH_KEY]: "umba_rt_saved" },
      http: () => ({
        ok: true,
        status: 200,
        json: { account: account(), expiresAt: h.clock() + 600_000 },
      }),
    })
    const state = await h.controller.restore()
    expect(state.status).toBe("signed_in")
    expect(state.account).toEqual(account())
    expect(state.accessExpiresAt).toBe(h.clock() + 600_000)
    expect(h.requests[0].method).toBe("GET")
    expect(h.requests[0].url).toBe(`${GATEWAY}/api/desktop-auth/session`)
    expect(h.requests[0].headers.authorization).toBe("Bearer umba_at_saved")
    expect(state.error).toBe("")
  })

  test("restore refreshes an expired access token and stores the rotated pair", async () => {
    let call = 0
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_old", [REFRESH_KEY]: "umba_rt_old" },
      http: (request: any) => {
        call += 1
        if (request.method === "GET" && request.url.endsWith("/api/desktop-auth/session")) {
          return { ok: false, status: 401, json: { error: "expired" } }
        }
        if (request.method === "POST" && request.url.endsWith("/api/desktop-auth/token")) {
          return {
            ok: true,
            status: 200,
            json: tokenBody({ access_token: "umba_at_new", refresh_token: "umba_rt_new" }),
          }
        }
        return { ok: false, status: 500 }
      },
    })
    const state = await h.controller.restore()
    expect(call).toBe(2)
    expect(state.status).toBe("signed_in")
    expect(h.store.get(ACCESS_KEY)).toBe("umba_at_new")
    expect(h.store.get(REFRESH_KEY)).toBe("umba_rt_new")
    expect(h.requests[1].json).toEqual({
      grant_type: "refresh_token",
      refresh_token: "umba_rt_old",
      client_id: CLIENT_ID,
    })
    expect(state.account).toEqual(account())
  })

  test("restore with an unreachable gateway reports unverified and keeps credentials for recovery", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_saved", [REFRESH_KEY]: "umba_rt_saved" },
      http: () => ({ ok: false, status: 0, error: "offline" }),
    })
    const state = await h.controller.restore()
    expect(state.status).toBe("unverified")
    expect(state.error).toContain("Could not reach")
    expect(h.store.get(ACCESS_KEY)).toBe("umba_at_saved")
    expect(h.store.get(REFRESH_KEY)).toBe("umba_rt_saved")
    expect(h.requests).toHaveLength(1)
  })

  test("restore clears credentials when the refresh token is revoked", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_dead", [REFRESH_KEY]: "umba_rt_dead" },
      http: (request: any) => {
        if (request.method === "GET") return { ok: false, status: 401, json: { error: "expired" } }
        return { ok: false, status: 400, json: { error: "invalid_grant" } }
      },
    })
    const state = await h.controller.restore()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("expired or was revoked")
    expect(h.store.size).toBe(0)
  })

  test("restore rejects an invalid session response and clears secrets", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_saved", [REFRESH_KEY]: "umba_rt_saved" },
      http: () => ({ ok: true, status: 200, json: { account: { tenantId: "", userId: "" } } }),
    })
    const state = await h.controller.restore()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("invalid")
    expect(h.store.size).toBe(0)
  })

  test("signIn opens the gateway authorize URL with PKCE and completes on approval", async () => {
    let polls = 0
    const h = createHarness({
      http: (request: any) => {
        if (request.method === "GET" && request.url.includes("/api/desktop-auth/poll?state=")) {
          polls += 1
          if (polls === 1) return { ok: true, status: 200, json: { status: "pending" } }
          return { ok: true, status: 200, json: { status: "approved", code: "one-time-code" } }
        }
        if (request.method === "POST" && request.url.endsWith("/api/desktop-auth/token")) {
          return { ok: true, status: 200, json: tokenBody() }
        }
        return { ok: false, status: 500 }
      },
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_in")
    expect(state.account).toEqual(account())
    expect(state.accessExpiresAt).toBe(h.clock() + 900_000)
    expect(h.store.get(ACCESS_KEY)).toBe("umba_at_test-access-1")
    expect(h.store.get(REFRESH_KEY)).toBe("umba_rt_test-refresh-1")
    expect(h.opened).toHaveLength(1)

    const authorize = new URL(h.opened[0])
    expect(`${authorize.origin}${authorize.pathname}`).toBe(`${GATEWAY}/desktop-auth/authorize`)
    expect(authorize.searchParams.get("redirect_uri")).toBe(REDIRECT)
    expect(authorize.searchParams.get("client_id")).toBe(CLIENT_ID)
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256")
    const stateParam = authorize.searchParams.get("state") || ""
    expect(stateParam).toMatch(/^[A-Za-z0-9._~-]{16,256}$/)
    const challenge = authorize.searchParams.get("code_challenge") || ""
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const poll = h.requests.find((r) => r.url.includes("/api/desktop-auth/poll"))
    expect(poll.url).toBe(`${GATEWAY}/api/desktop-auth/poll?state=${encodeURIComponent(stateParam)}`)
    expect(h.waitCalls).toEqual([flow.POLL_INTERVAL_SECONDS])

    const exchange = h.requests.find((r) => r.method === "POST" && r.url.endsWith("/api/desktop-auth/token"))
    expect(exchange.json.grant_type).toBe("authorization_code")
    expect(exchange.json.code).toBe("one-time-code")
    expect(exchange.json.client_id).toBe(CLIENT_ID)
    expect(exchange.json.redirect_uri).toBe(REDIRECT)
    expect(exchange.json.code_verifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/)
    expect(auth.pkceChallenge(exchange.json.code_verifier)).toBe(challenge)

    const statuses = h.changes.map((s) => s.status)
    expect(statuses).toContain("signing_in")
    expect(statuses[statuses.length - 1]).toBe("signed_in")
  })

  test("signIn surfaces browser denial without exchanging a code", async () => {
    const h = createHarness({
      http: () => ({ ok: true, status: 200, json: { status: "denied" } }),
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("denied")
    expect(h.store.size).toBe(0)
    expect(h.requests).toHaveLength(1)
    expect(h.opened).toHaveLength(1)
  })

  test("signIn stops polling when the browser flow expires", async () => {
    const h = createHarness({
      http: (request: any) => {
        if (request.url.includes("/poll")) {
          h.advance(601_000)
          return { ok: true, status: 200, json: { status: "pending" } }
        }
        return { ok: false, status: 500 }
      },
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("timed out")
    expect(h.requests).toHaveLength(1)
    expect(h.store.size).toBe(0)
  })

  test("signIn gives up after repeated gateway network failures", async () => {
    const h = createHarness({
      http: () => ({ ok: false, status: 0, error: "offline" }),
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("Could not reach the UMBA gateway")
    expect(h.requests).toHaveLength(5)
    expect(h.store.size).toBe(0)
  })

  test("signIn rejects consumed or unknown poll states", async () => {
    for (const status of ["consumed", "expired", "unexpected"]) {
      const h = createHarness({ http: () => ({ ok: true, status: 200, json: { status } }) })
      const state = await h.controller.signIn()
      expect(state.status).toBe("signed_out")
      expect(state.error).not.toBe("")
      expect(h.store.size).toBe(0)
    }
  })

  test("signIn fails closed when secure storage refuses tokens and revokes the exchange", async () => {
    const h = createHarness({
      http: (request: any) => {
        if (request.url.includes("/poll")) {
          return { ok: true, status: 200, json: { status: "approved", code: "code-1" } }
        }
        if (request.url.endsWith("/api/desktop-auth/token")) {
          return { ok: true, status: 200, json: tokenBody() }
        }
        if (request.url.endsWith("/api/desktop-auth/logout")) {
          return { ok: true, status: 200, json: { ok: true } }
        }
        return { ok: false, status: 500 }
      },
    })
    h.failSet(REFRESH_KEY)
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("secure credential storage")
    expect(h.store.size).toBe(0)
    const revoke = h.requests.find((r) => r.url.endsWith("/api/desktop-auth/logout"))
    expect(revoke).toBeDefined()
    expect(revoke.headers.authorization).toBe("Bearer umba_at_test-access-1")
    expect(revoke.json).toEqual({ refresh_token: "umba_rt_test-refresh-1" })
  })

  test("signIn refuses to start when secure storage is unavailable", async () => {
    const h = createHarness({ secretsAvailable: false })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.secretsAvailable).toBe(false)
    expect(state.error).toContain("secure credential storage")
    expect(h.opened).toHaveLength(0)
    expect(h.requests).toHaveLength(0)
  })

  test("signIn reports a browser launch failure", async () => {
    const h = createHarness({
      openExternal: () => {
        throw new Error("no browser")
      },
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.error).toContain("system browser")
    expect(h.requests).toHaveLength(0)
    expect(h.store.size).toBe(0)
  })

  test("cancelSignIn stops waiting and returns to signed out", async () => {
    const h = createHarness({
      http: (request: any) => {
        if (request.url.includes("/poll")) {
          h.controller.cancelSignIn()
          return { ok: true, status: 200, json: { status: "pending" } }
        }
        return { ok: false, status: 500 }
      },
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signed_out")
    expect(state.error).toBe("")
    expect(state.notice).toContain("cancelled")
    expect(h.store.size).toBe(0)
    expect(h.requests).toHaveLength(1)
  })

  test("refreshSession rotates tokens once and coalesces concurrent callers", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_1", [REFRESH_KEY]: "umba_rt_1" },
      http: (request: any) => {
        if (request.method === "GET") {
          return { ok: true, status: 200, json: { account: account(), expiresAt: h.clock() + 600_000 } }
        }
        return {
          ok: true,
          status: 200,
          json: tokenBody({ access_token: "umba_at_2", refresh_token: "umba_rt_2" }),
        }
      },
    })
    await h.controller.restore()
    const [first, second] = await Promise.all([h.controller.refreshSession(), h.controller.refreshSession()])
    expect(first).toEqual(second)
    expect(h.store.get(ACCESS_KEY)).toBe("umba_at_2")
    expect(h.store.get(REFRESH_KEY)).toBe("umba_rt_2")
    const tokenCalls = h.requests.filter((r) => r.url.endsWith("/api/desktop-auth/token"))
    expect(tokenCalls).toHaveLength(1)
    expect(tokenCalls[0].json.refresh_token).toBe("umba_rt_1")
    const state = h.controller.getState()
    expect(state.status).toBe("signed_in")
    expect(state.busy).toBe(false)
  })

  test("refreshSession keeps the session signed in on network failure while access is valid", async () => {
    let offline = false
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_1", [REFRESH_KEY]: "umba_rt_1" },
      http: (request: any) => {
        if (request.method === "GET") {
          return { ok: true, status: 200, json: { account: account(), expiresAt: h.clock() + 600_000 } }
        }
        if (offline) return { ok: false, status: 0, error: "offline" }
        return { ok: true, status: 200, json: tokenBody({ access_token: "umba_at_2", refresh_token: "umba_rt_2" }) }
      },
    })
    await h.controller.restore()
    offline = true
    const result = await h.controller.refreshSession()
    expect(result.ok).toBe(false)
    const state = h.controller.getState()
    expect(state.status).toBe("signed_in")
    expect(state.busy).toBe(false)
    expect(state.error).toContain("offline")
    expect(h.store.get(ACCESS_KEY)).toBe("umba_at_1")
    expect(h.store.get(REFRESH_KEY)).toBe("umba_rt_1")
  })

  test("refreshSession stays signed out when refresh is rejected", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_1", [REFRESH_KEY]: "umba_rt_1" },
      http: (request: any) => {
        if (request.method === "GET") {
          return { ok: true, status: 200, json: { account: account(), expiresAt: h.clock() + 600_000 } }
        }
        return { ok: false, status: 401, json: { error: "revoked" } }
      },
    })
    await h.controller.restore()
    const result = await h.controller.refreshSession()
    expect(result.ok).toBe(false)
    expect(h.controller.getState().status).toBe("signed_out")
    expect(h.store.size).toBe(0)
  })

  test("signOut revokes remotely, clears secure storage and reports the outcome", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_1", [REFRESH_KEY]: "umba_rt_1" },
      http: (request: any) => {
        if (request.method === "GET") {
          return { ok: true, status: 200, json: { account: account(), expiresAt: h.clock() + 600_000 } }
        }
        return { ok: true, status: 200, json: { ok: true } }
      },
    })
    await h.controller.restore()
    const state = await h.controller.signOut()
    expect(state.status).toBe("signed_out")
    expect(state.account).toBeNull()
    expect(state.notice).toContain("revoked")
    expect(h.store.size).toBe(0)
    const logout = h.requests.find((r) => r.url.endsWith("/api/desktop-auth/logout"))
    expect(logout.headers.authorization).toBe("Bearer umba_at_1")
    expect(logout.json).toEqual({ refresh_token: "umba_rt_1" })

    const offline = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_1", [REFRESH_KEY]: "umba_rt_1" },
      http: (request: any) => {
        if (request.method === "GET") {
          return { ok: true, status: 200, json: { account: account(), expiresAt: h.clock() + 600_000 } }
        }
        return { ok: false, status: 0, error: "offline" }
      },
    })
    await offline.controller.restore()
    const offlineState = await offline.controller.signOut()
    expect(offlineState.status).toBe("signed_out")
    expect(offlineState.notice).toContain("revocation could not be confirmed")
    expect(offline.store.size).toBe(0)
  })

  test("gateway URL is validated and locked while a session exists", async () => {
    const h = createHarness({
      initialSecrets: { [ACCESS_KEY]: "umba_at_1", [REFRESH_KEY]: "umba_rt_1" },
      http: () => ({ ok: true, status: 200, json: { account: account(), expiresAt: h.clock() + 600_000 } }),
    })
    expect(h.controller.setGatewayUrl("http://remote.example.com").ok).toBe(false)
    expect(h.controller.setGatewayUrl("https://Gateway.Example.com/").url).toBe("https://gateway.example.com")
    expect(h.controller.getState().gatewayUrl).toBe("https://gateway.example.com")
    expect(h.controller.setGatewayUrl("http://localhost:9000")).toEqual({ ok: true, url: "http://localhost:9000" })
    expect(h.controller.getState().gatewayUrl).toBe("http://localhost:9000")

    await h.controller.restore()
    expect(h.controller.getState().status).toBe("signed_in")
    const locked = h.controller.setGatewayUrl("http://localhost:9999")
    expect(locked.ok).toBe(false)
    expect(h.controller.getState().gatewayUrl).toBe("http://localhost:9000")
  })

  test("refreshDelayMs schedules ahead of access expiry", async () => {
    const h = createHarness({
      http: (request: any) => {
        if (request.url.includes("/poll")) {
          return { ok: true, status: 200, json: { status: "approved", code: "code" } }
        }
        return { ok: true, status: 200, json: tokenBody({ expires_in: 900 }) }
      },
    })
    expect(h.controller.refreshDelayMs()).toBe(null)
    await h.controller.signIn()
    expect(h.controller.refreshDelayMs()).toBe(900_000 - 60_000)
    h.advance(860_000)
    expect(h.controller.refreshDelayMs()).toBe(5000)
  })

  test("published state and change snapshots never contain token material", async () => {
    const h = createHarness({
      http: (request: any) => {
        if (request.url.includes("/poll")) {
          return { ok: true, status: 200, json: { status: "approved", code: "code" } }
        }
        return { ok: true, status: 200, json: tokenBody() }
      },
    })
    await h.controller.signIn()
    const snapshot = JSON.stringify(h.controller.getState())
    expect(snapshot).not.toContain("umba_at_")
    expect(snapshot).not.toContain("umba_rt_")
    expect(snapshot).not.toContain("test-access-1")
    expect(snapshot).not.toContain("test-refresh-1")
    const changes = JSON.stringify(h.changes)
    expect(changes).not.toContain("umba_at_")
    expect(changes).not.toContain("umba_rt_")
    expect(changes).not.toContain("code-verifier")
    expect(changes).not.toContain("code_verifier")
    expect(h.store.get(ACCESS_KEY)).toBe("umba_at_test-access-1")
  })

  test("dispose stops in-flight sign-in without updating state or storing tokens", async () => {
    const h = createHarness({
      http: (request: any) => {
        if (request.url.includes("/poll")) {
          h.controller.dispose()
          return { ok: true, status: 200, json: { status: "approved", code: "code" } }
        }
        return { ok: false, status: 500 }
      },
    })
    const state = await h.controller.signIn()
    expect(state.status).toBe("signing_in")
    expect(h.requests).toHaveLength(1)
    expect(h.store.size).toBe(0)
    const afterDispose = await h.controller.refreshSession()
    expect(afterDispose.ok).toBe(false)
  })
})
