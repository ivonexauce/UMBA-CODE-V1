// Marked as a module so top-level `await import()` type-checks; exports nothing.
export {}

const mode = process.argv[2]

try {
  const database = await import("../../src/db")

  if (mode === "prepare") {
    const now = Date.now()
    database.db
      .query(
        "INSERT INTO workspaces (id, tenant_id, name, created_at, slot, engine_key, engine_password) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "ws_legacy_plain",
        "tenant-startup",
        "Legacy plaintext",
        now,
        1,
        "legacy-engine-key",
        "legacy-engine-password",
      )
    database.insertWorkspace({
      id: "ws_already_sealed",
      tenant_id: "tenant-startup",
      name: "Already sealed",
      created_at: now,
      slot: 2,
      engine_key: "sealed-engine-key",
      engine_password: "sealed-engine-password",
    })
    database.insertProject({
      id: "proj_startup",
      workspace_id: "ws_legacy_plain",
      tenant_id: "tenant-startup",
      name: "Startup project",
      slug: "startup-project",
      created_at: now,
    })
    database.recordUsageEvent({
      tenantId: "tenant-startup",
      workspaceId: "ws_legacy_plain",
      kind: "startup_test",
      quantity: 3,
      occurredAt: now,
    })
  }

  const rows = database.db
    .query<{ id: string; engine_key: string; engine_password: string }, []>(
      "SELECT id, engine_key, engine_password FROM workspaces ORDER BY id",
    )
    .all()
  const plain = database.getWorkspace("tenant-startup", "ws_legacy_plain")
  const sealed = database.getWorkspace("tenant-startup", "ws_already_sealed")
  const project = database.db
    .query<{ id: string; name: string }, []>("SELECT id, name FROM projects ORDER BY id")
    .all()
  const usage = database.db
    .query<{ kind: string; quantity: number }, []>("SELECT kind, quantity FROM gateway_usage_events ORDER BY id")
    .all()

  database.db.close()
  console.log(JSON.stringify({ ok: true, rows, plain, sealed, project, usage }))
} catch (error) {
  console.log(
    JSON.stringify({
      ok: false,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    }),
  )
  process.exitCode = 1
}
