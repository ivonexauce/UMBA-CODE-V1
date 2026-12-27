import { describe, expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import {
  db,
  getWorkspace,
  insertWorkspace,
  listWorkspaces,
  migrateWorkspaceSecrets,
  nextWorkspaceSlot,
} from "../src/db"
import { secretEquals } from "../src/crypto"

function tenant() {
  return `tenant-regression-${randomBytes(4).toString("hex")}`
}

function cleanup(tenantId: string) {
  db.query("DELETE FROM workspaces WHERE tenant_id = ?").run(tenantId)
}

describe("security regression: workspace isolation at the data layer", () => {
  test("listWorkspaces and getWorkspace never return another tenant's rows", () => {
    const tenantA = tenant()
    const tenantB = tenant()
    const now = Date.now()
    try {
      const slotA = nextWorkspaceSlot()
      insertWorkspace({
        id: `ws_a_${randomBytes(4).toString("hex")}`,
        tenant_id: tenantA,
        name: "Workspace A",
        created_at: now,
        slot: slotA,
        engine_key: "sk-engine-key-a",
        engine_password: "sk-engine-pass-a",
      })
      const slotB = nextWorkspaceSlot()
      insertWorkspace({
        id: `ws_b_${randomBytes(4).toString("hex")}`,
        tenant_id: tenantB,
        name: "Workspace B",
        created_at: now,
        slot: slotB,
        engine_key: "sk-engine-key-b",
        engine_password: "sk-engine-pass-b",
      })

      const aWorkspaces = listWorkspaces(tenantA)
      expect(aWorkspaces).toHaveLength(1)
      expect(aWorkspaces[0]!.tenant_id).toBe(tenantA)
      expect(aWorkspaces[0]!.engine_key).toBe("sk-engine-key-a")

      const bWorkspaces = listWorkspaces(tenantB)
      expect(bWorkspaces).toHaveLength(1)
      expect(bWorkspaces[0]!.tenant_id).toBe(tenantB)

      // Cross-tenant lookup by ID must return null, not the other tenant's row.
      const aId = aWorkspaces[0]!.id
      expect(getWorkspace(tenantB, aId)).toBeNull()
      expect(getWorkspace(tenantA, bWorkspaces[0]!.id)).toBeNull()

      // A nonexistent workspace returns null.
      expect(getWorkspace(tenantA, "ws_does_not_exist")).toBeNull()
    } finally {
      cleanup(tenantA)
      cleanup(tenantB)
    }
  })

  test("migration seals raw plaintext rows and stays idempotent", () => {
    const tenantId = tenant()
    const now = Date.now()
    const id = `ws_idem_${randomBytes(4).toString("hex")}`
    const slot = nextWorkspaceSlot()
    try {
      // Insert raw plaintext directly, bypassing insertWorkspace's sealing,
      // to simulate a pre-encryption database row.
      db.query(
        "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(id, tenantId, "Idempotent", now, slot, "sk-plaintext-key", "sk-plaintext-pass")

      const before = db
        .query<{ engine_key: string; engine_password: string }, [string]>(
          "SELECT engine_key, engine_password FROM workspaces WHERE id = ?",
        )
        .get(id)!
      expect(before.engine_key).toBe("sk-plaintext-key")
      expect(before.engine_password).toBe("sk-plaintext-pass")

      const first = migrateWorkspaceSecrets()
      expect(first).toBeGreaterThanOrEqual(1)
      const second = migrateWorkspaceSecrets()
      expect(second).toBe(0)

      const row = db
        .query<{ engine_key: string; engine_password: string }, [string]>(
          "SELECT engine_key, engine_password FROM workspaces WHERE id = ?",
        )
        .get(id)!
      expect(row.engine_key.startsWith("enc:v1:")).toBe(true)
      expect(row.engine_key).not.toContain("sk-plaintext-key")
      expect(row.engine_password.startsWith("enc:v1:")).toBe(true)
      expect(row.engine_password).not.toContain("sk-plaintext-pass")
    } finally {
      cleanup(tenantId)
    }
  })
})

describe("security regression: constant-time secret comparison", () => {
  test("secretEquals returns true only for identical strings", () => {
    const a = "sk-exact-match-secret"
    expect(secretEquals(a, a)).toBe(true)
    expect(secretEquals(a, "sk-exact-match-secret")).toBe(true)

    // Different content, same length → false.
    expect(secretEquals(a, "sk-exact-match-secreZ")).toBe(false)

    // Different length → false (early exit, no timing leak on content).
    expect(secretEquals(a, "short")).toBe(false)
    expect(secretEquals("short", a)).toBe(false)

    // Empty vs non-empty → false.
    expect(secretEquals("", "x")).toBe(false)
    expect(secretEquals("x", "")).toBe(false)
    expect(secretEquals("", "")).toBe(true)
  })
})
