import { config } from "./config"

export interface Identity {
  tenantId: string
  userId: string
  apiKeyId?: string
}

export class BackaiHttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public body?: unknown,
  ) {
    super(message)
    this.name = "BackaiHttpError"
  }
}

/** Drop operator-console cookies so only the customer session reaches BackAI. */
export function sanitizeCookie(cookie: string): string {
  return cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .filter((part) => {
      const name = part.split("=")[0]?.trim() ?? ""
      return !name.startsWith("backai-operator.") && !name.startsWith("__Secure-backai-operator.")
    })
    .join("; ")
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text()
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function runtimeFetch(path: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
  return fetch(`${config.backaiRuntimeUrl}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(timeoutMs),
  })
}

export async function whoami(cookie: string): Promise<Identity | null> {
  const response = await runtimeFetch("/api/v1/auth/whoami", {
    method: "GET",
    headers: { cookie: sanitizeCookie(cookie), accept: "application/json" },
  })
  if (response.status === 401 || response.status === 403) return null
  if (!response.ok) {
    throw new BackaiHttpError(response.status, "WHOAMI_FAILED", "BackAI identity check failed")
  }
  const data = (await response.json()) as {
    authenticated?: boolean
    tenant_id?: string
    user_id?: string
    api_key_id?: string
  }
  if (!data.authenticated || !data.tenant_id || !data.user_id) return null
  return {
    tenantId: data.tenant_id,
    userId: data.user_id,
    apiKeyId: data.api_key_id || undefined,
  }
}

export async function runtimeHealthy(): Promise<boolean> {
  try {
    const response = await runtimeFetch("/api/v1/auth/whoami", { method: "GET" }, 2500)
    return response.status < 500
  } catch {
    return false
  }
}

export async function entitlements(cookie: string, tenantId: string): Promise<unknown> {
  const response = await runtimeFetch(`/api/v1/billing/entitlements?tenant=${encodeURIComponent(tenantId)}`, {
    method: "GET",
    headers: { cookie: sanitizeCookie(cookie), accept: "application/json" },
  })
  const body = await parseBody(response)
  if (response.ok) return body
  if (response.status === 404 || response.status === 400) return null
  if (response.status === 401 || response.status === 403) {
    throw new BackaiHttpError(response.status, "FORBIDDEN", "Not authorized to read entitlements", body)
  }
  throw new BackaiHttpError(response.status, "ENTITLEMENTS_FAILED", "Could not load entitlements", body)
}

export interface BackaiModel {
  id: string
  display_name?: string
  provider?: string
  prompt_usd_per_1m?: number
  completion_usd_per_1m?: number
  supports_streaming?: boolean
  supports_tools?: boolean
}

export async function listModels(auth: { cookie?: string; apiKey?: string }): Promise<BackaiModel[]> {
  const headers: Record<string, string> = { accept: "application/json" }
  if (auth.apiKey) headers.authorization = `Bearer ${auth.apiKey}`
  else if (auth.cookie) headers.cookie = sanitizeCookie(auth.cookie)
  else throw new Error("listModels requires a credential")
  const response = await runtimeFetch("/api/v1/llm/models", { method: "GET", headers })
  const body = await parseBody(response)
  if (!response.ok) {
    throw new BackaiHttpError(response.status, "MODELS_FAILED", "Could not list models", body)
  }
  const models = (body as { models?: BackaiModel[] } | undefined)?.models
  return Array.isArray(models) ? models : []
}

export interface RawResult {
  status: number
  body: unknown
}

export interface BackaiProfile {
  email?: string
  name?: string
}

/** Read the signed-in user's display profile from the customer-app session. */
export async function authProfile(cookie: string): Promise<BackaiProfile | null> {
  try {
    const response = await fetch(`${config.backaiCustomerAppUrl}/api/auth/get-session`, {
      method: "GET",
      headers: { cookie: sanitizeCookie(cookie), accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const body = (await parseBody(response)) as
      | { user?: { email?: string; name?: string } }
      | null
      | undefined
    const user = body?.user
    if (!user) return null
    return {
      email: typeof user.email === "string" ? user.email.slice(0, 254) : undefined,
      name: typeof user.name === "string" ? user.name.slice(0, 200) : undefined,
    }
  } catch {
    return null
  }
}

/** Best-effort BackAI Better Auth sign-out using the stored browser session cookie. */
export async function signOutBackai(cookie: string): Promise<void> {
  try {
    await fetch(`${config.backaiCustomerAppUrl}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        cookie: sanitizeCookie(cookie),
        "content-type": "application/json",
        origin: config.publicUrl,
        accept: "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    // Local broker session is still revoked even when BackAI is unreachable.
  }
}

/** Forward a /api/v1/me/keys request with the user's own session cookie. */
export async function meKeys(
  cookie: string,
  method: "GET" | "POST" | "DELETE",
  path = "/api/v1/me/keys",
  body?: unknown,
): Promise<RawResult> {
  const headers: Record<string, string> = { cookie: sanitizeCookie(cookie), accept: "application/json" }
  if (body !== undefined) headers["content-type"] = "application/json"
  const response = await runtimeFetch(
    path,
    {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    30000,
  )
  return { status: response.status, body: await parseBody(response) }
}

/**
 * Read per-tenant usage meters from BackAI's billing surface. The tenant is
 * always supplied by the gateway from the authenticated identity, never from
 * the caller. If BackAI has no billing provider configured it returns an empty
 * meter set, which is surfaced as-is (not fabricated locally).
 */
export async function billingMeters(
  cookie: string,
  tenantId: string,
  bucket: "month" | "day" = "month",
): Promise<RawResult> {
  const query = new URLSearchParams({ tenant: tenantId, bucket })
  const response = await runtimeFetch(
    `/api/v1/billing/meters?${query.toString()}`,
    {
      method: "GET",
      headers: { cookie: sanitizeCookie(cookie), accept: "application/json" },
    },
    8000,
  )
  return { status: response.status, body: await parseBody(response) }
}
