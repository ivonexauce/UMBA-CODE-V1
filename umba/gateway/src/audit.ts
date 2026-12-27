import { appendFileSync, chmodSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { config, logError } from "./config"
import { incrementCounter } from "./metrics"

const MAX_AUDIT_BYTES = 10 * 1024 * 1024
const SENSITIVE_KEY = /(password|passwd|secret|token|cookie|authorization|api[-_]?key|code_verifier|credential)/i
const MAX_STRING = 500

export type AuditOutcome = "success" | "failure" | "denied"

export interface AuditEvent {
  action: string
  outcome: AuditOutcome
  method: string
  path: string
  status?: number
  client?: string
  tenantId?: string
  userId?: string
  detail?: Record<string, unknown>
}

export function auditLogPath(): string {
  return config.auditLogPath || join(config.dataDir, "audit.jsonl")
}

/** Remove query strings and control characters; never store auth codes or state tokens. */
export function sanitizeAuditPath(rawPath: string): string {
  const withoutQuery = rawPath.split(/[?#]/, 1)[0] ?? ""
  const cleaned = withoutQuery.replace(/[\u0000-\u001f\u007f]/g, "")
  return cleaned.length > 300 ? cleaned.slice(0, 300) : cleaned
}

export function redactAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]"
  if (value === null || typeof value === "number" || typeof value === "boolean") return value
  if (typeof value === "string") return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => redactAuditValue(item, depth + 1))
  if (typeof value === "object") {
    const result: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      result[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redactAuditValue(entry, depth + 1)
    }
    return result
  }
  return "[unserializable]"
}

/**
 * Append one JSON line describing a security-relevant event. Audit logging is
 * best-effort and never breaks request handling; failures are counted and
 * logged to stderr.
 */
export function recordAudit(event: AuditEvent): void {
  const path = auditLogPath()
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    if (existsSync(path) && statSync(path).size >= MAX_AUDIT_BYTES) {
      renameSync(path, `${path}.1`)
    }
    const record = {
      time: new Date().toISOString(),
      action: event.action,
      outcome: event.outcome,
      method: event.method,
      path: sanitizeAuditPath(event.path),
      ...(event.status === undefined ? {} : { status: event.status }),
      ...(event.client ? { client: event.client } : {}),
      ...(event.tenantId ? { tenantId: event.tenantId } : {}),
      ...(event.userId ? { userId: event.userId } : {}),
      ...(event.detail ? { detail: redactAuditValue(event.detail) } : {}),
    }
    appendFileSync(path, `${JSON.stringify(record)}\n`, { mode: 0o600 })
    chmodSync(path, 0o600)
  } catch (error) {
    incrementCounter("umba_gateway_audit_write_failures_total")
    logError("audit log write failed", { error: error instanceof Error ? error.message : String(error) })
  }
}
