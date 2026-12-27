import { describe, expect, test } from "bun:test"
import { FIXTURE_PASSWORD, FIXTURE_USER } from "./fixture-gateway"
import { bootApp, type BootedApp, type DomApp } from "./dom"
import { createProvider, listWorkspaces, signInWithEmail } from "../src/lib/api"

async function bootSignedIn(options: Parameters<typeof bootApp>[0] = {}): Promise<BootedApp> {
  const app = await bootApp(options)
  await signInWithEmail(FIXTURE_USER.email, FIXTURE_PASSWORD)
  return app
}

async function submitClosest(dom: DomApp, element: Element): Promise<void> {
  const form = element.closest("form")
  if (!form) throw new Error("Element is not inside a form")
  await dom.submit(form)
}

function assertNoBrowserStorage(): void {
  expect(localStorage.length).toBe(0)
  expect(sessionStorage.length).toBe(0)
  expect(document.cookie).toBe("")
}

describe("Console workspaces and projects", () => {
  test("creates a workspace, selects it, validates and creates a project, with no browser storage writes", async () => {
    const app = await bootSignedIn()
    try {
      const dom = app.dom
      await dom.mount("/console/projects")
      await dom.waitForText("No projects in this workspace")
      const workspaceSelect = document.querySelector("#workspace-select-projects") as HTMLSelectElement
      expect(workspaceSelect.value).toBe("ws_fixture_1")

      const workspaceInput = document.querySelector("#new-workspace-name")!
      await submitClosest(dom, workspaceInput)
      await dom.waitForText("Workspace name must be between 2 and 60 characters.")
      await dom.setValue(workspaceInput, "Platform team")
      await submitClosest(dom, workspaceInput)
      await dom.waitForText("Workspace “Platform team” created and selected.")
      await dom.waitFor(() => (document.querySelector("#workspace-select-projects") as HTMLSelectElement).value === "ws_fixture_2", "new workspace selected")
      await dom.waitForText("Projects in Platform team")
      await dom.waitForText("No projects in this workspace")
      expect(app.gateway!.state.workspaces.map((workspace) => workspace.name)).toEqual(["Default workspace", "Platform team"])

      const projectInput = document.querySelector("#new-project-name")!
      await submitClosest(dom, projectInput)
      await dom.waitForText("Project name must be between 1 and 60 characters.")
      await dom.setValue(projectInput, "Checkout Service")
      await submitClosest(dom, projectInput)
      await dom.waitForText("Project “Checkout Service” created in Platform team.")
      await dom.waitForText("checkout-service")
      const table = document.querySelector(".console-main .data-table")
      expect(table?.textContent).toContain("Checkout Service")
      expect(table?.textContent).toContain("checkout-service")
      expect(table?.querySelectorAll("button").length).toBe(0)
      expect(app.gateway!.state.projects).toHaveLength(1)
      expect(app.gateway!.state.projects[0]).toMatchObject({
        workspace_id: "ws_fixture_2",
        name: "Checkout Service",
        slug: "checkout-service",
      })
      assertNoBrowserStorage()
    } finally {
      await app.close()
    }
  })
})

describe("Console workspace providers", () => {
  test("validates input, adds a provider, preserves masked secrets through edit, toggles active state and deletes", async () => {
    const app = await bootSignedIn()
    const providerSecret = "sk-fixture-provider-1234"
    try {
      const dom = app.dom
      await dom.mount("/console/providers")
      await dom.waitForText("No workspace providers configured")

      const providerId = document.querySelector("#provider-id")!
      const providerName = document.querySelector("#provider-name")!
      const providerPackage = document.querySelector("#provider-package")!
      const providerSettings = document.querySelector("#provider-settings")!
      const providerModels = document.querySelector("#provider-models")!
      const createForm = providerId.closest("form")!

      await dom.submit(createForm)
      await dom.waitForText("Provider ID must be a lowercase slug (letters, numbers, hyphens), starting with a letter or number.")
      await dom.setValue(providerId, "backai")
      await dom.setValue(providerPackage, "@opencode/ai/providers/openai-compatible")
      await dom.submit(createForm)
      await dom.waitForText('The provider ID "backai" is reserved by the engine.')
      await dom.setValue(providerId, "my-openai")
      await dom.setValue(providerPackage, "not-a-valid-package")
      await dom.submit(createForm)
      await dom.waitForText('Provider package must match "@opencode/ai/providers/<name>".')
      await dom.setValue(providerPackage, "@opencode/ai/providers/openai-compatible")
      await dom.setValue(providerSettings, "{broken-json")
      await dom.submit(createForm)
      await dom.waitForText("Settings is not valid JSON.")
      await dom.setValue(providerSettings, "[]")
      await dom.submit(createForm)
      await dom.waitForText("Settings must be a JSON object.")
      await dom.setValue(providerSettings, "{}")
      await dom.setValue(providerModels, '{"ok-model":"not-an-object"}')
      await dom.submit(createForm)
      await dom.waitForText('Model “ok-model” must map to a JSON object such as {"name":"Model label"}.')

      const initialSettingsJson = JSON.stringify(
        { apiKey: providerSecret, baseURL: "https://api.example.test/v1", timeout: 2500 },
        null,
        2,
      )
      const initialModelsJson = JSON.stringify(
        { "fixture-model": { name: "Fixture Model", capabilities: { tools: true } } },
        null,
        2,
      )
      await dom.setValue(providerId, "my-openai")
      await dom.setValue(providerName, "My OpenAI")
      await dom.setValue(providerSettings, initialSettingsJson)
      await dom.setValue(providerModels, initialModelsJson)
      await dom.submit(createForm)
      await dom.waitForText("Provider “My OpenAI” added.")
      await dom.waitForText("***1234")
      const card = document.querySelector(".provider-card")
      expect(card?.textContent).toContain("My OpenAI")
      expect(card?.textContent).toContain("my-openai")
      expect(card?.textContent).toContain("@opencode/ai/providers/openai-compatible")
      expect(card?.textContent).toContain("Active")
      expect(card?.textContent).toContain("1 declared model")
      expect(card?.textContent).toContain("Fixture Model")
      expect(card?.textContent).not.toContain(providerSecret)
      expect(app.gateway!.state.providers[0]!.settings.apiKey).toBe(providerSecret)
      const createRequest = app.gateway!.requests.find(
        (request) => request.method === "POST" && request.path === "/api/umba/workspaces/ws_fixture_1/providers",
      )
      expect(JSON.stringify(createRequest?.body)).toContain(providerSecret)
      expect(app.gateway!.requests.some((request) => request.path === "/api/umba/workspaces/ws_fixture_1/providers/my-openai")).toBe(false)

      await dom.click(document.querySelector('button[aria-label="Edit My OpenAI"]')!)
      const editForm = document.querySelector(".provider-edit") as HTMLFormElement
      expect(editForm).not.toBeNull()
      const editName = document.querySelector("#edit-name-prv_fixture_1")!
      const editSettings = document.querySelector("#edit-settings-prv_fixture_1") as HTMLTextAreaElement
      const editModels = document.querySelector("#edit-models-prv_fixture_1") as HTMLTextAreaElement
      expect(editSettings.value).toContain("***1234")
      expect(editSettings.value).not.toContain(providerSecret)
      const maskedSettingsJson = editSettings.value

      await dom.setValue(editName, "")
      await dom.submit(editForm)
      await dom.waitForText("Display name must be between 1 and 100 characters when updating a provider.")
      await dom.setValue(editName, "My Renamed Provider")
      await dom.setValue(editSettings, "{not-json")
      await dom.submit(editForm)
      await dom.waitForText("Settings is not valid JSON.")
      const updatedSettingsText = maskedSettingsJson.replace("https://api.example.test/v1", "https://api.example.test/v2")
      expect(updatedSettingsText).toContain("***1234")
      expect(updatedSettingsText).toContain("https://api.example.test/v2")
      await dom.setValue(editSettings, updatedSettingsText)
      await dom.submit(editForm)
      await dom.waitForText("Provider “My Renamed Provider” updated.")
      await dom.waitForGone("Provider “My OpenAI” updated.")
      const updatedProvider = app.gateway!.state.providers[0]!
      expect(updatedProvider.name).toBe("My Renamed Provider")
      expect(updatedProvider.settings.apiKey).toBe(providerSecret)
      expect(updatedProvider.settings.baseURL).toBe("https://api.example.test/v2")
      expect(app.gateway!.requests.some((request) => request.method === "PATCH" && request.path.endsWith("/providers/my-openai"))).toBe(true)
      const renamedCard = document.querySelector(".provider-card")
      expect(renamedCard?.textContent).toContain("My Renamed Provider")
      expect(renamedCard?.textContent).toContain("***1234")
      expect(renamedCard?.textContent).not.toContain(providerSecret)

      await dom.click(document.querySelector('button[aria-label="Deactivate My Renamed Provider"]')!)
      await dom.waitForText("Provider “My Renamed Provider” is now inactive.")
      await dom.waitFor(() => document.querySelector('button[aria-label="Activate My Renamed Provider"]') !== null, "activate button")
      expect(document.querySelector(".provider-card .badge")?.textContent).toBe("Inactive")
      expect(app.gateway!.state.providers[0]!.is_active).toBe(false)
      await dom.click(document.querySelector('button[aria-label="Activate My Renamed Provider"]')!)
      await dom.waitForText("Provider “My Renamed Provider” is now active.")
      expect(app.gateway!.state.providers[0]!.is_active).toBe(true)

      await dom.click(document.querySelector('button[aria-label="Delete My Renamed Provider"]')!)
      await dom.waitForText("Delete provider and stored settings?")
      await dom.click(dom.findButton("Cancel"))
      await dom.waitForGone("Delete provider and stored settings?")
      expect(document.querySelector(".provider-card")).not.toBeNull()
      expect(app.gateway!.state.providers).toHaveLength(1)

      await dom.click(document.querySelector('button[aria-label="Delete My Renamed Provider"]')!)
      await dom.click(dom.findButton("Confirm delete"))
      await dom.waitForText("Provider “My Renamed Provider” deleted.")
      await dom.waitForText("No workspace providers configured")
      expect(app.gateway!.state.providers).toHaveLength(0)
      assertNoBrowserStorage()
    } finally {
      await app.close()
    }
  })
})

describe("Console model catalog", () => {
  test("shows the live catalog, pricing fields and workspace declarations separately", async () => {
    const app = await bootSignedIn()
    try {
      const workspaces = await listWorkspaces()
      await createProvider(workspaces[0]!.id, {
        provider_id: "my-openai",
        name: "My OpenAI",
        package: "@opencode/ai/providers/openai-compatible",
        settings: { apiKey: "sk-model-page-9999", baseURL: "https://api.example.test/v1" },
        models: { "extra-provider/model": { name: "Extra Provider Model" } },
      })

      const dom = app.dom
      await dom.mount("/console/models")
      await dom.waitForText("2 models returned. Default: Fixture Chat Pro (fixture/chat-pro)")
      const catalogTable = document.querySelector(".models-table")
      expect(catalogTable?.textContent).toContain("Fixture Chat Pro")
      expect(catalogTable?.textContent).toContain("fixture/chat-pro")
      expect(catalogTable?.textContent).toContain("Fixture Chat Lite")
      expect(catalogTable?.textContent).toContain("fixture/chat-lite")
      expect(catalogTable?.textContent).toContain("$0.500")
      expect(catalogTable?.textContent).toContain("$1.5")
      expect(catalogTable?.textContent).toContain("$0")
      expect(catalogTable?.querySelector(".row-default")?.textContent).toContain("Default")
      expect(catalogTable?.textContent).not.toContain("extra-provider/model")
      expect(catalogTable?.textContent).not.toContain("sk-model-page-9999")

      await dom.waitForText("My OpenAI")
      const declarationCard = document.querySelector(".provider-model-card")
      expect(declarationCard?.textContent).toContain("my-openai")
      expect(declarationCard?.textContent).toContain("@opencode/ai/providers/openai-compatible")
      expect(declarationCard?.textContent).toContain("Extra Provider Model")
      expect(declarationCard?.textContent).toContain("extra-provider/model")
      expect(declarationCard?.textContent).not.toContain("sk-model-page-9999")
      expect(app.gateway!.requests.some((request) => request.path === "/api/umba/models")).toBe(true)
      assertNoBrowserStorage()
    } finally {
      await app.close()
    }
  })

  test("shows an explicit MODELS_UNAVAILABLE state without placeholder models", async () => {
    const app = await bootSignedIn({ fixture: { modelsUnavailable: true } })
    try {
      const dom = app.dom
      await dom.mount("/console/models")
      await dom.waitForText("Model catalog unavailable (MODELS_UNAVAILABLE)")
      const body = document.body.textContent ?? ""
      expect(body).toContain("SaaS backend")
      expect(body).toContain("No placeholder models are shown.")
      expect(document.querySelector(".models-table")).toBeNull()
      await dom.waitForText("No workspace providers in this workspace")
      expect(app.gateway!.requests.some((request) => request.path === "/api/umba/models")).toBe(true)
      const catalogRequest = app.gateway!.requests.find((request) => request.path === "/api/umba/models")
      expect(catalogRequest?.method).toBe("GET")
      assertNoBrowserStorage()
    } finally {
      await app.close()
    }
  })
})
