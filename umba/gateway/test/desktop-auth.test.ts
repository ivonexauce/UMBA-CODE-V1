import { describe, expect, test } from "bun:test"
import { randomBytes, randomUUID } from "node:crypto"
import { db } from "../src/db"
import {
  DesktopAuthService,
  bearerToken,
  pkceChallenge,
  sha256Hex,
  type DesktopAuthDeps,
} from "../src/desktop-auth"
import { HttpError } from "../src/http"
import { handle } from "../src/server"

function base64url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function verifier(seed = "default"): string {
  return base64url(Buffer.concat([Buffer.from(seed.padEnd(16, ".")), randomBytes(32)]))
}

function state(): string {
  return `st-${randomUUID()}-${base64url(randomBytes(12))}`
}

function setup() {
  let now = 1_800_000_000_000
  let validSessions = new Set<string>(["better-auth.session_token=good"])
  const signedOut: string[] = []
  const deps: DesktopAuthDeps = {
    async whoami(cookie: string) {
      if (!validSessions.has(cookie)) return null
      return { tenantId: "tenant-1", userId: "user-1" }
    },
    async profile(cookie: string) {
      return validSessions.has(cookie) ? { email: "ada@umba.test", name: "Ada Lovelace" } : null
    },
    async signOut(cookie: string) {
      signedOut.push(cookie)
    },
  }
  const service = new DesktopAuthService(deps, {
    clientId: "test-desktop",
    redirectUri: "https://code.example.test/desktop-auth/callback",
    accessTtlSeconds: 60,
    refreshTtlSeconds: 3600,
    flowTtlSeconds: 300,
    codeTtlSeconds: 30,
    now: () => now,
  })
  return {
    service,
    deps,
    signedOut,
    advance(ms: number) {
      now += ms
    },
    invalidateBackai() {
      validSessions = new Set()
    },
  }
}

function start(service: DesktopAuthService, codeVerifier = verifier()) {
  const authState = state()
  const challenge = pkceChallenge(codeVerifier)
  service.startFlow({
    clientId: "test-desktop",
    redirectUri: "https://code.example.test/desktop-auth/callback",
    codeChallenge: challenge,
    codeChallengeMethod: "S256",
    state: authState,
  })
  return { state: authState, codeVerifier, challenge }
}

const COOKIE = "better-auth.session_token=good"

describe("PKCE helpers", () => {
  test("matches the RFC 7636 S256 test vector", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    )
  })

  test("bearerToken parses only Bearer schemes", () => {
    expect(bearerToken(new Request("http://x/", { headers: { authorization: "Bearer abc" } }))).toBe("abc")
    expect(bearerToken(new Request("http://x/", { headers: { authorization: "bearer def" } }))).toBe("def")
    expect(bearerToken(new Request("http://x/", { headers: { authorization: "Basic abc" } }))).toBeNull()
    expect(bearerToken(new Request("http://x/"))).toBeNull()
  })
})

describe("authorization request validation", () => {
  test("rejects unknown clients, unregistered callbacks, plain PKCE, and malformed state", () => {
    const { service } = setup()
    const valid = {
      clientId: "test-desktop",
      redirectUri: "https://code.example.test/desktop-auth/callback",
      codeChallenge: pkceChallenge(verifier()),
      codeChallengeMethod: "S256",
      state: state(),
    }
    expect(() => service.startFlow({ ...valid, clientId: "other" })).toThrow("Unknown desktop client")
    expect(() => service.startFlow({ ...valid, redirectUri: "https://evil.test/callback" })).toThrow(
      "Unregistered callback URI",
    )
    expect(() => service.startFlow({ ...valid, codeChallengeMethod: "plain" })).toThrow("S256")
    expect(() => service.startFlow({ ...valid, codeChallenge: "short" })).toThrow("PKCE code_challenge")
    expect(() => service.startFlow({ ...valid, state: "short" })).toThrow("state")
    expect(() => service.startFlow({ ...valid, state: "bad state with spaces!!" })).toThrow("state")
  })

  test("a state cannot be rebound to a different challenge", () => {
    const { service } = setup()
    const first = start(service)
    const again = {
      clientId: "test-desktop",
      redirectUri: "https://code.example.test/desktop-auth/callback",
      codeChallenge: first.challenge,
      codeChallengeMethod: "S256",
      state: first.state,
    }
    expect(service.startFlow(again)).toMatchObject({ state: first.state })
    expect(() => service.startFlow({ ...again, codeChallenge: pkceChallenge(verifier("other")) })).toThrow(
      "State was already used",
    )
  })
})

describe("authorization code + token lifecycle", () => {
  test("completes browser approval, exchanges the code once, and keeps secrets hashed/encrypted at rest", async () => {
    const { service } = setup()
    const flow = start(service)
    const approval = await service.completeFlow(flow.state, COOKIE)
    const redirect = new URL(approval.redirect)
    const code = redirect.searchParams.get("code")!
    expect(redirect.origin + redirect.pathname).toBe("https://code.example.test/desktop-auth/callback")
    expect(redirect.searchParams.get("state")).toBe(flow.state)
    expect(code.startsWith("umba_ac_")).toBe(true)

    expect(service.pollFlow(flow.state)).toEqual({ status: "approved", code })
    expect(service.pollFlow(flow.state).status).toBe("approved")

    const row = db
      .query<{ session_enc: string; code_hash: string; code_enc: string }, [string]>(
        "SELECT session_enc, code_hash, code_enc FROM desktop_auth_flows WHERE state = ?",
      )
      .get(flow.state)
    expect(row?.code_hash).toBe(sha256Hex(code))
    expect(row?.session_enc).not.toContain(COOKIE)
    expect(row?.code_enc).not.toContain(code)

    expect(() =>
      service.exchangeCode({
        code,
        codeVerifier: verifier("wrong"),
        clientId: "test-desktop",
        redirectUri: "https://code.example.test/desktop-auth/callback",
      }),
    ).toThrow("PKCE verification failed")
    expect(() =>
      service.exchangeCode({
        code,
        codeVerifier: flow.codeVerifier,
        clientId: "other",
        redirectUri: "https://code.example.test/desktop-auth/callback",
      }),
    ).toThrow("Unknown desktop client")
    expect(() =>
      service.exchangeCode({
        code,
        codeVerifier: flow.codeVerifier,
        clientId: "test-desktop",
        redirectUri: "https://evil.test/callback",
      }),
    ).toThrow("Callback URI")

    const tokens = service.exchangeCode({
      code,
      codeVerifier: flow.codeVerifier,
      clientId: "test-desktop",
      redirectUri: "https://code.example.test/desktop-auth/callback",
    })
    expect(tokens.token_type).toBe("Bearer")
    expect(tokens.access_token.startsWith("umba_at_")).toBe(true)
    expect(tokens.refresh_token.startsWith("umba_rt_")).toBe(true)
    expect(tokens.expires_in).toBe(60)
    expect(tokens.refresh_expires_in).toBe(3600)
    expect(tokens.account).toEqual({
      tenantId: "tenant-1",
      userId: "user-1",
      email: "ada@umba.test",
      name: "Ada Lovelace",
    })

    const stored = db
      .query<{ token_hash: string; kind: string }, []>("SELECT token_hash, kind FROM desktop_auth_tokens")
      .all()
    expect(stored.some((r) => r.token_hash === tokens.access_token)).toBe(false)
    expect(stored.some((r) => r.token_hash === tokens.refresh_token)).toBe(false)
    expect(stored.some((r) => r.token_hash === sha256Hex(tokens.access_token) && r.kind === "access")).toBe(true)
    expect(stored.some((r) => r.token_hash === sha256Hex(tokens.refresh_token) && r.kind === "refresh")).toBe(true)

    expect(() =>
      service.exchangeCode({
        code,
        codeVerifier: flow.codeVerifier,
        clientId: "test-desktop",
        redirectUri: "https://code.example.test/desktop-auth/callback",
      }),
    ).toThrow("already used")
    expect(service.pollFlow(flow.state)).toEqual({ status: "consumed" })

    const auth = service.authenticate(tokens.access_token)
    expect(auth?.identity).toEqual({ tenantId: "tenant-1", userId: "user-1" })
    expect(auth?.cookie).toBe(COOKIE)
    expect(service.sessionInfo(tokens.access_token).account.email).toBe("ada@umba.test")
  })

  test("denials and expiries stop the flow and code", async () => {
    const { service, advance } = setup()
    const denied = start(service)
    service.denyFlow(denied.state)
    expect(service.pollFlow(denied.state)).toEqual({ status: "denied" })
    expect(() =>
      service.exchangeCode({
        code: "umba_ac_whatever",
        codeVerifier: denied.codeVerifier,
        clientId: "test-desktop",
        redirectUri: "https://code.example.test/desktop-auth/callback",
      }),
    ).toThrow("Invalid or expired")

    const pending = start(service)
    advance(301_000)
    expect(service.pollFlow(pending.state)).toEqual({ status: "expired" })
    await expect(service.completeFlow(pending.state, COOKIE)).rejects.toThrow("expired")

    const expiringCode = start(service)
    const approval = await service.completeFlow(expiringCode.state, COOKIE)
    const code = new URL(approval.redirect).searchParams.get("code")!
    advance(31_000)
    expect(service.pollFlow(expiringCode.state)).toEqual({ status: "expired" })
    expect(() =>
      service.exchangeCode({
        code,
        codeVerifier: expiringCode.codeVerifier,
        clientId: "test-desktop",
        redirectUri: "https://code.example.test/desktop-auth/callback",
      }),
    ).toThrow("expired")
  })

  test("rejects malformed PKCE verifiers, invalid callbacks, expired refresh tokens, and client mismatches", async () => {
    const ctx = setup()
    const flow = start(ctx.service)
    const approval = await ctx.service.completeFlow(flow.state, COOKIE)
    const code = new URL(approval.redirect).searchParams.get("code")!

    for (const badVerifier of ["short", "x".repeat(129), "bad verifier with spaces and forbidden chars !!!!!!"]) {
      expect(() =>
        ctx.service.exchangeCode({
          code,
          codeVerifier: badVerifier,
          clientId: "test-desktop",
          redirectUri: "https://code.example.test/desktop-auth/callback",
        }),
      ).toThrow("Invalid PKCE code_verifier")
    }
    // Failed verifier attempts must not consume or leak the one-time code.
    expect(ctx.service.pollFlow(flow.state)).toEqual({ status: "approved", code })
    await expect(ctx.service.completeFlow("unknown-or-tampered-state", COOKIE)).rejects.toThrow("missing or expired")
    expect(ctx.service.pollFlow("unknown-or-tampered-state")).toEqual({ status: "expired" })
    expect(() => ctx.service.denyFlow("unknown-or-tampered-state")).toThrow("missing or expired")

    const tokens = ctx.service.exchangeCode({
      code,
      codeVerifier: flow.codeVerifier,
      clientId: "test-desktop",
      redirectUri: "https://code.example.test/desktop-auth/callback",
    })
    await expect(ctx.service.refresh(tokens.refresh_token, "other-client")).rejects.toThrow("Unknown desktop client")
    ctx.advance(3_600_001)
    await expect(ctx.service.refresh(tokens.refresh_token, "test-desktop")).rejects.toThrow("expired or session revoked")
    expect(ctx.service.authenticate(tokens.access_token)).toBeNull()
  })

  test("approval requires a valid BackAI browser session", async () => {
    const { service } = setup()
    const flow = start(service)
    const error = await service.completeFlow(flow.state, "unrelated=1").catch((err) => err)
    expect(error).toBeInstanceOf(HttpError)
    expect(error.status).toBe(401)
    expect(service.pollFlow(flow.state).status).toBe("pending")
  })
})

describe("tokens, rotation, expiry, and revocation", () => {
  async function issued() {
    const ctx = setup()
    const flow = start(ctx.service)
    const approval = await ctx.service.completeFlow(flow.state, COOKIE)
    const code = new URL(approval.redirect).searchParams.get("code")!
    const tokens = ctx.service.exchangeCode({
      code,
      codeVerifier: flow.codeVerifier,
      clientId: "test-desktop",
      redirectUri: "https://code.example.test/desktop-auth/callback",
    })
    return { ...ctx, tokens }
  }

  test("access expiry is enforced and refresh rotates tokens", async () => {
    const ctx = await issued()
    ctx.advance(60_001)
    expect(ctx.service.authenticate(ctx.tokens.access_token)).toBeNull()
    expect(() => ctx.service.sessionInfo(ctx.tokens.access_token)).toThrow("invalid or expired")

    const next = await ctx.service.refresh(ctx.tokens.refresh_token, "test-desktop")
    expect(next.refresh_token).not.toBe(ctx.tokens.refresh_token)
    expect(next.access_token).not.toBe(ctx.tokens.access_token)
    expect(ctx.service.authenticate(next.access_token)?.identity.userId).toBe("user-1")

    // Reuse of a rotated refresh token revokes every token in the session.
    await expect(ctx.service.refresh(ctx.tokens.refresh_token, "test-desktop")).rejects.toThrow("reuse detected")
    expect(ctx.service.authenticate(next.access_token)).toBeNull()
    await expect(ctx.service.refresh(next.refresh_token, "test-desktop")).rejects.toThrow("session revoked")
  })

  test("refresh fails closed when the BackAI session was invalidated", async () => {
    const ctx = await issued()
    ctx.invalidateBackai()
    await expect(ctx.service.refresh(ctx.tokens.refresh_token)).rejects.toThrow("no longer valid")
    expect(ctx.service.authenticate(ctx.tokens.access_token)).toBeNull()
  })

  test("logout and revoke invalidate tokens; logout signs out of BackAI", async () => {
    const first = await issued()
    await first.service.logout(first.tokens.access_token)
    expect(first.signedOut).toEqual([COOKIE])
    expect(first.service.authenticate(first.tokens.access_token)).toBeNull()
    await expect(first.service.refresh(first.tokens.refresh_token)).rejects.toThrow("reuse detected")

    const second = await issued()
    expect(second.service.revoke(second.tokens.refresh_token)).toEqual({ ok: true })
    expect(second.service.authenticate(second.tokens.access_token)).toBeNull()
    expect(second.signedOut).toEqual([])
  })
})

describe("gateway desktop-auth HTTP surface", () => {
  const clientId = "umba-code-desktop"
  const redirectUri = "http://localhost:8088/desktop-auth/callback"

  test("authorize and callback pages are branded, escape input, and avoid inline script", async () => {
    const authState = state()
    const challenge = pkceChallenge(verifier())
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: authState,
    })
    const ok = await handle(new Request(`http://localhost:8088/desktop-auth/authorize?${query}`))
    expect(ok.status).toBe(200)
    expect(ok.headers.get("content-security-policy")).toContain("script-src 'self'")
    const html = await ok.text()
    expect(html).toContain("UMBA CODE")
    expect(html).toContain("UMBA Account")
    expect(html).not.toContain("BackAI")
    expect(html).toContain(`data-state="${authState}"`)
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/i)

    const bad = await handle(
      new Request(
        `http://localhost:8088/desktop-auth/authorize?client_id=%3Cscript%3Ealert(1)%3C/script%3E&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${challenge}&code_challenge_method=S256&state=${authState}`,
      ),
    )
    expect(bad.status).toBe(400)
    const badHtml = await bad.text()
    expect(badHtml).not.toContain("<script>alert(1)</script>")
    expect(badHtml).not.toContain("<script>")

    const callback = await handle(new Request(`http://localhost:8088/desktop-auth/callback?state=${authState}`))
    expect(callback.status).toBe(200)
    expect(await callback.text()).toContain('data-page="callback"')
  })

  test("approve rejects cross-origin requests and unknown states", async () => {
    const cross = await handle(
      new Request("http://localhost:8088/api/desktop-auth/approve", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.test" },
        body: JSON.stringify({ state: state() }),
      }),
    )
    expect(cross.status).toBe(403)
    const unknown = await handle(
      new Request("http://localhost:8088/api/desktop-auth/approve", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:8088" },
        body: JSON.stringify({ state: state() }),
      }),
    )
    expect(unknown.status).toBe(400)
  })

  test("token, poll, session, and logout validate their inputs", async () => {
    const unsupported = await handle(
      new Request("http://localhost:8088/api/desktop-auth/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant_type: "password" }),
      }),
    )
    expect(unsupported.status).toBe(400)
    expect((await unsupported.json()).error.code).toBe("UNSUPPORTED_GRANT_TYPE")

    const session = await handle(new Request("http://localhost:8088/api/desktop-auth/session"))
    expect(session.status).toBe(401)
    const badSession = await handle(
      new Request("http://localhost:8088/api/desktop-auth/session", {
        headers: { authorization: "Bearer umba_at_fake" },
      }),
    )
    expect(badSession.status).toBe(401)

    const poll = await handle(new Request("http://localhost:8088/api/desktop-auth/poll"))
    expect(poll.status).toBe(400)
    const unknownPoll = await handle(
      new Request(`http://localhost:8088/api/desktop-auth/poll?state=${state()}`),
    )
    expect(unknownPoll.status).toBe(200)
    expect((await unknownPoll.json()).status).toBe("expired")

    const logout = await handle(new Request("http://localhost:8088/api/desktop-auth/logout", { method: "POST" }))
    expect(logout.status).toBe(401)
  })

  test("internal API rejects invalid bearer tokens instead of falling back to cookies", async () => {
    const response = await handle(
      new Request("http://localhost:8088/api/umba/me", {
        headers: { authorization: "Bearer umba_at_not_real", cookie: "better-auth.session_token=anything" },
      }),
    )
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe("INVALID_TOKEN")
  })
})
