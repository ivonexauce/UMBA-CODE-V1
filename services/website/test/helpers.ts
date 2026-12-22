import { spawn, type ChildProcess } from "node:child_process"
import { access } from "node:fs/promises"
import { createServer } from "node:net"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
export const distDir = join(projectRoot, "dist")

// Capture the real Node/Bun fetch before any test installs a cookie-aware wrapper.
const realFetch = globalThis.fetch.bind(globalThis)
export const rawFetch = realFetch

export async function ensureDistBuilt(): Promise<void> {
  try {
    await access(join(distDir, "index.html"))
  } catch {
    throw new Error('dist/index.html is missing. Run "bun run build" before running the tests.')
  }
}

export function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") {
        server.close()
        reject(new Error("Could not allocate a local port"))
        return
      }
      const port = address.port
      server.close((error) => (error ? reject(error) : resolvePort(port)))
    })
  })
}

export interface WebsiteServer {
  url: string
  port: number
  close: () => Promise<void>
}

export async function startWebsiteServer(options: { gatewayOrigin?: string } = {}): Promise<WebsiteServer> {
  await ensureDistBuilt()
  const port = await getFreePort()
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), HOST: "127.0.0.1", UMBA_DIST_DIR: distDir }
  if (options.gatewayOrigin) env.UMBA_GATEWAY_ORIGIN = options.gatewayOrigin
  else delete env.UMBA_GATEWAY_ORIGIN

  const child = spawn(process.env.NODE_BIN || "node", [join(projectRoot, "server.mjs")], {
    cwd: projectRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  })
  let stdout = ""
  let stderr = ""
  child.stdout.setEncoding("utf8")
  child.stderr.setEncoding("utf8")
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk
  })
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk
  })

  const url = `http://127.0.0.1:${port}`
  try {
    await waitForServer(child, url, () => ({ stdout, stderr }))
  } catch (error) {
    child.kill("SIGKILL")
    throw error
  }

  return {
    url,
    port,
    close: () => stopChild(child),
  }
}

async function waitForServer(child: ChildProcess, url: string, logs: () => { stdout: string; stderr: string }): Promise<void> {
  let exited = false
  child.once("exit", () => {
    exited = true
  })
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (exited) {
      const { stdout, stderr } = logs()
      throw new Error(`Website server exited before it was ready.\nstdout: ${stdout}\nstderr: ${stderr}`)
    }
    try {
      const response = await realFetch(`${url}/robots.txt`)
      if (response.ok) return
    } catch {
      // Server is still starting.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100))
  }
  const { stdout, stderr } = logs()
  throw new Error(`Website server did not become ready at ${url}.\nstdout: ${stdout}\nstderr: ${stderr}`)
}

function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return Promise.resolve()
  return new Promise((resolveClose) => {
    const timeout = setTimeout(() => {
      child.kill("SIGKILL")
      resolveClose()
    }, 3000)
    child.once("exit", () => {
      clearTimeout(timeout)
      resolveClose()
    })
    child.kill("SIGTERM")
  })
}

export interface CookieClient {
  fetch: typeof fetch
  cookieHeader: () => string
  clearCookies: () => void
}

// Resolves the website's relative /api requests against the local server and
// keeps a cookie jar. This lets the real src/lib/api.ts client run under Bun.
export function createCookieClient(baseUrl: string): CookieClient {
  const jar = new Map<string, string>()

  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    const target = rawUrl.startsWith("/") ? `${baseUrl}${rawUrl}` : rawUrl
    const headers = new Headers(init?.headers)
    if (jar.size > 0 && !headers.has("cookie")) {
      headers.set(
        "cookie",
        Array.from(jar.entries())
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
      )
    }
    const response = await realFetch(target, { ...init, headers })
    const setCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : []
    for (const cookie of setCookies) {
      const pair = cookie.split(";", 1)[0] ?? ""
      const index = pair.indexOf("=")
      if (index === -1) continue
      const name = pair.slice(0, index).trim()
      const value = pair.slice(index + 1).trim()
      if (!value || /max-age=0/i.test(cookie)) jar.delete(name)
      else jar.set(name, value)
    }
    return response
  }

  return {
    fetch: wrapped as typeof fetch,
    cookieHeader: () =>
      Array.from(jar.entries())
        .map(([name, value]) => `${name}=${value}`)
        .join("; "),
    clearCookies: () => jar.clear(),
  }
}
