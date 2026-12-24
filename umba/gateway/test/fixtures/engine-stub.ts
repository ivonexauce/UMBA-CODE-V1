#!/usr/bin/env bun
/**
 * Portable engine fixture for gateway tests.
 *
 * Implements the minimal OpenCode-compatible HTTP surface that the gateway's
 * engine lifecycle and project/session routes depend on:
 *   /api/info, /api/model, /api/fs/list, POST /api/session.
 *
 * The test selects this fixture via `config.umbaBin` unless an explicit
 * `UMBA_TEST_UMBA_BIN` executable is configured. No personal paths are needed.
 */
const args = Bun.argv.slice(2)
const portIndex = args.indexOf("--port")
const port = portIndex >= 0 ? Number(args[portIndex + 1]) : 0
if (!Number.isInteger(port) || port <= 0) {
  console.error("engine-stub: --port <positive integer> is required")
  process.exit(1)
}

const base = `http://127.0.0.1:${port}`
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })

Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(request) {
    const url = new URL(request.url)
    if (url.pathname === "/api/info") {
      return json({
        version: "fixture",
        pid: process.pid,
        hostname: "localhost",
        urls: [base],
        paths: { tmp: "/tmp" },
        capabilities: { persistentPty: false },
      })
    }
    if (url.pathname === "/api/model") {
      return json({ data: [{ id: "fixture-model", providerID: "fixture", name: "Fixture Model" }] })
    }
    if (url.pathname === "/api/fs/list") {
      return json({ data: [{ name: "README.md", type: "file", size: 12 }] })
    }
    if (url.pathname === "/api/session" && request.method === "POST") {
      return json({ data: { id: "ses_fixture", type: "session", cost: 0, tokens: {} } }, 201)
    }
    return json({ data: [] })
  },
})
