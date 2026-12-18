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

function env(name: string, fallback: string) {
  const value = process.env[name]?.trim()
  return value ? value : fallback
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

export const config = {
  host: env("UMBA_HOST", "0.0.0.0"),
  port: Number(env("UMBA_PORT", "8088")),
  publicUrl: trimSlash(env("UMBA_PUBLIC_URL", "http://localhost:8088")),
  backaiCustomerAppUrl: trimSlash(env("BACKAI_CUSTOMER_APP_URL", "http://customer-app:3000")),
  backaiRuntimeUrl: trimSlash(env("BACKAI_RUNTIME_URL", "http://runtime:8080")),
  umbaBin: env("UMBA_BIN", "umba"),
  dataDir: resolve(env("UMBA_DATA_DIR", "./data")),
  uidBase: Number(env("UMBA_ENGINE_UID_BASE", "20000")),
  defaultModel: process.env.UMBA_DEFAULT_MODEL?.trim() || undefined,
  extraModels: parseExtraModels(process.env.UMBA_EXTRA_MODELS),
  engineReadyTimeoutMs: Number(env("UMBA_ENGINE_READY_TIMEOUT_MS", "60000")),
  disableModelsFetch: env("UMBA_DISABLE_MODELS_FETCH", "true") === "true",
  maxPromptChars: Number(env("UMBA_MAX_PROMPT_CHARS", "100000")),
  desktopClientId: env("UMBA_DESKTOP_CLIENT_ID", "umba-code-desktop"),
  desktopRedirectUri: env("UMBA_DESKTOP_REDIRECT_URI", ""), // defaults to `${publicUrl}/desktop-auth/callback`
  desktopAccessTtlSeconds: Number(env("UMBA_DESKTOP_ACCESS_TTL_SECONDS", "900")),
  desktopRefreshTtlSeconds: Number(env("UMBA_DESKTOP_REFRESH_TTL_SECONDS", "2592000")),
  desktopFlowTtlSeconds: Number(env("UMBA_DESKTOP_FLOW_TTL_SECONDS", "600")),
  desktopCodeTtlSeconds: Number(env("UMBA_DESKTOP_CODE_TTL_SECONDS", "120")),
  logLevel: env("UMBA_LOG_LEVEL", "info"),
}

export function logInfo(message: string, fields?: Record<string, unknown>) {
  if (config.logLevel === "warn" || config.logLevel === "error") return
  console.log(JSON.stringify({ level: "info", time: new Date().toISOString(), message, ...fields }))
}

export function logError(message: string, fields?: Record<string, unknown>) {
  console.error(JSON.stringify({ level: "error", time: new Date().toISOString(), message, ...fields }))
}
