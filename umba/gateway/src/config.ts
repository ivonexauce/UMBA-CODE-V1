import { resolve } from "node:path"

export interface ExtraModel {
  id: string
  display_name?: string
  provider?: string
  supports_tools?: boolean
  supports_streaming?: boolean
  prompt_usd_per_1m?: number
  completion_usd_per_1m?: number
}

export type EnvSource = Record<string, string | undefined>

function env(source: EnvSource, name: string, fallback: string) {
  const value = source[name]?.trim()
  return value ? value : fallback
}

function envFlag(source: EnvSource, name: string, fallback: boolean) {
  const value = source[name]?.trim().toLowerCase()
  if (!value) return fallback
  return value === "1" || value === "true" || value === "yes" || value === "on"
}

function trimSlash(value: string) {
  return value.replace(/\/+$/, "")
}

function parseExtraModels(raw: string | undefined): ExtraModel[] {
  if (!raw || raw.trim() === "") return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((entry): entry is ExtraModel => {
        return typeof entry === "object" && entry !== null && typeof entry.id === "string" && entry.id.length > 0
      })
      .map((entry) => ({
        id: entry.id,
        display_name: typeof entry.display_name === "string" ? entry.display_name : entry.id,
        provider: typeof entry.provider === "string" ? entry.provider : "custom",
        supports_tools: entry.supports_tools !== false,
        supports_streaming: entry.supports_streaming !== false,
        prompt_usd_per_1m: typeof entry.prompt_usd_per_1m === "number" ? entry.prompt_usd_per_1m : 0,
        completion_usd_per_1m: typeof entry.completion_usd_per_1m === "number" ? entry.completion_usd_per_1m : 0,
      }))
  } catch {
    return []
  }
}

export function isProductionEnv(source: EnvSource = process.env): boolean {
  return source.NODE_ENV?.trim() === "production" || source.UMBA_ENV?.trim().toLowerCase() === "production"
}

export function buildConfig(source: EnvSource = process.env) {
  const production = isProductionEnv(source)
  const rawEnvironment = source.UMBA_ENV?.trim() || source.NODE_ENV?.trim() || "development"
  return {
    environment: rawEnvironment,
    isProduction: production,
    host: env(source, "UMBA_HOST", "0.0.0.0"),
    port: Number(env(source, "UMBA_PORT", "8088")),
    publicUrl: trimSlash(env(source, "UMBA_PUBLIC_URL", "http://localhost:8088")),
    backaiCustomerAppUrl: trimSlash(env(source, "BACKAI_CUSTOMER_APP_URL", "http://customer-app:3000")),
    backaiRuntimeUrl: trimSlash(env(source, "BACKAI_RUNTIME_URL", "http://runtime:8080")),
    umbaBin: env(source, "UMBA_BIN", "umba"),
    dataDir: resolve(env(source, "UMBA_DATA_DIR", "./data")),
    uidBase: Number(env(source, "UMBA_ENGINE_UID_BASE", "20000")),
    defaultModel: source.UMBA_DEFAULT_MODEL?.trim() || undefined,
    extraModels: parseExtraModels(source.UMBA_EXTRA_MODELS),
    engineReadyTimeoutMs: Number(env(source, "UMBA_ENGINE_READY_TIMEOUT_MS", "60000")),
    disableModelsFetch: env(source, "UMBA_DISABLE_MODELS_FETCH", "true") === "true",
    maxPromptChars: Number(env(source, "UMBA_MAX_PROMPT_CHARS", "100000")),
    desktopClientId: env(source, "UMBA_DESKTOP_CLIENT_ID", "umba-code-desktop"),
    desktopRedirectUri: env(source, "UMBA_DESKTOP_REDIRECT_URI", ""), // defaults to `${publicUrl}/desktop-auth/callback`
    desktopAccessTtlSeconds: Number(env(source, "UMBA_DESKTOP_ACCESS_TTL_SECONDS", "900")),
    desktopRefreshTtlSeconds: Number(env(source, "UMBA_DESKTOP_REFRESH_TTL_SECONDS", "2592000")),
    desktopFlowTtlSeconds: Number(env(source, "UMBA_DESKTOP_FLOW_TTL_SECONDS", "600")),
    desktopCodeTtlSeconds: Number(env(source, "UMBA_DESKTOP_CODE_TTL_SECONDS", "120")),
    // Only trust forwarded client-IP headers when the gateway is behind a
    // reverse proxy that overwrites them; spoofable headers weaken throttling.
    trustProxy: envFlag(source, "UMBA_TRUST_PROXY", false),
    providerEncryptionKey: source.UMBA_PROVIDER_ENCRYPTION_KEY?.trim() || undefined,
    apiRateLimitPerMinute: Number(env(source, "UMBA_API_RATE_LIMIT_PER_MINUTE", "600")),
    authRateLimitPerMinute: Number(env(source, "UMBA_AUTH_RATE_LIMIT_PER_MINUTE", "120")),
    desktopAuthRateLimitPerMinute: Number(env(source, "UMBA_DESKTOP_AUTH_RATE_LIMIT_PER_MINUTE", "240")),
    auditLogPath: source.UMBA_AUDIT_LOG?.trim() || undefined,
    metricsToken: source.UMBA_METRICS_TOKEN?.trim() || undefined,
    logLevel: env(source, "UMBA_LOG_LEVEL", "info"),
  }
}

export const config = buildConfig(process.env)

export interface GatewayConfigSlice {
  environment?: string
  isProduction?: boolean
  port: number
  publicUrl: string
  backaiCustomerAppUrl: string
  backaiRuntimeUrl: string
  dataDir: string
  uidBase: number
  engineReadyTimeoutMs: number
  maxPromptChars: number
  desktopClientId: string
  desktopRedirectUri: string
  desktopAccessTtlSeconds: number
  desktopRefreshTtlSeconds: number
  desktopFlowTtlSeconds: number
  desktopCodeTtlSeconds: number
  trustProxy: boolean
  providerEncryptionKey?: string
  apiRateLimitPerMinute?: number
  authRateLimitPerMinute?: number
  desktopAuthRateLimitPerMinute?: number
  auditLogPath?: string
  metricsToken?: string
}

export function isValidEncryptionKey(raw: string): boolean {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(raw)) return false
  return Buffer.from(raw, "base64").length === 32
}

function parseHttpOrigin(value: string): URL | null {
  try {
    const url = new URL(value)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.username || url.password) return null
    if (url.search || url.hash) return null
    return url
  } catch {
    return null
  }
}

/**
 * Return human-readable configuration errors. Production (`UMBA_ENV=production`
 * or `NODE_ENV=production`) requires HTTPS origins and an operator-provided
 * encryption key; development permits loopback HTTP and a local key file.
 */
export function validateConfig(
  candidate: GatewayConfigSlice = config,
  source: EnvSource = process.env,
): string[] {
  const errors: string[] = []
  const production = candidate.isProduction ?? isProductionEnv(source)

  const publicUrl = parseHttpOrigin(candidate.publicUrl)
  if (!publicUrl) {
    errors.push("UMBA_PUBLIC_URL must be an http(s) origin without credentials, query, or fragment")
  } else {
    if (publicUrl.pathname !== "/" && publicUrl.pathname !== "") {
      errors.push("UMBA_PUBLIC_URL must be an origin without a path")
    }
    if (production && publicUrl.protocol !== "https:") {
      errors.push("UMBA_PUBLIC_URL must use https:// in production")
    }
  }

  if (candidate.desktopRedirectUri) {
    const redirect = parseHttpOrigin(candidate.desktopRedirectUri)
    if (!redirect) {
      errors.push("UMBA_DESKTOP_REDIRECT_URI must be an http(s) URL without credentials")
    } else if (production && redirect.protocol !== "https:") {
      errors.push("UMBA_DESKTOP_REDIRECT_URI must use https:// in production")
    }
  }

  for (const [name, value] of [
    ["BACKAI_RUNTIME_URL", candidate.backaiRuntimeUrl],
    ["BACKAI_CUSTOMER_APP_URL", candidate.backaiCustomerAppUrl],
  ] as const) {
    if (!parseHttpOrigin(value)) errors.push(`${name} must be an http(s) origin`)
  }

  if (!Number.isInteger(candidate.port) || candidate.port < 1 || candidate.port > 65535) {
    errors.push("UMBA_PORT must be an integer between 1 and 65535")
  }
  for (const [name, value] of [
    ["UMBA_ENGINE_UID_BASE", candidate.uidBase],
    ["UMBA_ENGINE_READY_TIMEOUT_MS", candidate.engineReadyTimeoutMs],
    ["UMBA_MAX_PROMPT_CHARS", candidate.maxPromptChars],
    ["UMBA_DESKTOP_ACCESS_TTL_SECONDS", candidate.desktopAccessTtlSeconds],
    ["UMBA_DESKTOP_REFRESH_TTL_SECONDS", candidate.desktopRefreshTtlSeconds],
    ["UMBA_DESKTOP_FLOW_TTL_SECONDS", candidate.desktopFlowTtlSeconds],
    ["UMBA_DESKTOP_CODE_TTL_SECONDS", candidate.desktopCodeTtlSeconds],
  ] as const) {
    if (!Number.isFinite(value) || value <= 0) errors.push(`${name} must be a positive number`)
  }
  if (!candidate.desktopClientId || candidate.desktopClientId.length > 128) {
    errors.push("UMBA_DESKTOP_CLIENT_ID must be between 1 and 128 characters")
  }
  for (const [name, value] of [
    ["UMBA_API_RATE_LIMIT_PER_MINUTE", candidate.apiRateLimitPerMinute],
    ["UMBA_AUTH_RATE_LIMIT_PER_MINUTE", candidate.authRateLimitPerMinute],
    ["UMBA_DESKTOP_AUTH_RATE_LIMIT_PER_MINUTE", candidate.desktopAuthRateLimitPerMinute],
  ] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > 100_000)) {
      errors.push(`${name} must be an integer between 1 and 100000`)
    }
  }
  if (candidate.metricsToken !== undefined && candidate.metricsToken.length < 16) {
    errors.push("UMBA_METRICS_TOKEN must be at least 16 characters when set")
  }

  if (candidate.providerEncryptionKey !== undefined && !isValidEncryptionKey(candidate.providerEncryptionKey)) {
    errors.push("UMBA_PROVIDER_ENCRYPTION_KEY must be a base64-encoded 32-byte key")
  }
  if (production && !candidate.providerEncryptionKey) {
    errors.push("UMBA_PROVIDER_ENCRYPTION_KEY is required in production")
  }
  if (production && !candidate.dataDir) {
    errors.push("UMBA_DATA_DIR is required")
  }
  return [...new Set(errors)]
}

export function logInfo(message: string, fields?: Record<string, unknown>) {
  if (config.logLevel === "warn" || config.logLevel === "error") return
  console.log(JSON.stringify({ level: "info", time: new Date().toISOString(), message, ...fields }))
}

export function logError(message: string, fields?: Record<string, unknown>) {
  console.error(JSON.stringify({ level: "error", time: new Date().toISOString(), message, ...fields }))
}
