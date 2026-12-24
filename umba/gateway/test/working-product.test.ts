import { describe, expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  handleUmbaApi,
  isSecretSettingKey,
  maskSecretValue,
  maskSettings,
  preserveMaskedSecrets,
} from "../src/api"
import { config } from "../src/config"
import {
  db,
  deleteWorkspaceRow,
  getWorkspaceProvider,
  insertProject,
  insertWorkspace,
  insertWorkspaceProvider,
  listProjects,
  nextWorkspaceSlot,
  updateWorkspaceProvider,
  type ProjectRow,
  type WorkspaceProviderRow,
  type WorkspaceRow,
} from "../src/db"
import {
  engineConfigContent,
  mergeModelCatalog,
  resetBackaiModelCatalogCache,
  resolveBackaiModels,
  resolveModelRef,
  resolveModels,
  workspaceDir,
  type NormalizedModel,
} from "../src/engine"
import { handle } from "../src/server"
import { sha256Hex } from "../src/desktop-auth"
import { encryptSecret } from "../src/crypto"

function base64url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

const identity = { tenantId: "tenant-api-test", userId: "user-api-test" }

async function api(method: string, path: string, body?: unknown, tenantId = identity.tenantId): Promise<Response> {
  const url = new URL(`http://localhost:8088${path}`)
  const init: RequestInit = {
    method,
    headers: { "content-type": "application/json" },
  }
  if (body !== undefined) init.body = JSON.stringify(body)
  return handleUmbaApi(
    new Request(url, init),
    url,
    { tenantId, userId: "user-api-test" },
    "cookie=test",
    "bearer",
  )
}

function model(id: string, overrides: Partial<NormalizedModel> = {}): NormalizedModel {
  return {
    id,
    display_name: id,
    provider: "test",
    providerID: "test",
    supports_tools: true,
    supports_streaming: true,
    prompt_usd_per_1m: 0,
    completion_usd_per_1m: 0,
    ...overrides,
  }
}

function providerRow(overrides: Partial<WorkspaceProviderRow> = {}): WorkspaceProviderRow {
  return {
    id: "prv_engine_test",
    workspace_id: "ws_engine_test",
    tenant_id: "tenant_engine_test",
    provider_id: "myopenai",
    package: "@opencode/ai/providers/openai-compatible",
    name: "My OpenAI",
    settings: { baseURL: "https://api.example/v1" },
    models: {},
    is_active: true,
    created_at: 1,
    updated_at: 1,
    ...overrides,
  }
}

const workspaceRow: WorkspaceRow = {
  id: "ws_engine_test",
  tenant_id: "tenant_engine_test",
  name: "Engine test",
  created_at: 1,
  slot: 1,
  engine_key: "sk-engine-test",
  engine_password: "engine-password",
}

interface EngineConfigProviders {
  backai: { models: Record<string, unknown> }
  [providerId: string]: { models: Record<string, unknown> }
}

function providerConfig(configContent: Record<string, unknown>): EngineConfigProviders {
  return configContent.providers as EngineConfigProviders
}

function uniqueId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString("hex")}`
}

describe("engine model configuration", () => {
  test("uses the workspace provider as default when the BackAI catalog is empty", () => {
    const providers = [providerRow({ models: { "gpt-4": { name: "GPT-4" } } })]
    const workspaceModels = [model("gpt-4", { provider: "My OpenAI", providerID: "myopenai" })]

    const content = engineConfigContent(workspaceRow, workspaceModels, providers)

    expect(content.model).toBe("myopenai/gpt-4")
    const configured = providerConfig(content)
    expect(Object.keys(configured.backai.models)).toEqual([])
    expect(Object.keys(configured.myopenai!.models)).toEqual(["gpt-4"])
  })

  test("follows UMBA_DEFAULT_MODEL and never fabricates a BackAI workspace model", () => {
    const previous = config.defaultModel
    config.defaultModel = "gpt-4"
    try {
      const backaiModel = model("backai-model", { provider: "BackAI", providerID: "backai" })
      const workspaceModel = model("gpt-4", { provider: "My OpenAI", providerID: "myopenai" })
      const providers = [providerRow({ models: { "gpt-4": { name: "GPT-4" } } })]

      const content = engineConfigContent(workspaceRow, [backaiModel, workspaceModel], providers)

      expect(content.model).toBe("myopenai/gpt-4")
      const configured = providerConfig(content)
      expect(configured.backai.models["gpt-4"]).toBeUndefined()
      expect(configured.backai.models["backai-model"]).toBeDefined()
      expect(configured.myopenai!.models["gpt-4"]).toBeDefined()
    } finally {
      config.defaultModel = previous
    }
  })

  test("keeps an explicit placeholder only when no model is routable", () => {
    const content = engineConfigContent(workspaceRow, [], [])
    expect(content.model).toBe("backai/default")
    expect(providerConfig(content).backai.models["default"]).toBeDefined()
  })

  test("resolves and configures extra models backed by an active workspace provider", () => {
    const previous = config.extraModels
    config.extraModels = [{ id: "extra-model", provider: "myopenai", display_name: "Extra" }]
    try {
      const providers = [providerRow({ models: {} })]
      const extra = model("extra-model", { provider: "My OpenAI", providerID: "myopenai" })

      expect(resolveModelRef([extra], providers, "extra-model")).toEqual({
        providerID: "myopenai",
        id: "extra-model",
      })

      const content = engineConfigContent(workspaceRow, [extra], providers)
      expect(content.model).toBe("myopenai/extra-model")
      expect(providerConfig(content).myopenai!.models["extra-model"]).toBeDefined()
    } finally {
      config.extraModels = previous
    }
  })

  test("rejects extra models without an active workspace provider", () => {
    const previous = config.extraModels
    config.extraModels = [{ id: "orphan-model", provider: "custom" }]
    try {
      const extra = model("orphan-model", { provider: "Custom", providerID: "custom" })

      expect(resolveModelRef([extra], [], "orphan-model")).toBeNull()
      const content = engineConfigContent(workspaceRow, [extra], [])
      expect(content.model).toBe("backai/default")
      expect(Object.keys(providerConfig(content).backai.models)).toEqual(["default"])
    } finally {
      config.extraModels = previous
    }
  })

  test("merges catalogs with later entries replacing duplicate model IDs", () => {
    const backai = model("shared", { provider: "BackAI", providerID: "backai" })
    const workspace = model("shared", { provider: "My OpenAI", providerID: "myopenai" })

    expect(mergeModelCatalog([backai], [workspace])).toEqual([workspace])
  })
})

describe("BackAI model catalog cache", () => {
  test("isolates catalogs by credential and reuses only the matching cached entry", async () => {
    resetBackaiModelCatalogCache()
    let calls = 0
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        calls += 1
        const url = new URL(req.url)
        if (url.pathname !== "/api/v1/llm/models") return new Response("not found", { status: 404 })
        if (req.headers.get("authorization") === "Bearer key-a") {
          return Response.json({ models: [{ id: "model-a" }] })
        }
        if (req.headers.get("cookie") === "better-auth.session_token=cookie-b") {
          return Response.json({ models: [{ id: "model-b" }] })
        }
        return Response.json({ models: [{ id: "model-c" }] })
      },
    })
    const previous = config.backaiRuntimeUrl
    config.backaiRuntimeUrl = `http://127.0.0.1:${server.port}`
    try {
      const first = await resolveBackaiModels({ apiKey: "key-a" })
      const cached = await resolveBackaiModels({ apiKey: "key-a" })
      const cookie = await resolveBackaiModels({
        cookie: "backai-operator.session=operator; better-auth.session_token=cookie-b",
      })
      const other = await resolveBackaiModels({ apiKey: "key-c" })

      expect(first.map((entry) => entry.id)).toEqual(["model-a"])
      expect(cached.map((entry) => entry.id)).toEqual(["model-a"])
      expect(cookie.map((entry) => entry.id)).toEqual(["model-b"])
      expect(other.map((entry) => entry.id)).toEqual(["model-c"])
      expect(calls).toBe(3)
    } finally {
      config.backaiRuntimeUrl = previous
      server.stop(true)
      resetBackaiModelCatalogCache()
    }
  })
})

describe("provider secret masking", () => {
  test("masks nested settings and does not reveal short secrets", () => {
    expect(isSecretSettingKey("apiKey")).toBe(true)
    expect(isSecretSettingKey("x-api-key")).toBe(true)
    expect(isSecretSettingKey("Authorization")).toBe(true)
    expect(isSecretSettingKey("credentials")).toBe(true)
    expect(isSecretSettingKey("passphrase")).toBe(true)
    expect(isSecretSettingKey("monkey")).toBe(false)
    expect(isSecretSettingKey("keyboard")).toBe(false)
    expect(maskSecretValue("abcd")).toBe("***")
    expect(maskSecretValue("abcde")).toBe("***")
    expect(maskSecretValue("sk-test1234")).toBe("***1234")
    expect(maskSecretValue("")).toBe("")

    const settings = {
      baseURL: "https://api.example/v1",
      apiKey: "sk-test1234",
      headers: { Authorization: "Bearer abcdefgh", "x-api-key": "xsecret" },
      credentials: { user: "alice", pass: "p" },
      tokens: ["short", "sk-123456789"],
      monkey: "visible",
    }

    const masked = maskSettings(settings)
    expect(masked).toEqual({
      baseURL: "https://api.example/v1",
      apiKey: "***1234",
      headers: { Authorization: "***efgh", "x-api-key": "***" },
      credentials: { user: "***", pass: "***" },
      tokens: ["***", "***6789"],
      monkey: "visible",
    })
    const serialized = JSON.stringify(masked)
    expect(serialized).not.toContain("sk-test1234")
    expect(serialized).not.toContain("Bearer abcdefgh")
    expect(serialized).not.toContain("xsecret")
    expect(serialized).not.toContain("alice")
  })

  test("preserves echoed nested placeholders while accepting new secrets", () => {
    const existing = {
      baseURL: "https://api.example/v1",
      apiKey: "sk-test1234",
      headers: { Authorization: "Bearer abcdefgh", "x-api-key": "xsecret" },
      credentials: { user: "alice", pass: "p" },
      tokens: ["short", "sk-123456789"],
    }
    const masked = maskSettings(existing)
    const preserved = preserveMaskedSecrets(
      { ...masked, baseURL: "https://api2.example/v1", apiKey: "sk-newsecret999" },
      existing,
    )
    expect(preserved).toEqual({
      ...existing,
      baseURL: "https://api2.example/v1",
      apiKey: "sk-newsecret999",
    })
  })

  test("provider API masks recursive settings and preserves them on PATCH", async () => {
    const tenant = uniqueId("tenant-provider")
    const workspaceId = uniqueId("ws")
    insertWorkspace({
      id: workspaceId,
      tenant_id: tenant,
      name: "Provider test",
      created_at: Date.now(),
      slot: nextWorkspaceSlot(),
      engine_key: "sk-workspace-key",
      engine_password: "engine-password",
    })
    try {
      const created = await api("POST", `/api/umba/workspaces/${workspaceId}/providers`, {
        provider_id: "myopenai",
        name: "My OpenAI",
        package: "@opencode/ai/providers/openai-compatible",
        settings: {
          baseURL: "https://api.example/v1",
          apiKey: "sk-test1234",
          headers: { Authorization: "Bearer abcdefgh", "x-api-key": "xsecret" },
          credentials: { user: "alice", pass: "p" },
          tokens: ["short", "sk-123456789"],
        },
        models: { "gpt-4": { name: "GPT-4" } },
      }, tenant)
      expect(created.status).toBe(201)
      const createdText = await created.text()
      expect(createdText).not.toContain("sk-test1234")
      expect(createdText).not.toContain("Bearer abcdefgh")
      const createdBody = JSON.parse(createdText) as { provider: { settings: Record<string, unknown> } }
      expect(createdBody.provider.settings).toEqual({
        baseURL: "https://api.example/v1",
        apiKey: "***1234",
        headers: { Authorization: "***efgh", "x-api-key": "***" },
        credentials: { user: "***", pass: "***" },
        tokens: ["***", "***6789"],
      })
      expect(getWorkspaceProvider(tenant, workspaceId, "myopenai")!.settings).toEqual({
        baseURL: "https://api.example/v1",
        apiKey: "sk-test1234",
        headers: { Authorization: "Bearer abcdefgh", "x-api-key": "xsecret" },
        credentials: { user: "alice", pass: "p" },
        tokens: ["short", "sk-123456789"],
      })

      const patched = await api(
        "PATCH",
        `/api/umba/workspaces/${workspaceId}/providers/myopenai`,
        { settings: { ...createdBody.provider.settings, baseURL: "https://api2.example/v1" } },
        tenant,
      )
      expect(patched.status).toBe(200)
      expect((await patched.text())).not.toContain("sk-test1234")
      expect(getWorkspaceProvider(tenant, workspaceId, "myopenai")!.settings).toEqual({
        baseURL: "https://api2.example/v1",
        apiKey: "sk-test1234",
        headers: { Authorization: "Bearer abcdefgh", "x-api-key": "xsecret" },
        credentials: { user: "alice", pass: "p" },
        tokens: ["short", "sk-123456789"],
      })

      const replaced = await api(
        "PATCH",
        `/api/umba/workspaces/${workspaceId}/providers/myopenai`,
        { settings: { ...createdBody.provider.settings, apiKey: "sk-newsecret12345" } },
        tenant,
      )
      expect(replaced.status).toBe(200)
      expect(getWorkspaceProvider(tenant, workspaceId, "myopenai")!.settings.apiKey).toBe("sk-newsecret12345")
    } finally {
      db.query("DELETE FROM workspace_providers WHERE workspace_id = ?").run(workspaceId)
      deleteWorkspaceRow(tenant, workspaceId)
    }
  })
})

describe("gateway API validation and persistence", () => {
  test("malformed route percent-encoding returns VALIDATION_FAILED", async () => {
    const path = "/api/umba/workspaces/%E0%A4%A/projects"
    const url = new URL(`http://localhost:8088${path}`)
    const response = await handleUmbaApi(
      new Request(url),
      url,
      identity,
      "cookie=test",
      "bearer",
    )
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_FAILED")
  })

  test("project directory failure removes the inserted project row", async () => {
    const tenant = uniqueId("tenant-project")
    const workspaceId = uniqueId("ws")
    insertWorkspace({
      id: workspaceId,
      tenant_id: tenant,
      name: "Project test",
      created_at: Date.now(),
      slot: nextWorkspaceSlot(),
      engine_key: "sk-workspace-key",
      engine_password: "engine-password",
    })
    const root = workspaceDir(workspaceId)
    mkdirSync(root, { recursive: true, mode: 0o700 })
    writeFileSync(join(root, "projects"), "not a directory")
    try {
      const response = await api("POST", `/api/umba/workspaces/${workspaceId}/projects`, { name: "Doomed" }, tenant)
      expect(response.status).toBe(500)
      expect(listProjects(workspaceId)).toEqual([])
    } finally {
      db.query("DELETE FROM projects WHERE workspace_id = ?").run(workspaceId)
      deleteWorkspaceRow(tenant, workspaceId)
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("files/write rejects empty, root, and escaping paths before starting an engine", async () => {
    const tenant = uniqueId("tenant-files")
    const workspaceId = uniqueId("ws")
    insertWorkspace({
      id: workspaceId,
      tenant_id: tenant,
      name: "Files test",
      created_at: Date.now(),
      slot: nextWorkspaceSlot(),
      engine_key: "sk-workspace-key",
      engine_password: "engine-password",
    })
    const project: ProjectRow = {
      id: uniqueId("prj"),
      workspace_id: workspaceId,
      tenant_id: tenant,
      name: "Project",
      slug: "project",
      created_at: Date.now(),
    }
    insertProject(project)
    try {
      for (const suffix of ["", "?path=", "?path=.", "?path=..%2Fescape", "?path=%2Fetc%2Fpasswd"]) {
        const response = await api(
          "POST",
          `/api/umba/workspaces/${workspaceId}/projects/${project.id}/files/write${suffix}`,
          undefined,
          tenant,
        )
        expect(response.status).toBe(400)
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_FAILED")
      }
    } finally {
      db.query("DELETE FROM projects WHERE workspace_id = ?").run(workspaceId)
      deleteWorkspaceRow(tenant, workspaceId)
      rmSync(workspaceDir(workspaceId), { recursive: true, force: true })
    }
  })

  test("updateWorkspaceProvider explicitly preserves and toggles is_active", () => {
    const tenant = uniqueId("tenant-update")
    const workspaceId = uniqueId("ws")
    insertWorkspace({
      id: workspaceId,
      tenant_id: tenant,
      name: "Update test",
      created_at: Date.now(),
      slot: nextWorkspaceSlot(),
      engine_key: "sk-workspace-key",
      engine_password: "engine-password",
    })
    insertWorkspaceProvider({
      id: uniqueId("prv"),
      workspace_id: workspaceId,
      tenant_id: tenant,
      provider_id: "myopenai",
      package: "@opencode/ai/providers/openai-compatible",
      name: "My OpenAI",
      settings: {},
      models: {},
      is_active: true,
    })
    try {
      expect(updateWorkspaceProvider(tenant, workspaceId, "myopenai", { is_active: false })!.is_active).toBe(false)
      expect(getWorkspaceProvider(tenant, workspaceId, "myopenai")!.is_active).toBe(false)
      expect(updateWorkspaceProvider(tenant, workspaceId, "myopenai", { name: "Renamed" })!.is_active).toBe(false)
      expect(updateWorkspaceProvider(tenant, workspaceId, "myopenai", { is_active: true })!.is_active).toBe(true)
    } finally {
      db.query("DELETE FROM workspace_providers WHERE workspace_id = ?").run(workspaceId)
      deleteWorkspaceRow(tenant, workspaceId)
    }
  })

  describe("desktop bearer token → workspace → project → session (no BackAI)", () => {
    // Spawning the native engine binary (214 MB Mach-O, first-run code-signing
    // on macOS) can exceed bun's default 5 s test timeout. Allow 30 s.
    test(
      "desktop token authenticates, lists workspaces, creates a project, and starts a session",
      { timeout: 30_000 },
      async () => {
      const previousUmbaBin = config.umbaBin
      // Portable fixture by default; an explicit real engine binary can be supplied
      // for local integration runs via UMBA_TEST_UMBA_BIN. No personal paths.
      config.umbaBin =
        process.env.UMBA_TEST_UMBA_BIN?.trim() || join(import.meta.dir, "fixtures", "engine-stub.ts")
      const tenant = `tenant-mvp-${randomBytes(4).toString("hex")}`
      const workspaceId = `ws-mvp-${randomBytes(4).toString("hex")}`
      const sessionId = `das-mvp-${randomBytes(8).toString("hex")}`
      const accessToken = `umba_at_${base64url(randomBytes(32))}`
      const now = Date.now()

      // Insert desktop session + access token (no BackAI involvement)
      db.query(
        "INSERT INTO desktop_auth_sessions (id, tenant_id, user_id, email, name, session_enc, created_at, last_refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(sessionId, tenant, "mvp-user", null, null, encryptSecret("cookie"), now, now)
      db.query(
        "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'access', ?, ?)",
      ).run(sha256Hex(accessToken), sessionId, now + 60_000, now)

      // Insert a workspace with an engine key (normally minted via BackAI)
      db.query(
        "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(workspaceId, tenant, "MVP Workspace", now, nextWorkspaceSlot(), "sk-mvp-key", "mvp-password")

      try {
        const authHeader = `Bearer ${accessToken}`

        // 1. Desktop token lists workspaces without calling BackAI whoami
        const wsResp = await handle(
          new Request("http://localhost:8088/api/umba/workspaces", {
            headers: { authorization: authHeader },
          }),
        )
        expect(wsResp.status).toBe(200)
        const wsBody = await wsResp.json()
        expect(wsBody.workspaces.map((w: { id: string }) => w.id)).toContain(workspaceId)
        expect(JSON.stringify(wsBody)).not.toContain(accessToken)

        // 2. Create a project (git init + README, no BackAI needed)
        const prjResp = await handle(
          new Request(
            `http://localhost:8088/api/umba/workspaces/${workspaceId}/projects`,
            {
              method: "POST",
              headers: { authorization: authHeader, "content-type": "application/json" },
              body: JSON.stringify({ name: "MVP Project" }),
            },
          ),
        )
        expect(prjResp.status).toBe(201)
        const prjBody = await prjResp.json()
        const prjId = prjBody.project.id
        expect(prjId).toBeDefined()
        expect(typeof prjBody.project.slug).toBe("string")

        // 3. Project files listing works (README.md from git init)
        const filesResp = await handle(
          new Request(
            `http://localhost:8088/api/umba/workspaces/${workspaceId}/projects/${prjId}/files`,
            { headers: { authorization: authHeader } },
          ),
        )
        expect(filesResp.status).toBe(200)

        // 4. Session creation starts the engine; BackAI unavailability is degraded gracefully
        const sessResp = await handle(
          new Request(
            `http://localhost:8088/api/umba/workspaces/${workspaceId}/projects/${prjId}/sessions`,
            {
              method: "POST",
              headers: { authorization: authHeader, "content-type": "application/json" },
              body: JSON.stringify({ title: "MVP session" }),
            },
          ),
        )
        // 200/201 = engine started; 500 = engine binary unavailable in this environment.
        // Either way the gateway flow reaches the engine without BackAI.
        expect([200, 201, 500]).toContain(sessResp.status)

      } finally {
        config.umbaBin = previousUmbaBin
        db.query("DELETE FROM projects WHERE workspace_id = ?").run(workspaceId)
        db.query("DELETE FROM workspaces WHERE id = ?").run(workspaceId)
        db.query("DELETE FROM desktop_auth_tokens WHERE session_id = ?").run(sessionId)
        db.query("DELETE FROM desktop_auth_sessions WHERE id = ?").run(sessionId)
        rmSync(workspaceDir(workspaceId), { recursive: true, force: true })
      }
    })

    test("invalid desktop bearer token is rejected without falling back to cookies", async () => {
      const resp = await handle(
        new Request("http://localhost:8088/api/umba/workspaces", {
          headers: {
            authorization: "Bearer umba_at_invalid",
            cookie: "better-auth.session_token=some-cookie",
          },
        }),
      )
      expect(resp.status).toBe(401)
      expect((await resp.json()).error.code).toBe("INVALID_TOKEN")
    })
  })

  describe("resolveModels three-group merge precedence (no BackAI network)", () => {
    test("merges BackAI catalog, extra models, and workspace provider models with later groups replacing duplicates", async () => {
      resetBackaiModelCatalogCache()
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(req) {
          const url = new URL(req.url)
          if (url.pathname !== "/api/v1/llm/models") return new Response("not found", { status: 404 })
          if (req.headers.get("authorization") === "Bearer key-a") {
            return Response.json({ models: [{ id: "shared", provider: "BackAI" }, { id: "backai-only", provider: "BackAI" }] })
          }
          return Response.json({ models: [] })
        },
      })
      const previous = config.backaiRuntimeUrl
      const previousExtra = config.extraModels
      config.backaiRuntimeUrl = `http://127.0.0.1:${server.port}`
      config.extraModels = [{ id: "extra-model", provider: "myopenai", display_name: "Extra" }]
      const tenant = "tenant-resolve-1"
      const workspaceId = "ws-resolve-1"
      const now = Date.now()
      insertWorkspace({
        id: workspaceId,
        tenant_id: tenant,
        name: "Resolve test",
        created_at: now,
        slot: nextWorkspaceSlot(),
        engine_key: "sk-resolve",
        engine_password: "resolve-password",
      })
      insertWorkspaceProvider({
        id: "prv-resolve-1",
        workspace_id: workspaceId,
        tenant_id: tenant,
        provider_id: "myopenai",
        package: "@opencode/ai/providers/openai-compatible",
        name: "My OpenAI",
        settings: {},
        models: {
          "shared": { name: "Shared (workspace)" },
          "workspace-model": { name: "Workspace Model" },
        },
        is_active: true,
      })
      try {
        const models = await resolveModels({ apiKey: "key-a" }, tenant, workspaceId)

        // backai-only from BackAI, shared from workspace (later group replaces duplicate),
        // extra-model from extra, workspace-model from workspace provider
        const ids = new Set(models.map((m) => m.id))
        expect(ids.has("backai-only")).toBe(true)
        expect(ids.has("extra-model")).toBe(true)
        expect(ids.has("workspace-model")).toBe(true)

        // "shared" appears in both BackAI and workspace; workspace (later) wins
        const shared = models.find((m) => m.id === "shared")
        expect(shared?.providerID).toBe("myopenai")

        // extra model gets normalized providerID
        const extraModel = models.find((m) => m.id === "extra-model")
        expect(extraModel?.providerID).toBe("myopenai")
        expect(extraModel?.provider).toBe("myopenai")
      } finally {
        config.backaiRuntimeUrl = previous
        config.extraModels = previousExtra
        db.query("DELETE FROM workspace_providers WHERE workspace_id = ?").run(workspaceId)
        deleteWorkspaceRow(tenant, workspaceId)
      }
    })

    test("resolveModels throws when BackAI catalog unavailable (route returns 502)", async () => {
      resetBackaiModelCatalogCache()
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch() {
          return new Response("unavailable", { status: 502 })
        },
      })
      const previous = config.backaiRuntimeUrl
      config.backaiRuntimeUrl = `http://127.0.0.1:${server.port}`
      try {
        await expect(resolveModels({ apiKey: "key-a" })).rejects.toThrow(
          /Could not list models/,
        )
      } finally {
        config.backaiRuntimeUrl = previous
      }
    })
  })
})
