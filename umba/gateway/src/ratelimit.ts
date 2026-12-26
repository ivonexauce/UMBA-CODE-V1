export interface RateLimitDecision {
  allowed: boolean
  limit: number
  remaining: number
  resetAt: number
  retryAfterSeconds: number
}

interface Window {
  count: number
  resetAt: number
}

/**
 * In-process fixed-window limiter with bounded memory. It is intentionally
 * per-instance: V1 runs a single gateway process backed by a local SQLite
 * registry, so no distributed coordination is implied.
 */
export class FixedWindowRateLimiter {
  private readonly windows = new Map<string, Window>()

  constructor(
    private readonly maxEntries = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  get size(): number {
    return this.windows.size
  }

  reset(): void {
    this.windows.clear()
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key)
    }
    while (this.windows.size >= this.maxEntries) {
      const oldest = this.windows.keys().next().value
      if (oldest === undefined) break
      this.windows.delete(oldest)
    }
  }

  check(key: string, limit: number, windowMs: number): RateLimitDecision {
    if (!Number.isInteger(limit) || limit < 1) throw new Error("rate limit must be a positive integer")
    if (!Number.isFinite(windowMs) || windowMs < 1) throw new Error("rate limit window must be positive")
    const now = this.now()
    const current = this.windows.get(key)
    if (!current || current.resetAt <= now) {
      if (this.windows.size >= this.maxEntries) this.prune(now)
      const resetAt = now + windowMs
      this.windows.set(key, { count: 1, resetAt })
      return { allowed: true, limit, remaining: limit - 1, resetAt, retryAfterSeconds: 0 }
    }
    const resetAt = current.resetAt
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000))
    if (current.count >= limit) {
      return { allowed: false, limit, remaining: 0, resetAt, retryAfterSeconds }
    }
    current.count += 1
    return { allowed: true, limit, remaining: limit - current.count, resetAt, retryAfterSeconds: 0 }
  }
}

export function rateLimitHeaders(decision: RateLimitDecision): Record<string, string> {
  const headers: Record<string, string> = {
    "x-ratelimit-limit": String(decision.limit),
    "x-ratelimit-remaining": String(decision.remaining),
    "x-ratelimit-reset": String(Math.ceil(decision.resetAt / 1000)),
  }
  if (!decision.allowed) headers["retry-after"] = String(decision.retryAfterSeconds)
  return headers
}

export function withRateLimitHeaders(response: Response, decision: RateLimitDecision): Response {
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(rateLimitHeaders(decision))) headers.set(name, value)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

export function rateLimitedResponse(decision: RateLimitDecision, message: string): Response {
  return new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message } }), {
    status: 429,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "pragma": "no-store",
      "x-content-type-options": "nosniff",
      ...rateLimitHeaders(decision),
    },
  })
}
