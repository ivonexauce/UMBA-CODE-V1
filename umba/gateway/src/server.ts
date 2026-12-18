import { join } from "node:path"
import { handleUmbaApi } from "./api"
import { BackaiHttpError, runtimeHealthy, sanitizeCookie, whoami, type Identity } from "./backai"
import { config, logError, logInfo } from "./config"
import { bearerToken, createDesktopAuthService } from "./desktop-auth"
import { stopAllEngines } from "./engine"
import { errorResponse, HttpError, jsonResponse, readJson } from "./http"

const consoleDir = join(import.meta.dir, "..", "console")

const staticFiles: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/assets/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/assets/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" },
  "/assets/desktop-auth.css": { file: "desktop-auth.css", type: "text/css; charset=utf-8" },
  "/assets/desktop-auth.js": { file: "desktop-auth.js", type: "text/javascript; charset=utf-8" },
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      ...securityHeaders,
    },
  })
}

const brandHeader = `<header class="brand"><img src="/assets/mark.svg" alt="UMBA CODE" width="44" height="44"><div><p class="brand-eyebrow">UMBA Consulting Engineers</p><h1>UMBA CODE</h1></div></header>`

function authorizePage(state: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0b0d12">
<title>Sign in · UMBA CODE</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/desktop-auth.css">
</head>
<body data-page="authorize" data-state="${escapeHtml(state)}">
<main class="shell">
${brandHeader}
<section class="card" aria-labelledby="auth-heading">
<p class="kicker">UMBA CODE Desktop</p>
<h2 id="auth-heading">Sign in to UMBA CODE</h2>
<p class="lede">Sign in or create your BackAI account in your system browser. After verification you return to the UMBA CODE desktop app.</p>
<div id="auth-continue-box" class="continue-box" hidden>
<p id="auth-continue-text"></p>
<button id="auth-continue" class="secondary" type="button">Continue to UMBA CODE</button>
</div>
<div class="tabs" role="tablist" aria-label="Account access">
<button class="tab" type="button" role="tab" data-auth-mode="signin" aria-selected="true">Sign in</button>
<button class="tab" type="button" role="tab" data-auth-mode="signup" aria-selected="false">Create account</button>
</div>
<form id="auth-form" novalidate>
<label class="field" id="auth-name-field" hidden><span>Name</span><input id="auth-name" name="name" type="text" autocomplete="name" placeholder="Your name" maxlength="200"></label>
<label class="field"><span>Email</span><input id="auth-email" name="email" type="email" autocomplete="email" placeholder="you@company.com" maxlength="254" required></label>
<label class="field"><span>Password</span><input id="auth-password" name="password" type="password" autocomplete="current-password" placeholder="At least 8 characters" minlength="8" maxlength="200" required></label>
<button id="auth-submit" class="primary" type="submit">Sign in &amp; continue</button>
</form>
<p id="auth-error" class="error" role="alert"></p>
<p id="auth-status" class="status" role="status"></p>
<p class="fineprint">Account sign-in is separate from AI model provider credentials. Model API keys are configured in UMBA CODE and are never sent to this page or to BackAI identity services.</p>
</section>
<footer class="meta"><span>Secured by BackAI identity</span><span>PKCE · state · OS keychain</span></footer>
</main>
<script src="/assets/desktop-auth.js" defer></script>
</body>
</html>`
}

function callbackPage(state: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0b0d12">
<title>Account verified · UMBA CODE</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/desktop-auth.css">
</head>
<body data-page="callback" data-state="${escapeHtml(state)}">
<main class="shell">
${brandHeader}
<section class="card" aria-live="polite">
<div class="callback-mark" aria-hidden="true">✓</div>
<p class="kicker">Desktop sign-in callback</p>
<h2 id="callback-title">Account verified</h2>
<p id="callback-message" class="lede">Return to the UMBA CODE desktop app to finish signing in. You can close this browser tab.</p>
<p class="fineprint">Closing this page does not sign you out. Manage your session from the UMBA CODE desktop app under Settings › Account.</p>
</section>
</main>
<script src="/assets/desktop-auth.js" defer></script>
</body>
</html>`
}

function authErrorPage(message: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0b0d12">
<title>Sign-in request invalid · UMBA CODE</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/desktop-auth.css">
</head>
<body data-page="error">
<main class="shell">
${brandHeader}
<section class="card" role="alert">
<p class="kicker">UMBA CODE Desktop</p>
<h2>Sign-in request could not be started</h2>
<p class="lede">${escapeHtml(message)}</p>
<p class="fineprint">Start sign-in again from the UMBA CODE desktop app under Settings › Account. This browser tab can be closed.</p>
</section>
</main>
</body>
</html>`
}

const desktopAuth = createDesktopAuthService()

// Lightweight fixed-window throttle for unauthenticated desktop-auth endpoints.
const rateWindows = new Map<string, { count: number; resetAt: number }>()
function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const current = rateWindows.get(key)
  if (!current || current.resetAt <= now) {
    if (rateWindows.size > 5000) rateWindows.clear()
    rateWindows.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (current.count >= max) return false
  current.count += 1
  return true
}

function clientKey(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "local"
  )
}

function requireSameOrigin(req: Request) {
  const origin = req.headers.get("origin")
  if (origin && origin !== config.publicUrl) {
    throw new HttpError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed")
  }
}

async function resolveIdentity(req: Request): Promise<{ identity: Identity; cookie: string } | Response> {
  const bearer = bearerToken(req)
  if (bearer) {
    const auth = desktopAuth.authenticate(bearer)
    if (!auth) return errorResponse(401, "INVALID_TOKEN", "Desktop session is invalid or expired")
    return { identity: auth.identity, cookie: auth.cookie }
  }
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
  return { identity, cookie }
}

async function handleDesktopAuth(req: Request, url: URL, pathname: string): Promise<Response | null> {
  if (pathname === "/desktop-auth/authorize" && req.method === "GET") {
    try {
      const started = desktopAuth.startFlow({
        clientId: url.searchParams.get("client_id") ?? "",
        redirectUri: url.searchParams.get("redirect_uri") ?? "",
        codeChallenge: url.searchParams.get("code_challenge") ?? "",
        codeChallengeMethod: url.searchParams.get("code_challenge_method") ?? "",
        state: url.searchParams.get("state") ?? "",
      })
      return htmlResponse(authorizePage(started.state))
    } catch (error) {
      if (error instanceof HttpError) return htmlResponse(authErrorPage(error.message), error.status)
      logError("desktop authorize failed", { error: error instanceof Error ? error.message : String(error) })
      return htmlResponse(authErrorPage("The sign-in request could not be processed."), 500)
    }
  }

  if (pathname === "/desktop-auth/callback" && req.method === "GET") {
    const state = url.searchParams.get("state") ?? ""
    return htmlResponse(callbackPage(state))
  }

  if (pathname.startsWith("/api/desktop-auth/")) {
    if (!rateLimit(`desktop:${clientKey(req)}`, 240, 60_000)) {
      return errorResponse(429, "RATE_LIMITED", "Too many authentication requests; try again shortly")
    }
    const action = pathname.slice("/api/desktop-auth/".length)

    if (action === "approve" && req.method === "POST") {
      try {
        requireSameOrigin(req)
        const body = await readJson(req)
        const state = typeof body.state === "string" ? body.state : ""
        const { redirect } = await desktopAuth.completeFlow(state, req.headers.get("cookie") ?? "")
        return jsonResponse({ redirect })
      } catch (error) {
        if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message)
        throw error
      }
    }

    if (action === "deny" && req.method === "POST") {
      try {
        requireSameOrigin(req)
        const body = await readJson(req)
        const state = typeof body.state === "string" ? body.state : ""
        return jsonResponse(desktopAuth.denyFlow(state))
      } catch (error) {
        if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message)
        throw error
      }
    }

    if (action === "poll" && req.method === "GET") {
      const state = url.searchParams.get("state") ?? ""
      if (!state || state.length > 256) return errorResponse(400, "INVALID_AUTH_REQUEST", "state is required")
      return jsonResponse(desktopAuth.pollFlow(state))
    }

    if (action === "token" && req.method === "POST") {
      try {
        const body = await readJson(req)
        if (body.grant_type === "authorization_code") {
          const tokens = desktopAuth.exchangeCode({
            code: typeof body.code === "string" ? body.code : "",
            codeVerifier: typeof body.code_verifier === "string" ? body.code_verifier : "",
            clientId: typeof body.client_id === "string" ? body.client_id : "",
            redirectUri: typeof body.redirect_uri === "string" ? body.redirect_uri : "",
          })
          return jsonResponse(tokens)
        }
        if (body.grant_type === "refresh_token") {
          const tokens = await desktopAuth.refresh(
            typeof body.refresh_token === "string" ? body.refresh_token : "",
            typeof body.client_id === "string" ? body.client_id : undefined,
          )
          return jsonResponse(tokens)
        }
        return errorResponse(400, "UNSUPPORTED_GRANT_TYPE", "grant_type must be authorization_code or refresh_token")
      } catch (error) {
        if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message)
        throw error
      }
    }

    if (action === "session" && req.method === "GET") {
      const token = bearerToken(req)
      if (!token) return errorResponse(401, "INVALID_TOKEN", "Bearer token is required")
      try {
        return jsonResponse(desktopAuth.sessionInfo(token))
      } catch (error) {
        if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message)
        throw error
      }
    }

    if (action === "revoke" && req.method === "POST") {
      const body = await readJson(req).catch(() => ({} as Record<string, unknown>))
      const token = (typeof body.token === "string" && body.token) || bearerToken(req) || ""
      if (!token) return errorResponse(400, "VALIDATION_FAILED", "token is required")
      return jsonResponse(desktopAuth.revoke(token))
    }

    if (action === "logout" && req.method === "POST") {
      const body = await readJson(req).catch(() => ({} as Record<string, unknown>))
      const token = bearerToken(req) || (typeof body.refresh_token === "string" ? body.refresh_token : "") || ""
      if (!token) return errorResponse(401, "INVALID_TOKEN", "Bearer token is required")
      return jsonResponse(await desktopAuth.logout(token))
    }

    return errorResponse(404, "NOT_FOUND", "Unknown desktop authentication endpoint")
  }

  return null
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const pathname = url.pathname

  if (pathname === "/api/umba/health" && req.method === "GET") {
    const healthy = await runtimeHealthy()
    return jsonResponse({ status: healthy ? "ok" : "degraded", backai: healthy }, healthy ? 200 : 503)
  }

  const desktopAuthResponse = await handleDesktopAuth(req, url, pathname)
  if (desktopAuthResponse) return desktopAuthResponse

  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) {
    return proxyAuth(req, url)
  }

  if (pathname.startsWith("/api/umba/")) {
    const resolved = await resolveIdentity(req)
    if (resolved instanceof Response) return resolved
    return handleUmbaApi(req, url, resolved.identity, resolved.cookie)
  }

  if (req.method === "GET" || req.method === "HEAD") {
    const staticResponse = serveStatic(pathname)
    if (staticResponse) return staticResponse
  }

  return errorResponse(404, "NOT_FOUND", "Not found")
}

export { handle, desktopAuth }

let server: ReturnType<typeof Bun.serve> | null = null

if (import.meta.main) {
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

  const sweepTimer = setInterval(() => {
    try {
      desktopAuth.sweep()
    } catch (error) {
      logError("desktop auth sweep failed", { error: error instanceof Error ? error.message : String(error) })
    }
  }, 3600_000)
  sweepTimer.unref?.()

  logInfo("UMBA gateway listening", {
    url: `http://${config.host}:${config.port}`,
    publicUrl: config.publicUrl,
    backaiRuntime: config.backaiRuntimeUrl,
    backaiCustomerApp: config.backaiCustomerAppUrl,
    desktopAuth: "authorization_code+pkce",
    dataDir: config.dataDir,
  })

  const shutdown = () => {
    stopAllEngines()
    server?.stop(true)
    process.exit(0)
  }

  process.on("SIGTERM", shutdown)
  process.on("SIGINT", shutdown)
}
