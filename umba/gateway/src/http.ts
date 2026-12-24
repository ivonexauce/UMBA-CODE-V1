import { randomBytes } from "node:crypto"

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = "HttpError"
  }
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "pragma": "no-store",
      "x-content-type-options": "nosniff",
    },
  })
}

export function errorResponse(status: number, code: string, message: string): Response {
  return jsonResponse({ error: { code, message } }, status)
}

export async function readJson(req: Request, maxBytes = 1 << 20): Promise<Record<string, unknown>> {
  const length = Number(req.headers.get("content-length") ?? "0")
  if (length > maxBytes) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body is too large")
  const text = await req.text()
  if (text.length > maxBytes) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body is too large")
  if (!text.trim()) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON")
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new HttpError(400, "INVALID_JSON", "Request body must be a JSON object")
  }
  return parsed as Record<string, unknown>
}

export function requireString(
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {},
): string {
  const min = options.min ?? 1
  const max = options.max ?? 200
  if (typeof value !== "string") throw new HttpError(400, "VALIDATION_FAILED", `${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length < min) throw new HttpError(400, "VALIDATION_FAILED", `${field} is required`)
  if (trimmed.length > max) throw new HttpError(400, "VALIDATION_FAILED", `${field} is too long`)
  return trimmed
}

export function optionalString(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string") throw new HttpError(400, "VALIDATION_FAILED", `${field} must be a string`)
  if (value.length > max) throw new HttpError(400, "VALIDATION_FAILED", `${field} is too long`)
  return value
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  return slug || "project"
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString("hex")}`
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

export function isSessionId(value: string): boolean {
  return /^[A-Za-z0-9_-]{4,96}$/.test(value)
}

/**
 * Validate a project-relative path. Returns null when the path escapes the project,
 * is absolute, or contains control characters. An empty string means the project root.
 */
export function safeRelativePath(input: string): string | null {
  if (input === "" || input === ".") return ""
  if (input.length > 1024) return null
  if (input.startsWith("/") || input.startsWith("\\")) return null
  if (/[\u0000-\u001f\u007f]/.test(input)) return null
  const segments = input.split(/[\\/]+/).filter((segment) => segment.length > 0 && segment !== ".")
  if (segments.some((segment) => segment === "..")) return null
  return segments.join("/")
}

export function encodePathSegments(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/")
}

export function locationQuery(directory: string, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams()
  params.set("location[directory]", directory)
  for (const [key, value] of Object.entries(extra)) params.set(key, value)
  return params.toString()
}

export async function relayJson(response: Response): Promise<Response> {
  const text = await response.text()
  let data: unknown = text
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // keep text
  }
  return jsonResponse(data, response.status)
}
