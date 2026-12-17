import { describe, expect, test } from "bun:test"
import {
  encodePathSegments,
  HttpError,
  isSessionId,
  isUuid,
  locationQuery,
  optionalString,
  readJson,
  requireString,
  safeRelativePath,
  slugify,
} from "../src/http"

describe("safeRelativePath", () => {
  test("keeps project-relative paths and normalizes separators", () => {
    expect(safeRelativePath("src/index.ts")).toBe("src/index.ts")
    expect(safeRelativePath("./src//nested/./file.txt")).toBe("src/nested/file.txt")
    expect(safeRelativePath("src\\nested\\file.txt")).toBe("src/nested/file.txt")
    expect(safeRelativePath("")).toBe("")
    expect(safeRelativePath(".")).toBe("")
  })

  test("rejects escapes, absolute paths, and control characters", () => {
    expect(safeRelativePath("../secret")).toBeNull()
    expect(safeRelativePath("src/../../secret")).toBeNull()
    expect(safeRelativePath("src/..\\secret")).toBeNull()
    expect(safeRelativePath("..")).toBeNull()
    expect(safeRelativePath("/etc/passwd")).toBeNull()
    expect(safeRelativePath("\\etc\\passwd")).toBeNull()
    expect(safeRelativePath("src/bad\u0000name")).toBeNull()
    expect(safeRelativePath("src/bad\nname")).toBeNull()
    expect(safeRelativePath("a".repeat(1025))).toBeNull()
  })
})

describe("identifiers and slugs", () => {
  test("isUuid accepts canonical UUIDs only", () => {
    expect(isUuid("260dd1e9-88ec-4d50-8c95-fa62ef913689")).toBe(true)
    expect(isUuid("not-a-uuid")).toBe(false)
    expect(isUuid("260dd1e9-88ec-4d50-8c95-fa62ef91368")).toBe(false)
  })

  test("isSessionId accepts engine ids and rejects traversal", () => {
    expect(isSessionId("ses_d7aee499cffextjR2kaYGvsETo")).toBe(true)
    expect(isSessionId("../../../etc")).toBe(false)
    expect(isSessionId("abc")).toBe(false)
    expect(isSessionId("")).toBe(false)
  })

  test("slugify produces filesystem-safe project slugs", () => {
    expect(slugify("Rocket App")).toBe("rocket-app")
    expect(slugify("  ???  ")).toBe("project")
    expect(slugify("a".repeat(80))).toBe("a".repeat(40))
    expect(slugify("../../etc/passwd")).toBe("etc-passwd")
  })
})

describe("request validation helpers", () => {
  test("requireString trims and enforces bounds", () => {
    expect(requireString("  hello  ", "name")).toBe("hello")
    expect(() => requireString(undefined, "name")).toThrow(HttpError)
    expect(() => requireString("   ", "name")).toThrow(HttpError)
    expect(() => requireString("a".repeat(201), "name")).toThrow(HttpError)
    expect(() => requireString(42, "name")).toThrow(HttpError)
  })

  test("optionalString allows nullish values and enforces max length", () => {
    expect(optionalString(undefined, "message", 10)).toBeUndefined()
    expect(optionalString(null, "message", 10)).toBeUndefined()
    expect(optionalString("ok", "message", 10)).toBe("ok")
    expect(() => optionalString("a".repeat(11), "message", 10)).toThrow(HttpError)
    expect(() => optionalString(5, "message", 10)).toThrow(HttpError)
  })

  test("readJson validates JSON objects and size limits", async () => {
    expect(await readJson(new Request("http://local/", { method: "POST", body: "" }))).toEqual({})
    expect(await readJson(new Request("http://local/", { method: "POST", body: '{"name":"x"}' }))).toEqual({
      name: "x",
    })
    const cases = ["{", "[]", '"text"', "null"]
    for (const body of cases) {
      await expect(readJson(new Request("http://local/", { method: "POST", body }))).rejects.toThrow(HttpError)
    }
    await expect(
      readJson(new Request("http://local/", { method: "POST", body: JSON.stringify({ a: "x".repeat(20) }) }), 10),
    ).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" })
  })
})

describe("engine query helpers", () => {
  test("encodePathSegments escapes each segment", () => {
    expect(encodePathSegments("src/my file#1.ts")).toBe("src/my%20file%231.ts")
    expect(encodePathSegments("/a//b")).toBe("a/b")
  })

  test("locationQuery builds directory and extra params", () => {
    const query = new URLSearchParams(locationQuery("/data/project", { mode: "working" }))
    expect(query.get("location[directory]")).toBe("/data/project")
    expect(query.get("mode")).toBe("working")
  })
})
