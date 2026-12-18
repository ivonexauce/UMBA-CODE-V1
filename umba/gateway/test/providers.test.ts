import { describe, expect, test } from "bun:test"
import {
  validateProviderId,
  validateProviderPackage,
  validateProviderSettings,
  validateProviderModels,
  isReservedProviderId,
  type ProviderModel,
  type ProviderSettings,
  type WorkspaceProviderRow,
} from "../src/db"
import { resolveModelRef, type NormalizedModel } from "../src/engine"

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
    id: "prv_1",
    workspace_id: "ws_1",
    tenant_id: "tenant_1",
    provider_id: "myopenai",
    package: "@opencode/ai/providers/openai-compatible",
    name: "My OpenAI",
    settings: {},
    models: {},
    is_active: true,
    created_at: 1,
    updated_at: 1,
    ...overrides,
  }
}

describe("validateProviderId", () => {
  test("accepts lowercase slugs", () => {
    expect(validateProviderId("openai")).toBe("openai")
    expect(validateProviderId("my-provider")).toBe("my-provider")
    expect(validateProviderId("a1")).toBe("a1")
  })
  test("rejects uppercase, leading hyphen, and reserved ids", () => {
    expect(() => validateProviderId("OpenAI")).toThrow()
    expect(() => validateProviderId("-bad")).toThrow()
    expect(() => validateProviderId("backai")).toThrow()
    expect(() => validateProviderId("ollama")).toThrow()
    expect(() => validateProviderId("opencode")).toThrow()
  })
  test("isReservedProviderId marks engine builtins", () => {
    expect(isReservedProviderId("backai")).toBe(true)
    expect(isReservedProviderId("ollama")).toBe(true)
    expect(isReservedProviderId("opencode")).toBe(true)
    expect(isReservedProviderId("myprovider")).toBe(false)
  })
})

describe("validateProviderPackage", () => {
  test("accepts opencode ai provider packages", () => {
    expect(validateProviderPackage("@opencode/ai/providers/openai")).toBe("@opencode/ai/providers/openai")
    expect(validateProviderPackage("@opencode/ai/providers/openai-compatible")).toBe(
      "@opencode/ai/providers/openai-compatible",
    )
    expect(validateProviderPackage("@opencode/ai/providers/anthropic")).toBe("@opencode/ai/providers/anthropic")
  })
  test("rejects non-provider packages", () => {
    expect(() => validateProviderPackage("@opencode/ai")).toThrow()
    expect(() => validateProviderPackage("openai")).toThrow()
    expect(() => validateProviderPackage("@other/ai/providers/openai")).toThrow()
  })
})

describe("validateProviderSettings", () => {
  test("keeps string/number/boolean/array-of-strings/object values", () => {
    const settings: ProviderSettings = {
      baseURL: "https://example.com/v1",
      apiKey: "sk-secret",
      timeout: 30,
      enabled: true,
      tags: ["a", "b"],
      nested: { foo: "bar" },
    }
    expect(validateProviderSettings(settings)).toEqual(settings)
  })
  test("drops undefined and null values", () => {
    expect(validateProviderSettings({ a: "1", b: undefined, c: null } as unknown as ProviderSettings)).toEqual({
      a: "1",
    })
  })
})

describe("validateProviderModels", () => {
  test("accepts valid model maps", () => {
    const models: Record<string, ProviderModel> = {
      "gpt-4": { name: "GPT-4" },
      "gpt-3.5": {
        name: "GPT-3.5",
        capabilities: { tools: true, input: ["text"], output: ["text"], temperature: true },
      },
    }
    expect(validateProviderModels(models)).toEqual(models)
  })
  test("skips invalid model ids and non-object entries", () => {
    const result = validateProviderModels({
      good: { name: "Good" },
      "bad id!": { name: "Bad" },
      notobj: "string",
      null: null,
    } as unknown as Record<string, ProviderModel>)
    expect(Object.keys(result)).toEqual(["good"])
  })
})

describe("resolveModelRef", () => {
  const backaiModels = [model("backai/model", { providerID: "backai", provider: "BackAI" })]

  test("resolves backai models to providerID backai", () => {
    const ref = resolveModelRef(backaiModels, [], "backai/model")
    expect(ref).toEqual({ providerID: "backai", id: "backai/model" })
  })
  test("resolves workspace provider models to their provider id", () => {
    const models = [...backaiModels, model("gpt-4", { providerID: "myopenai", provider: "My OpenAI" })]
    const providers = [providerRow({ provider_id: "myopenai", models: { "gpt-4": { name: "GPT-4" } } })]
    const ref = resolveModelRef(models, providers, "gpt-4")
    expect(ref).toEqual({ providerID: "myopenai", id: "gpt-4" })
  })
  test("returns null for unknown models", () => {
    expect(resolveModelRef(backaiModels, [], "unknown/model")).toBeNull()
  })
  test("returns null for inactive provider models", () => {
    const models = [...backaiModels, model("gpt-4", { providerID: "myopenai" })]
    const providers = [providerRow({ provider_id: "myopenai", is_active: false })]
    expect(resolveModelRef(models, providers, "gpt-4")).toBeNull()
  })
})
