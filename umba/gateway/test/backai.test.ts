import { describe, expect, test } from "bun:test"
import { sanitizeCookie } from "../src/backai"
import { modelAllowed, pickDefaultModel, type NormalizedModel } from "../src/engine"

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

describe("sanitizeCookie", () => {
  test("keeps customer session cookies and drops operator console cookies", () => {
    const header =
      "backai-operator.session=op; better-auth.session_token=user; __Secure-backai-operator.session=op2; backai-theme=dark"
    expect(sanitizeCookie(header)).toBe("better-auth.session_token=user; backai-theme=dark")
  })

  test("trims parts and tolerates empty input", () => {
    expect(sanitizeCookie("")).toBe("")
    expect(sanitizeCookie(" ;  a=1 ; ; ")).toBe("a=1")
    expect(sanitizeCookie("backai-operator.x=1")).toBe("")
  })
})

describe("model selection", () => {
  const models = [model("a"), model("b", { supports_tools: false })]

  test("pickDefaultModel picks the first tool-capable model", () => {
    expect(pickDefaultModel(models)).toBe("a")
    expect(pickDefaultModel([model("b", { supports_tools: false }), model("c")])).toBe("c")
    expect(pickDefaultModel([])).toBe("default")
  })

  test("modelAllowed only allows catalog entries", () => {
    expect(modelAllowed(models, "a")).toBe(true)
    expect(modelAllowed(models, "evil/not-a-model")).toBe(false)
    expect(modelAllowed([], "anything")).toBe(false)
  })
})
