#!/usr/bin/env bun
// Base-ref resolution for `lint-changed`. Prefers the intended integration base
// (`origin/main`) and rejects any candidate ref unrelated to HEAD, so an upstream
// ref with no common ancestor can never break a local pre-push hook.
import { $ } from "bun"

export const CANDIDATE_REFS = ["origin/main", "origin/dev", "dev", "upstream/dev"] as const

export async function mergeBase(ref: string): Promise<string | undefined> {
  const result = await $`git merge-base HEAD ${ref}`.nothrow().quiet()
  if (result.exitCode !== 0) return undefined
  const sha = result.text().trim()
  return /^[0-9a-f]{7,40}$/.test(sha) ? sha : undefined
}

export async function refExists(ref: string): Promise<boolean> {
  return (await $`git rev-parse --verify --quiet ${ref}`.nothrow().quiet()).exitCode === 0
}

export type ResolveBaseResult =
  | { ok: true; base: string; ref: string }
  | { ok: false; reason: "explicit-unresolvable" | "explicit-unrelated" | "no-related-ref" | "no-ref" }

/**
 * Resolve the diff base for changed-file linting.
 * - `explicit` (base arg or LINT_BASE): must resolve and share a merge-base with HEAD.
 * - Otherwise pick the first existing candidate ref in CANDIDATE_REFS that shares
 *   a merge-base with HEAD; unrelated refs are skipped rather than failing.
 */
export async function resolveBaseResult(explicit?: string): Promise<ResolveBaseResult> {
  if (explicit) {
    if (!(await refExists(explicit))) return { ok: false, reason: "explicit-unresolvable" }
    const base = await mergeBase(explicit)
    return base ? { ok: true, base, ref: explicit } : { ok: false, reason: "explicit-unrelated" }
  }
  let anyRef = false
  for (const ref of CANDIDATE_REFS) {
    if (!(await refExists(ref))) continue
    anyRef = true
    const base = await mergeBase(ref)
    if (base) return { ok: true, base, ref }
  }
  return { ok: false, reason: anyRef ? "no-related-ref" : "no-ref" }
}

/** Throws or skips (for --committed) when no related base can be found. */
export async function resolveBase(explicit: string | undefined, committed: boolean): Promise<string> {
  const result = await resolveBaseResult(explicit)
  if (result.ok) return result.base
  if (committed && (result.reason === "no-related-ref" || result.reason === "no-ref")) {
    console.warn(`lint:changed: no related integration base found (${result.reason}); skipping`)
    process.exit(0)
  }
  throw new Error(`lint:changed: ${result.reason}; pass a related base ref`)
}
