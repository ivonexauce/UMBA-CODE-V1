import { describe, expect, test } from "bun:test"
import { CANDIDATE_REFS, mergeBase, refExists, resolveBaseResult } from "./lint-changed-base"

describe("lint-changed base selection", () => {
  test("prefers origin/main as the intended integration base", async () => {
    expect(await refExists("origin/main")).toBe(true)
    const resolved = await resolveBaseResult()
    expect(resolved.ok).toBe(true)
    if (resolved.ok) {
      expect(resolved.ref).toBe("origin/main")
      expect(await mergeBase(resolved.ref)).toBe(resolved.base)
    }
  })

  test("rejects unrelated upstream/dev rather than failing the hook", async () => {
    // This repository was forked from a lineage unrelated to anomalyco/opencode's dev branch.
    expect(await refExists("upstream/dev")).toBe(true)
    expect(await mergeBase("upstream/dev")).toBeUndefined()
    const explicit = await resolveBaseResult("upstream/dev")
    expect(explicit).toEqual({ ok: false, reason: "explicit-unrelated" })
    const automatic = await resolveBaseResult()
    expect(automatic.ok).toBe(true)
    if (automatic.ok) expect(automatic.ref).not.toBe("upstream/dev")
  })

  test("rejects an explicit ref that does not exist", async () => {
    expect(await resolveBaseResult("refs/heads/does-not-exist-phase-d8")).toEqual({
      ok: false,
      reason: "explicit-unresolvable",
    })
  })

  test("candidate order starts with origin/main", () => {
    expect(CANDIDATE_REFS[0]).toBe("origin/main")
    expect(CANDIDATE_REFS).toContain("upstream/dev")
  })
})
