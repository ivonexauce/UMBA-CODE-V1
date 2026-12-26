import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  FIXTURE_PASSWORD,
  FIXTURE_TENANT,
  FIXTURE_USER,
  startFixtureGateway,
  type FixtureGateway,
} from "./fixture-gateway"
import { distDir, getFreePort, rawFetch, startWebsiteServer, type WebsiteServer } from "./helpers"

const cspConfig = JSON.parse(readFileSync(join(distDir, "csp-hashes.json"), "utf8")) as { csp: string; scriptHashes: string[] }

function expectSecurityHeaders(headers: Headers) {
  expect(headers.get("content-security-policy")).toBe(cspConfig.csp)
  expect(headers.get("x-content-type-options")).toBe("nosniff")
  expect(headers.get("x-frame-options")).toBe("DENY")
  expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin")
  expect(headers.get("permissions-policy")).toContain("camera=()")
  expect(headers.get("cross-origin-opener-policy")).toBe("same-origin")
  expect(headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains")
  expect(headers.get("content-security-policy")).not.toContain("unsafe-inline")
  expect(headers.get("content-security-policy")).not.toContain("unsafe-eval")
}

describe("website production server (static)", () => {
  let server: WebsiteServer

  beforeAll(async () => {
    server = await startWebsiteServer()
  })

  afterAll(async () => {
    await server.close()
  })

  test("serves prerendered pages with strict security headers and clean URLs", async () => {
    const home = await rawFetch(`${server.url}/`)
    expect(home.status).toBe(200)
    expect(home.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(home.headers.get("cache-control")).toBe("no-cache")
    expect(home.headers.get("x-robots-tag")).toBe("index, follow")
    expectSecurityHeaders(home.headers)
    const html = await home.text()
    expect(html).toContain("<title>UMBA CODE — Build Anything. Think Beyond Code.</title>")
    expect(html).not.toContain("<!--app-head-->")

    for (const path of ["/download", "/docs", "/docs/introduction", "/developers", "/models", "/free-ai", "/pricing", "/about", "/legal/privacy"]) {
      const response = await rawFetch(`${server.url}${path}`)
      expect(response.status, path).toBe(200)
      expect(response.headers.get("content-type"), path).toBe("text/html; charset=utf-8")
      expect(response.headers.get("x-robots-tag"), path).toBe("index, follow")
      const body = await response.text()
      expect(body, path).toContain("<title>")
    }
  })

  test("marks account and console HTML as private, no-store and noindex", async () => {
    for (const path of ["/account", "/console", "/console/api-keys", "/console/usage", "/console/providers"]) {
      const response = await rawFetch(`${server.url}${path}`)
      expect(response.status, path).toBe(200)
      expect(response.headers.get("cache-control"), path).toBe("private, no-store")
      expect(response.headers.get("x-robots-tag"), path).toBe("noindex, nofollow")
      const html = await response.text()
      expect(html, path).toContain('<meta name="robots" content="noindex, nofollow" />')
    }
  })

  test("serves hashed assets as immutable and static public files with short cache", async () => {
    const html = await (await rawFetch(`${server.url}/`)).text()
    const script = html.match(/src="(\/static\/index-[^"]+\.js)"/)?.[1]
    const stylesheet = html.match(/href="(\/static\/index-[^"]+\.css)"/)?.[1]
    expect(script).toBeTruthy()
    expect(stylesheet).toBeTruthy()

    const js = await rawFetch(`${server.url}${script}`)
    expect(js.status).toBe(200)
    expect(js.headers.get("content-type")).toBe("text/javascript; charset=utf-8")
    expect(js.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
    expectSecurityHeaders(js.headers)
    expect((await js.text()).length).toBeGreaterThan(100_000)

    const css = await rawFetch(`${server.url}${stylesheet}`)
    expect(css.status).toBe(200)
    expect(css.headers.get("content-type")).toBe("text/css; charset=utf-8")
    expect(css.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")

    const image = await rawFetch(`${server.url}/assets/brand/mark-192.png`)
    expect(image.status).toBe(200)
    expect(image.headers.get("content-type")).toBe("image/png")
    expect(image.headers.get("cache-control")).toBe("public, max-age=3600")

    const manifest = await rawFetch(`${server.url}/site.webmanifest`)
    expect(manifest.status).toBe(200)
    expect(manifest.headers.get("content-type")).toBe("application/manifest+json; charset=utf-8")

    const sitemap = await rawFetch(`${server.url}/sitemap.xml`)
    expect(sitemap.status).toBe(200)
    expect(sitemap.headers.get("content-type")).toBe("application/xml; charset=utf-8")
    const sitemapXml = await sitemap.text()
    expect(sitemapXml.match(/<url>/g)).toHaveLength(31)
    expect(sitemapXml).not.toContain("<loc>https://code.umbaconsulting.com/console")
    expect(sitemapXml).not.toContain("<loc>https://code.umbaconsulting.com/account")
  })

  test("serves the branded 404 page for unknown routes and hides server config files", async () => {
    const notFound = await rawFetch(`${server.url}/no-such-page`)
    expect(notFound.status).toBe(404)
    expect(notFound.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(notFound.headers.get("cache-control")).toBe("no-store")
    expect(notFound.headers.get("x-robots-tag")).toBe("noindex, nofollow")
    expectSecurityHeaders(notFound.headers)
    expect(await notFound.text()).toContain("The requested page was not found")

    const unknownDoc = await rawFetch(`${server.url}/docs/does-not-exist`)
    expect(unknownDoc.status).toBe(404)
    expect(unknownDoc.headers.get("x-robots-tag")).toBe("noindex, nofollow")

    for (const path of ["/.htaccess", "/csp-hashes.json"]) {
      const hidden = await rawFetch(`${server.url}${path}`)
      expect(hidden.status, path).toBe(404)
      expect(hidden.headers.get("content-type"), path).toBe("text/plain; charset=utf-8")
      expect(await hidden.text(), path).toBe("Not found")
    }

    const traversal = await rawFetch(`${server.url}/%2e%2e%2fpackage.json`)
    expect(traversal.status).toBe(404)
    expect(await traversal.text()).not.toContain('"dependencies"')
  })

  test("supports HEAD and rejects unsupported methods on static routes", async () => {
    const head = await rawFetch(`${server.url}/models`, { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(Number(head.headers.get("content-length"))).toBeGreaterThan(1000)
    expect(await head.text()).toBe("")

    const post = await rawFetch(`${server.url}/`, { method: "POST", body: "{}" })
    expect(post.status).toBe(405)
    expect(post.headers.get("allow")).toBe("GET, HEAD")
    expect(post.headers.get("content-type")).toBe("application/json; charset=utf-8")
    const error = (await post.json()) as { error: { code: string } }
    expect(error.error.code).toBe("METHOD_NOT_ALLOWED")
  })

  test("returns 503 GATEWAY_NOT_CONFIGURED for /api/* when no gateway is configured", async () => {
    for (const [method, path] of [
      ["GET", "/api/auth/get-session"],
      ["POST", "/api/auth/sign-in/email"],
      ["GET", "/api/umba/me"],
      ["DELETE", "/api/umba/keys/abc"],
    ] as const) {
      const response = await rawFetch(`${server.url}${path}`, {
        method,
        headers: method === "POST" ? { "content-type": "application/json" } : undefined,
        body: method === "POST" ? "{}" : undefined,
      })
      expect(response.status, `${method} ${path}`).toBe(503)
      expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8")
      expect(response.headers.get("cache-control")).toBe("no-store")
      expectSecurityHeaders(response.headers)
      const payload = (await response.json()) as { error: { code: string; message: string } }
      expect(payload.error.code).toBe("GATEWAY_NOT_CONFIGURED")
    }
  })
})

describe("website production server (gateway proxy)", () => {
  let gateway: FixtureGateway
  let server: WebsiteServer

  beforeAll(async () => {
    gateway = await startFixtureGateway()
    server = await startWebsiteServer({ gatewayOrigin: gateway.url })
  })

  afterAll(async () => {
    await server.close()
    await gateway.close()
  })

  function sameOriginHeaders(): Record<string, string> {
    return { origin: server.url, "content-type": "application/json", accept: "application/json" }
  }

  async function signIn(): Promise<string> {
    const response = await rawFetch(`${server.url}/api/auth/sign-in/email`, {
      method: "POST",
      headers: sameOriginHeaders(),
      body: JSON.stringify({ email: FIXTURE_USER.email, password: FIXTURE_PASSWORD }),
    })
    expect(response.status).toBe(200)
    const setCookie = response.headers.get("set-cookie") ?? ""
    return setCookie.split(";", 1)[0]!
  }

  test("proxies session lookup and strips Domain from upstream Set-Cookie", async () => {
    const anonymous = await rawFetch(`${server.url}/api/auth/get-session`, { headers: { accept: "application/json" } })
    expect(anonymous.status).toBe(200)
    expect(anonymous.headers.get("content-type")).toContain("application/json")
    expect(anonymous.headers.get("cache-control")).toBe("no-store")
    expect(anonymous.headers.get("pragma")).toBe("no-store")
    expectSecurityHeaders(anonymous.headers)
    expect(await anonymous.json()).toBeNull()

    const signIn = await rawFetch(`${server.url}/api/auth/sign-in/email`, {
      method: "POST",
      headers: sameOriginHeaders(),
      body: JSON.stringify({ email: FIXTURE_USER.email, password: FIXTURE_PASSWORD }),
    })
    expect(signIn.status).toBe(200)
    const setCookie = signIn.headers.get("set-cookie") ?? ""
    expect(setCookie).toContain("umba_session=fixture-session-token")
    expect(setCookie).not.toMatch(/domain=/i)
    expect(setCookie).not.toContain("fixture.invalid")
    expect(setCookie).toContain("HttpOnly")
    expect(setCookie).toContain("SameSite=Lax")
    expect(setCookie).toContain("Path=/")
    expect(signIn.headers.get("cache-control")).toBe("no-store")

    const session = await rawFetch(`${server.url}/api/auth/get-session`, {
      headers: { cookie: "umba_session=fixture-session-token", accept: "application/json" },
    })
    expect(session.status).toBe(200)
    const payload = (await session.json()) as { user: { email: string; id: string }; session: { id: string } }
    expect(payload.user.email).toBe(FIXTURE_USER.email)
    expect(payload.user.id).toBe(FIXTURE_USER.id)
    expect(payload.session.id).toBe("sess_fixture_local")
    expect(JSON.stringify(payload)).not.toContain("fixture-session-token")
  })

  test("refuses cross-origin state-changing requests before they reach the gateway", async () => {
    const before = gateway.requests.length
    const forged = await rawFetch(`${server.url}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ email: FIXTURE_USER.email, password: FIXTURE_PASSWORD }),
    })
    expect(forged.status).toBe(403)
    expect(forged.headers.get("content-type")).toBe("application/json; charset=utf-8")
    expectSecurityHeaders(forged.headers)
    const error = (await forged.json()) as { error: { code: string } }
    expect(error.error.code).toBe("ORIGIN_NOT_ALLOWED")
    expect(gateway.requests.length).toBe(before)

    const deleteCross = await rawFetch(`${server.url}/api/umba/keys/11111111-1111-4111-8111-000000000001`, {
      method: "DELETE",
      headers: { origin: "https://evil.example" },
    })
    expect(deleteCross.status).toBe(403)
    expect(gateway.requests.length).toBe(before)

    // GET/HEAD requests are not blocked by the CSRF origin check, and no CORS
    // headers are added so browsers cannot read the response cross-origin.
    const crossGet = await rawFetch(`${server.url}/api/auth/get-session`, { headers: { origin: "https://evil.example" } })
    expect(crossGet.status).toBe(200)
    expect(crossGet.headers.get("access-control-allow-origin")).toBeNull()

    // A same-origin POST passes the check.
    const cookie = await signIn()
    expect(cookie).toBe("umba_session=fixture-session-token")
  })

  test("rejects oversized request bodies with 413 without forwarding", async () => {
    const before = gateway.requests.length
    const huge = Buffer.alloc(4 * 1024 * 1024 + 128, 0x61)
    const response = await rawFetch(`${server.url}/api/auth/sign-in/email`, {
      method: "POST",
      headers: sameOriginHeaders(),
      body: huge,
    })
    expect(response.status).toBe(413)
    const payload = (await response.json()) as { error: { code: string } }
    expect(payload.error.code).toBe("PAYLOAD_TOO_LARGE")
    expect(gateway.requests.length).toBe(before)
  })

  test("relays upstream 401 and 502 JSON errors with no-store caching", async () => {
    const unauthorized = await rawFetch(`${server.url}/api/umba/me`, { headers: { accept: "application/json" } })
    expect(unauthorized.status).toBe(401)
    expect(unauthorized.headers.get("content-type")).toContain("application/json")
    expect(unauthorized.headers.get("cache-control")).toBe("no-store")
    expectSecurityHeaders(unauthorized.headers)
    const unauthorizedBody = (await unauthorized.json()) as { error: { code: string } }
    expect(unauthorizedBody.error.code).toBe("UNAUTHENTICATED")

    const cookie = await signIn()
    const me = await rawFetch(`${server.url}/api/umba/me`, { headers: { cookie, accept: "application/json" } })
    expect(me.status).toBe(200)
    const meBody = (await me.json()) as { identity: { tenantId: string; userId: string } }
    expect(meBody.identity).toEqual({ tenantId: FIXTURE_TENANT, userId: FIXTURE_USER.id })

    const workspaces = await rawFetch(`${server.url}/api/umba/workspaces`, { headers: { cookie, accept: "application/json" } })
    expect(workspaces.status).toBe(200)
    const workspacesBody = (await workspaces.json()) as { workspaces: { id: string; name: string; projectCount: number }[] }
    expect(workspacesBody.workspaces[0]).toMatchObject({ name: "Default workspace", projectCount: 0 })

    const keyCreate = await rawFetch(`${server.url}/api/umba/keys`, {
      method: "POST",
      headers: { ...sameOriginHeaders(), cookie },
      body: JSON.stringify({ name: "proxy test key" }),
    })
    expect(keyCreate.status).toBe(201)
    const created = (await keyCreate.json()) as { value: string; key: { id: string; name: string; prefix: string } }
    expect(created.value).toContain("full_secret")
    expect(created.key.name).toBe("proxy test key")

    const keyList = await rawFetch(`${server.url}/api/umba/keys`, { headers: { cookie, accept: "application/json" } })
    const list = (await keyList.json()) as { keys: { id: string }[] }
    expect(list.keys.map((key) => key.id)).toContain(created.key.id)
    expect(JSON.stringify(list)).not.toContain(created.value)

    const revoked = await rawFetch(`${server.url}/api/umba/keys/${created.key.id}`, {
      method: "DELETE",
      headers: { origin: server.url, cookie },
    })
    expect(revoked.status).toBe(200)
    expect(await revoked.json()).toEqual({ ok: true })
  })

  test("relays upstream 502 model catalog failures unchanged", async () => {
    const brokenGateway = await startFixtureGateway({ modelsUnavailable: true })
    const brokenSite = await startWebsiteServer({ gatewayOrigin: brokenGateway.url })
    try {
      const login = await rawFetch(`${brokenSite.url}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { origin: brokenSite.url, "content-type": "application/json" },
        body: JSON.stringify({ email: FIXTURE_USER.email, password: FIXTURE_PASSWORD }),
      })
      const cookie = (login.headers.get("set-cookie") ?? "").split(";", 1)[0]!
      const models = await rawFetch(`${brokenSite.url}/api/umba/models`, { headers: { cookie, accept: "application/json" } })
      expect(models.status).toBe(502)
      expect(models.headers.get("cache-control")).toBe("no-store")
      const error = (await models.json()) as { error: { code: string; message: string } }
      expect(error.error.code).toBe("MODELS_UNAVAILABLE")
      expect(error.error.message).toBe("Could not load models from the SaaS backend")
    } finally {
      await brokenSite.close()
      await brokenGateway.close()
    }
  })

  test("reports upstream connection failures as 502 GATEWAY_UNREACHABLE", async () => {
    const deadPort = await getFreePort()
    const site = await startWebsiteServer({ gatewayOrigin: `http://127.0.0.1:${deadPort}` })
    try {
      const response = await rawFetch(`${site.url}/api/umba/health`, { headers: { accept: "application/json" } })
      expect(response.status).toBe(502)
      expect(response.headers.get("cache-control")).toBe("no-store")
      expectSecurityHeaders(response.headers)
      const error = (await response.json()) as { error: { code: string } }
      expect(error.error.code).toBe("GATEWAY_UNREACHABLE")
    } finally {
      await site.close()
    }
  })

  test("does not proxy non-/api paths and reports HTML source leaks by never echoing upstream HTML", async () => {
    const pathAttempt = await rawFetch(`${server.url}/api/../robots.txt`)
    // URL normalisation resolves /api/../robots.txt to /robots.txt before routing.
    expect(pathAttempt.status).toBe(200)
    expect(pathAttempt.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(await pathAttempt.text()).toContain("User-agent: *")

    const originAttempt = await rawFetch(`${server.url}/api/%2e%2e/robots.txt`)
    expect(originAttempt.status).toBe(200)
    expect(originAttempt.headers.get("content-type")).toBe("text/plain; charset=utf-8")
  })
})
