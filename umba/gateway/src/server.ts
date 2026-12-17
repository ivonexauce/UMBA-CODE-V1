import { join } from "node:path"
import { handleUmbaApi } from "./api"
import { BackaiHttpError, runtimeHealthy, sanitizeCookie, whoami, type Identity } from "./backai"
import { config, logError, logInfo } from "./config"
import { stopAllEngines } from "./engine"
import { errorResponse, jsonResponse } from "./http"

const consoleDir = join(import.meta.dir, "..", "console")

const staticFiles: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/assets/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/assets/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" },
  "/assets/manifest.webmanifest": { file: "assets/manifest.webmanifest", type: "application/manifest+json" },
  "/assets/mark.svg": { file: "assets/mark.svg", type: "image/svg+xml" },
  "/assets/favicon.svg": { file: "assets/favicon.svg", type: "image/svg+xml" },
  "/assets/mark-512.png": { file: "assets/mark-512.png", type: "image/png" },
  "/assets/apple-touch-icon.png": { file: "assets/apple-touch-icon.png", type: "image/png" },
}

const securityHeaders: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
}

function serveStatic(pathname: string): Response | null {
  const entry = staticFiles[pathname]
  if (!entry) return null
  const file = Bun.file(join(consoleDir, entry.file))
  const cache = pathname === "/" ? "no-cache" : "public, max-age=300"
  return new Response(file, {
    headers: {
      "content-type": entry.type,
      "cache-control": cache,
      ...securityHeaders,
    },
  })
}

async function proxyAuth(req: Request, url: URL): Promise<Response> {
  const target = `${config.backaiCustomerAppUrl}${url.pathname}${url.search}`
  const headers = new Headers()
  for (const name of [
    "cookie",
    "content-type",
    "accept",
    "accept-language",
    "origin",
    "referer",
    "user-agent",
    "x-forwarded-for",
    "x-forwarded-host",
    "x-forwarded-proto",
  ]) {
    const value = req.headers.get(name)
    if (value) headers.set(name, value)
  }
  const init: RequestInit = { method: req.method, headers, redirect: "manual" }
  if (req.method !== "GET" && req.method !== "HEAD") init.body = await req.arrayBuffer()
  const upstream = await fetch(target, { ...init, signal: AbortSignal.timeout(20000) })
  const responseHeaders = new Headers()
  for (const name of ["content-type", "location"]) {
    const value = upstream.headers.get(name)
    if (value) responseHeaders.set(name, value)
  }
  for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append("set-cookie", cookie)
  responseHeaders.set("cache-control", "no-store")
  return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: responseHeaders })
}

async function resolveIdentity(req: Request): Promise<Identity | null> {
  const rawCookie = req.headers.get("cookie") ?? ""
  if (!rawCookie) return null
  const cookie = sanitizeCookie(rawCookie)
  if (!cookie) return null
  return whoami(cookie)
}

let server: ReturnType<typeof Bun.serve> | null = null

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const pathname = url.pathname

  if (pathname === "/api/umba/health" && req.method === "GET") {
    const healthy = await runtimeHealthy()
    return jsonResponse({ status: healthy ? "ok" : "degraded", backai: healthy }, healthy ? 200 : 503)
  }

  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) {
    return proxyAuth(req, url)
  }

  if (pathname.startsWith("/api/umba/")) {
    const rawCookie = req.headers.get("cookie") ?? ""
    const cookie = sanitizeCookie(rawCookie)
    if (!cookie) return errorResponse(401, "UNAUTHENTICATED", "Sign in to UMBA CODE")
    let identity: Identity | null
    try {
      identity = await whoami(cookie)
    } catch (error) {
      if (error instanceof BackaiHttpError && (error.status === 401 || error.status === 403)) {
        return errorResponse(401, "UNAUTHENTICATED", "Sign in to UMBA CODE")
      }
      logError("identity check failed", { error: error instanceof Error ? error.message : String(error) })
      return errorResponse(503, "SAAS_UNAVAILABLE", "The SaaS backend is unavailable")
    }
    if (!identity) return errorResponse(401, "UNAUTHENTICATED", "Sign in to UMBA CODE")
    return handleUmbaApi(req, url, identity, cookie)
  }

  if (req.method === "GET" || req.method === "HEAD") {
    const staticResponse = serveStatic(pathname)
    if (staticResponse) return staticResponse
  }

  return errorResponse(404, "NOT_FOUND", "Not found")
}

server = Bun.serve({
  hostname: config.host,
  port: config.port,
  idleTimeout: 120,
  async fetch(req) {
    try {
      return await handle(req)
    } catch (error) {
      logError("unhandled request error", {
        path: new URL(req.url).pathname,
        error: error instanceof Error ? error.message : String(error),
      })
      return errorResponse(500, "INTERNAL_ERROR", "Internal gateway error")
    }
  },
})

logInfo("UMBA gateway listening", {
  url: `http://${config.host}:${config.port}`,
  publicUrl: config.publicUrl,
  backaiRuntime: config.backaiRuntimeUrl,
  backaiCustomerApp: config.backaiCustomerAppUrl,
  dataDir: config.dataDir,
})

function shutdown() {
  stopAllEngines()
  server?.stop(true)
  process.exit(0)
}

process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)
