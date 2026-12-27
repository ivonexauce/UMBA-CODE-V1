#!/usr/bin/env node
// Minimal production server for the UMBA CODE website.
//
// Serves the prerendered static build in dist/ with strict security headers and
// clean history-style URLs. When UMBA_GATEWAY_ORIGIN is set, same-origin /api/*
// requests are proxied to the UMBA Gateway so UMBA Account and Developer Console
// features work on this origin. No dependencies beyond Node.js 20+.

import { createServer } from "node:http"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import { extname, join, normalize, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = fileURLToPath(new URL(".", import.meta.url))
const DIST_DIR = resolve(process.env.UMBA_DIST_DIR || join(__dirname, "dist"))
const PORT = Number(process.env.PORT || 4173)
const HOST = process.env.HOST || "0.0.0.0"
const GATEWAY_ORIGIN = parseGatewayOrigin(process.env.UMBA_GATEWAY_ORIGIN)
const PROXY_TIMEOUT_MS = 30_000
const MAX_PROXY_BODY = 4 * 1024 * 1024

// Ensure the prerendered build exists before starting the server. The committed
// dist/ normally covers this; if it is missing (e.g. a clean checkout without
// build output), run the project's own build once from this directory.
if (!existsSync(join(DIST_DIR, "index.html"))) {
  console.log("[umba-website] No build found at", DIST_DIR, ". Running 'bun run build'...")
  try {
    execFileSync("bun", ["run", "build"], { stdio: "inherit", cwd: __dirname })
  } catch (error) {
    console.error("[umba-website] Build failed:", error && error.message ? error.message : error)
    console.error("[umba-website] cwd:", process.cwd(), "dirname:", __dirname)
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json; charset=utf-8",
}

function parseGatewayOrigin(value) {
  if (!value) return null
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error("UMBA_GATEWAY_ORIGIN must be a valid absolute URL such as https://gateway.example.com")
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "::1" || url.hostname === "[::1]"
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("UMBA_GATEWAY_ORIGIN must use https:// (http:// is allowed only for localhost/127.0.0.1 development)")
  }
  if (url.username || url.password) throw new Error("UMBA_GATEWAY_ORIGIN must not include credentials")
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("UMBA_GATEWAY_ORIGIN must be an origin without a path, query or fragment")
  }
  return url.origin
}

function loadCsp() {
  const fallback =
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://api.github.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  try {
    const raw = readFileSync(join(DIST_DIR, "csp-hashes.json"), "utf8")
    const parsed = JSON.parse(raw)
    if (typeof parsed.csp === "string" && parsed.csp.length > 0) return parsed.csp
  } catch {
    // Fall through to the strict default so the server still boots with a safe policy.
  }
  return fallback
}

const CSP = loadCsp()

const BASE_SECURITY_HEADERS = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}

function applySecurityHeaders(res) {
  for (const [key, value] of Object.entries(BASE_SECURITY_HEADERS)) res.setHeader(key, value)
}

function sendJsonError(res, status, code, message) {
  applySecurityHeaders(res)
  res.statusCode = status
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.setHeader("Cache-Control", "no-store")
  res.end(JSON.stringify({ error: { code, message } }))
}

function sendMethodNotAllowed(res, allowed) {
  applySecurityHeaders(res)
  res.statusCode = 405
  res.setHeader("Allow", allowed)
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.end(JSON.stringify({ error: { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" } }))
}

function safePathname(url) {
  let pathname
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return null
  }
  if (pathname.includes("\0")) return null
  return pathname
}

function resolveStaticFile(pathname) {
  const requested = normalize(pathname).replace(/^([/\\])+/, "")
  const segments = requested.split(sep).filter((segment) => segment.length > 0 && segment !== ".")
  for (const segment of segments) {
    if (segment === "..") return null
  }
  const base = resolve(DIST_DIR, ...segments)
  if (base !== DIST_DIR && !base.startsWith(DIST_DIR + sep)) return null
  const candidates =
    segments.length === 0
      ? [join(DIST_DIR, "index.html")]
      : [base, `${base}.html`, join(base, "index.html")]
  for (const candidate of candidates) {
    try {
      const stats = statSync(candidate)
      if (stats.isFile()) return candidate
    } catch {
      // Try the next candidate.
    }
  }
  return null
}

function serveFile(req, res, filePath, statusCode) {
  applySecurityHeaders(res)
  const relative = filePath.slice(DIST_DIR.length).replaceAll(sep, "/")
  const ext = extname(filePath).toLowerCase()
  const contentType = MIME_TYPES[ext] || "application/octet-stream"
  const isHtml = ext === ".html"
  const isHashedAsset = relative.startsWith("/static/")
  const isPrivatePage = /^\/(account|console)(\/|\.html$)/.test(relative)
  res.statusCode = statusCode
  res.setHeader("Content-Type", contentType)
  const isNotFound = statusCode === 404
  res.setHeader(
    "Cache-Control",
    isHtml
      ? isNotFound
        ? "no-store"
        : isPrivatePage
          ? "private, no-store"
          : "no-cache"
      : isHashedAsset
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600",
  )
  if (isHtml) {
    res.setHeader(
      "X-Robots-Tag",
      isNotFound || relative.startsWith("/account") || relative.startsWith("/console") ? "noindex, nofollow" : "index, follow",
    )
  }
  if (req.method === "HEAD") {
    const stats = statSync(filePath)
    res.setHeader("Content-Length", String(stats.size))
    res.end()
    return
  }
  try {
    const body = readFileSync(filePath)
    res.setHeader("Content-Length", String(body.byteLength))
    res.end(body)
  } catch {
    sendJsonError(res, 500, "READ_FAILED", "The requested file could not be read.")
  }
}

async function readRequestBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.byteLength
    if (total > MAX_PROXY_BODY) {
      const error = new Error("Request body too large")
      error.code = "BODY_TOO_LARGE"
      throw error
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return true
  const host = req.headers.host
  if (!host) return false
  try {
    const parsed = new URL(origin)
    return parsed.host === host
  } catch {
    return false
  }
}

async function proxyApi(req, res) {
  if (!GATEWAY_ORIGIN) {
    sendJsonError(
      res,
      503,
      "GATEWAY_NOT_CONFIGURED",
      "No UMBA Gateway is configured for this deployment. Set UMBA_GATEWAY_ORIGIN to proxy /api/* on this origin.",
    )
    return
  }
  if (req.method !== "GET" && req.method !== "HEAD" && !isAllowedOrigin(req)) {
    sendJsonError(res, 403, "ORIGIN_NOT_ALLOWED", "Cross-origin state-changing requests are not allowed through this proxy.")
    return
  }
  let body
  try {
    body = req.method === "GET" || req.method === "HEAD" ? undefined : await readRequestBody(req)
  } catch (error) {
    if (error && error.code === "BODY_TOO_LARGE") {
      sendJsonError(res, 413, "PAYLOAD_TOO_LARGE", "Request body exceeds the website proxy limit.")
      return
    }
    sendJsonError(res, 400, "BAD_REQUEST", "Request body could not be read.")
    return
  }

  const target = new URL(req.url || "/", GATEWAY_ORIGIN)
  if (!target.pathname.startsWith("/api/")) {
    sendJsonError(res, 400, "BAD_REQUEST", "Only /api/* paths are proxied.")
    return
  }

  const forwardedHeaders = {}
  for (const name of ["accept", "authorization", "content-type", "cookie", "user-agent", "x-forwarded-for"]) {
    const value = req.headers[name]
    if (typeof value === "string") forwardedHeaders[name] = value
  }
  forwardedHeaders.host = new URL(GATEWAY_ORIGIN).host
  forwardedHeaders["x-forwarded-host"] = req.headers.host || ""
  forwardedHeaders["x-forwarded-proto"] = req.headers["x-forwarded-proto"] || (req.socket.encrypted ? "https" : "http")

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS)
  let upstream
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers: forwardedHeaders,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: "manual",
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timeout)
    const aborted = error instanceof Error && error.name === "AbortError"
    sendJsonError(
      res,
      aborted ? 504 : 502,
      aborted ? "GATEWAY_TIMEOUT" : "GATEWAY_UNREACHABLE",
      aborted ? "The UMBA Gateway did not respond in time." : "The UMBA Gateway could not be reached from this website server.",
    )
    return
  }
  clearTimeout(timeout)

  applySecurityHeaders(res)
  res.statusCode = upstream.status
  const contentType = upstream.headers.get("content-type")
  if (contentType) res.setHeader("Content-Type", contentType)
  const cacheControl = upstream.headers.get("cache-control")
  res.setHeader("Cache-Control", cacheControl && cacheControl.includes("no-store") ? cacheControl : "no-store")
  res.setHeader("Pragma", "no-store")
  const upstreamLocation = upstream.headers.get("location")
  if (upstreamLocation) {
    try {
      const locationUrl = new URL(upstreamLocation, GATEWAY_ORIGIN)
      if (locationUrl.origin === GATEWAY_ORIGIN) res.setHeader("Location", `${locationUrl.pathname}${locationUrl.search}${locationUrl.hash}`)
    } catch {
      // Ignore malformed Location headers from upstream.
    }
  }
  const setCookies = typeof upstream.headers.getSetCookie === "function" ? upstream.headers.getSetCookie() : []
  if (setCookies.length > 0) {
    res.setHeader(
      "Set-Cookie",
      setCookies.map((cookie) => stripCookieDomain(cookie)),
    )
  }

  const arrayBuffer = await upstream.arrayBuffer()
  const responseBody = Buffer.from(arrayBuffer)
  res.setHeader("Content-Length", String(responseBody.byteLength))
  res.end(responseBody)
}

function stripCookieDomain(cookie) {
  // Re-scope upstream cookies to this website's host. Keep attributes such as
  // HttpOnly, Secure, SameSite, Path, Max-Age and Expires intact.
  return cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^domain=/i.test(part))
    .join("; ")
}

async function handleRequest(req, res) {
  const method = req.method || "GET"
  if (method !== "GET" && method !== "HEAD" && method !== "POST" && method !== "PATCH" && method !== "PUT" && method !== "DELETE" && method !== "OPTIONS") {
    sendMethodNotAllowed(res, "GET, HEAD, POST, PATCH, PUT, DELETE")
    return
  }
  const url = new URL(req.url || "/", "http://website.local")
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
    await proxyApi(req, res)
    return
  }
  if (method !== "GET" && method !== "HEAD") {
    sendMethodNotAllowed(res, "GET, HEAD")
    return
  }
  const pathname = safePathname(url)
  if (pathname === null) {
    sendJsonError(res, 400, "BAD_REQUEST", "Malformed request path.")
    return
  }
  if (pathname === "/.htaccess" || pathname.startsWith("/csp-hashes.json")) {
    applySecurityHeaders(res)
    res.statusCode = 404
    res.setHeader("Content-Type", "text/plain; charset=utf-8")
    res.end("Not found")
    return
  }
  const file = resolveStaticFile(pathname)
  if (file) {
    serveFile(req, res, file, 200)
    return
  }
  const notFound = join(DIST_DIR, "404.html")
  if (existsSync(notFound)) {
    serveFile(req, res, notFound, 404)
    return
  }
  applySecurityHeaders(res)
  res.statusCode = 404
  res.setHeader("Content-Type", "text/plain; charset=utf-8")
  res.end("Not found")
}

if (!existsSync(join(DIST_DIR, "index.html"))) {
  console.error(`[umba-website] No build found at ${DIST_DIR}. Run "bun run build" first.`)
  process.exit(1)
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error("[umba-website] request failed", error)
    if (!res.headersSent) sendJsonError(res, 500, "INTERNAL_ERROR", "The website server hit an unexpected error.")
    else res.end()
  })
})

server.listen(PORT, HOST, () => {
  console.log(`[umba-website] serving ${DIST_DIR} at http://${HOST === "0.0.0.0" ? "127.0.0.1" : HOST}:${PORT}`)
  console.log(`[umba-website] /api/* proxy: ${process.env.UMBA_GATEWAY_ORIGIN ? `enabled -> ${GATEWAY_ORIGIN}` : "disabled (set UMBA_GATEWAY_ORIGIN to enable UMBA Account and console)"}`)
})
