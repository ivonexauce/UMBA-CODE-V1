import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { authProfile, sanitizeCookie, signOutBackai, whoami, type BackaiProfile, type Identity } from "./backai"
import { config, logInfo } from "./config"
import { decryptSecret, encryptSecret } from "./crypto"
import { db } from "./db"
import { HttpError } from "./http"

const CLIENT_AUTH_PREFIX = "umba_at_"
const REFRESH_PREFIX = "umba_rt_"
const CODE_PREFIX = "umba_ac_"
const PKCE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/
const PKCE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const STATE_PATTERN = /^[A-Za-z0-9._~-]{16,256}$/

export interface DesktopAuthDeps {
  whoami(cookie: string): Promise<Identity | null>
  profile(cookie: string): Promise<BackaiProfile | null>
  signOut(cookie: string): Promise<void>
}

export interface DesktopAuthOptions {
  clientId?: string
  redirectUri?: string
  accessTtlSeconds?: number
  refreshTtlSeconds?: number
  flowTtlSeconds?: number
  codeTtlSeconds?: number
  now?: () => number
}

export interface DesktopAccount {
  tenantId: string
  userId: string
  email?: string
  name?: string
}

export interface DesktopTokenResponse {
  access_token: string
  refresh_token: string
  token_type: "Bearer"
  expires_in: number
  refresh_expires_in: number
  account: DesktopAccount
}

interface FlowRow {
  state: string
  client_id: string
  redirect_uri: string
  code_challenge: string
  code_challenge_method: string
  status: string
  tenant_id: string | null
  user_id: string | null
  email: string | null
  name: string | null
  session_enc: string | null
  code_hash: string | null
  code_enc: string | null
  code_expires_at: number | null
  code_used_at: number | null
  expires_at: number
  created_at: number
}

interface SessionRow {
  id: string
  tenant_id: string
  user_id: string
  email: string | null
  name: string | null
  session_enc: string
  created_at: number
  last_refreshed_at: number
  revoked_at: number | null
}

interface TokenRow {
  token_hash: string
  session_id: string
  kind: string
  expires_at: number
  revoked_at: number | null
  replaced_by: string | null
  created_at: number
}

function base64url(input: Buffer): string {
  return input.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

export function pkceChallenge(verifier: string): string {
  return base64url(createHash("sha256").update(verifier, "utf8").digest())
}

function equalStrings(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8")
  const right = Buffer.from(b, "utf8")
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function defaultRedirectUri(): string {
  return config.desktopRedirectUri || `${config.publicUrl}/desktop-auth/callback`
}

export function desktopAuthMetadata() {
  return {
    clientId: config.desktopClientId,
    redirectUri: defaultRedirectUri(),
  }
}

export class DesktopAuthService {
  readonly clientId: string
  readonly redirectUri: string
  private readonly deps: DesktopAuthDeps
  private readonly accessTtlMs: number
  private readonly refreshTtlMs: number
  private readonly flowTtlMs: number
  private readonly codeTtlMs: number
  private readonly now: () => number

  constructor(deps: DesktopAuthDeps, options: DesktopAuthOptions = {}) {
    this.deps = deps
    this.clientId = options.clientId ?? config.desktopClientId
    this.redirectUri = options.redirectUri ?? defaultRedirectUri()
    this.accessTtlMs = (options.accessTtlSeconds ?? config.desktopAccessTtlSeconds) * 1000
    this.refreshTtlMs = (options.refreshTtlSeconds ?? config.desktopRefreshTtlSeconds) * 1000
    this.flowTtlMs = (options.flowTtlSeconds ?? config.desktopFlowTtlSeconds) * 1000
    this.codeTtlMs = (options.codeTtlSeconds ?? config.desktopCodeTtlSeconds) * 1000
    this.now = options.now ?? Date.now
  }

  /** Validate and persist a pending Authorization Code + PKCE request. */
  startFlow(input: {
    clientId: string
    redirectUri: string
    codeChallenge: string
    codeChallengeMethod: string
    state: string
  }): { state: string; expiresAt: number } {
    if (input.clientId !== this.clientId) {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "Unknown desktop client")
    }
    if (input.redirectUri !== this.redirectUri) {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "Unregistered callback URI")
    }
    if (input.codeChallengeMethod !== "S256") {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "PKCE code_challenge_method must be S256")
    }
    if (!PKCE_CHALLENGE.test(input.codeChallenge)) {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "Invalid PKCE code_challenge")
    }
    if (!STATE_PATTERN.test(input.state)) {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "Invalid state parameter")
    }
    const now = this.now()
    const existing = this.flow(input.state)
    if (existing) {
      if (
        existing.client_id !== input.clientId ||
        existing.redirect_uri !== input.redirectUri ||
        existing.code_challenge !== input.codeChallenge ||
        existing.code_challenge_method !== input.codeChallengeMethod
      ) {
        throw new HttpError(400, "INVALID_AUTH_REQUEST", "State was already used for another request")
      }
      if (existing.status !== "pending") {
        throw new HttpError(400, "INVALID_AUTH_REQUEST", "Authorization request was already completed")
      }
      if (existing.expires_at <= now) {
        throw new HttpError(400, "INVALID_AUTH_REQUEST", "Authorization request expired")
      }
      return { state: existing.state, expiresAt: existing.expires_at }
    }
    const expiresAt = now + this.flowTtlMs
    db.query(
      "INSERT INTO desktop_auth_flows (state, client_id, redirect_uri, code_challenge, code_challenge_method, status, expires_at, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)",
    ).run(
      input.state,
      input.clientId,
      input.redirectUri,
      input.codeChallenge,
      input.codeChallengeMethod,
      expiresAt,
      now,
    )
    return { state: input.state, expiresAt }
  }

  private flow(state: string): FlowRow | null {
    return (
      db.query<FlowRow, [string]>("SELECT * FROM desktop_auth_flows WHERE state = ?").get(state) ?? null
    )
  }

  /** Browser-side approval: verify the BackAI browser session and mint a one-time code. */
  async completeFlow(state: string, rawCookie: string): Promise<{ redirect: string }> {
    const now = this.now()
    const flow = this.flow(state)
    if (!flow || flow.status !== "pending" || flow.expires_at <= now) {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "Authorization request is missing or expired")
    }
    const cookie = sanitizeCookie(rawCookie)
    if (!cookie) throw new HttpError(401, "UNAUTHENTICATED", "Sign in to UMBA CODE")
    const identity = await this.deps.whoami(cookie)
    if (!identity) throw new HttpError(401, "UNAUTHENTICATED", "Sign in to UMBA CODE")
    const profile = await this.deps.profile(cookie).catch(() => null)
    const code = `${CODE_PREFIX}${base64url(randomBytes(32))}`
    const codeHash = sha256Hex(code)
    const codeEnc = encryptSecret(code)
    const updated = db
      .query(
        "UPDATE desktop_auth_flows SET status = 'approved', tenant_id = ?, user_id = ?, email = ?, name = ?, session_enc = ?, code_hash = ?, code_enc = ?, code_expires_at = ? WHERE state = ? AND status = 'pending' AND expires_at > ?",
      )
      .run(
        identity.tenantId,
        identity.userId,
        profile?.email ?? null,
        profile?.name ?? null,
        encryptSecret(cookie),
        codeHash,
        codeEnc,
        now + this.codeTtlMs,
        state,
        now,
      )
    if ((updated.changes ?? 0) !== 1) {
      throw new HttpError(409, "INVALID_AUTH_REQUEST", "Authorization request was already completed")
    }
    const redirect = new URL(this.redirectUri)
    redirect.searchParams.set("code", code)
    redirect.searchParams.set("state", state)
    logInfo("desktop auth approved", { tenantId: identity.tenantId, userId: identity.userId })
    return { redirect: redirect.toString() }
  }

  denyFlow(state: string): { ok: true } {
    const now = this.now()
    const result = db
      .query(
        "UPDATE desktop_auth_flows SET status = 'denied' WHERE state = ? AND status = 'pending' AND expires_at > ?",
      )
      .run(state, now)
    if ((result.changes ?? 0) !== 1) {
      throw new HttpError(400, "INVALID_AUTH_REQUEST", "Authorization request is missing or expired")
    }
    return { ok: true }
  }

  pollFlow(state: string):
    | { status: "pending"; expiresAt: number }
    | { status: "approved"; code: string }
    | { status: "denied" }
    | { status: "expired" }
    | { status: "consumed" } {
    const now = this.now()
    const flow = this.flow(state)
    if (!flow) return { status: "expired" }
    if (flow.status === "pending") {
      if (flow.expires_at <= now) return { status: "expired" }
      return { status: "pending", expiresAt: flow.expires_at }
    }
    if (flow.status === "denied") return { status: "denied" }
    if (flow.status !== "approved" || !flow.code_enc || !flow.code_expires_at) return { status: "expired" }
    if (flow.code_used_at != null) return { status: "consumed" }
    if (flow.code_expires_at <= now) return { status: "expired" }
    return { status: "approved", code: decryptSecret(flow.code_enc) }
  }

  private issueTokens(
    sessionId: string,
    account: DesktopAccount,
    now: number,
  ): DesktopTokenResponse {
    const accessToken = `${CLIENT_AUTH_PREFIX}${base64url(randomBytes(32))}`
    const refreshToken = `${REFRESH_PREFIX}${base64url(randomBytes(48))}`
    const accessHash = sha256Hex(accessToken)
    const refreshHash = sha256Hex(refreshToken)
    db.query(
      "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'access', ?, ?)",
    ).run(accessHash, sessionId, now + this.accessTtlMs, now)
    db.query(
      "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'refresh', ?, ?)",
    ).run(refreshHash, sessionId, now + this.refreshTtlMs, now)
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: "Bearer",
      expires_in: Math.floor(this.accessTtlMs / 1000),
      refresh_expires_in: Math.floor(this.refreshTtlMs / 1000),
      account,
    }
  }

  private accountFromSession(session: SessionRow): DesktopAccount {
    return {
      tenantId: session.tenant_id,
      userId: session.user_id,
      ...(session.email ? { email: session.email } : {}),
      ...(session.name ? { name: session.name } : {}),
    }
  }

  /** Exchange a single-use authorization code. PKCE verifier must match the stored S256 challenge. */
  exchangeCode(input: {
    code: string
    codeVerifier: string
    clientId: string
    redirectUri: string
  }): DesktopTokenResponse {
    const now = this.now()
    if (input.clientId !== this.clientId) {
      throw new HttpError(400, "INVALID_GRANT", "Unknown desktop client")
    }
    if (input.redirectUri !== this.redirectUri) {
      throw new HttpError(400, "INVALID_GRANT", "Callback URI does not match the authorization request")
    }
    if (!input.code || input.code.length > 256) {
      throw new HttpError(400, "INVALID_GRANT", "Authorization code is required")
    }
    if (!PKCE_VERIFIER.test(input.codeVerifier)) {
      throw new HttpError(400, "INVALID_GRANT", "Invalid PKCE code_verifier")
    }
    const codeHash = sha256Hex(input.code)
    const flow =
      db.query<FlowRow, [string]>("SELECT * FROM desktop_auth_flows WHERE code_hash = ?").get(codeHash) ??
      null
    if (!flow || flow.status !== "approved" || !flow.code_hash || !flow.session_enc) {
      throw new HttpError(400, "INVALID_GRANT", "Invalid or expired authorization code")
    }
    if (flow.code_used_at != null) {
      throw new HttpError(400, "INVALID_GRANT", "Authorization code was already used")
    }
    if (!flow.code_expires_at || flow.code_expires_at <= now) {
      throw new HttpError(400, "INVALID_GRANT", "Authorization code expired")
    }
    if (!equalStrings(codeHash, flow.code_hash)) {
      throw new HttpError(400, "INVALID_GRANT", "Invalid authorization code")
    }
    if (flow.client_id !== input.clientId || flow.redirect_uri !== input.redirectUri) {
      throw new HttpError(400, "INVALID_GRANT", "Authorization request binding mismatch")
    }
    if (!equalStrings(pkceChallenge(input.codeVerifier), flow.code_challenge)) {
      throw new HttpError(400, "INVALID_GRANT", "PKCE verification failed")
    }
    if (!flow.tenant_id || !flow.user_id) {
      throw new HttpError(400, "INVALID_GRANT", "Authorization request has no identity")
    }
    const consumed = db
      .query(
        "UPDATE desktop_auth_flows SET code_used_at = ? WHERE state = ? AND code_used_at IS NULL",
      )
      .run(now, flow.state)
    if ((consumed.changes ?? 0) !== 1) {
      throw new HttpError(400, "INVALID_GRANT", "Authorization code was already used")
    }
    const sessionId = `das_${base64url(randomBytes(18))}`
    db.query(
      "INSERT INTO desktop_auth_sessions (id, tenant_id, user_id, email, name, session_enc, created_at, last_refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      sessionId,
      flow.tenant_id,
      flow.user_id,
      flow.email,
      flow.name,
      flow.session_enc,
      now,
      now,
    )
    const account: DesktopAccount = {
      tenantId: flow.tenant_id,
      userId: flow.user_id,
      ...(flow.email ? { email: flow.email } : {}),
      ...(flow.name ? { name: flow.name } : {}),
    }
    logInfo("desktop auth code exchanged", { tenantId: account.tenantId, userId: account.userId })
    return this.issueTokens(sessionId, account, now)
  }

  private token(tokenHash: string): TokenRow | null {
    return (
      db.query<TokenRow, [string]>("SELECT * FROM desktop_auth_tokens WHERE token_hash = ?").get(tokenHash) ??
      null
    )
  }

  private session(sessionId: string): SessionRow | null {
    return (
      db.query<SessionRow, [string]>("SELECT * FROM desktop_auth_sessions WHERE id = ?").get(sessionId) ??
      null
    )
  }

  private revokeSession(sessionId: string, now: number) {
    db.query("UPDATE desktop_auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(
      now,
      sessionId,
    )
    db.query(
      "UPDATE desktop_auth_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL",
    ).run(now, sessionId)
  }

  /** Rotate a refresh token. Reuse of an already rotated token revokes the entire session. */
  async refresh(refreshToken: string, clientId?: string): Promise<DesktopTokenResponse> {
    const now = this.now()
    if (clientId !== undefined && clientId !== this.clientId) {
      throw new HttpError(400, "INVALID_GRANT", "Unknown desktop client")
    }
    if (!refreshToken.startsWith(REFRESH_PREFIX)) {
      throw new HttpError(401, "INVALID_GRANT", "Invalid refresh token")
    }
    const tokenHash = sha256Hex(refreshToken)
    const row = this.token(tokenHash)
    if (!row || row.kind !== "refresh") {
      throw new HttpError(401, "INVALID_GRANT", "Invalid refresh token")
    }
    const session = this.session(row.session_id)
    if (!session) throw new HttpError(401, "INVALID_GRANT", "Session not found")
    if (row.revoked_at != null) {
      this.revokeSession(session.id, now)
      throw new HttpError(401, "INVALID_GRANT", "Refresh token reuse detected; session revoked")
    }
    if (session.revoked_at != null || row.expires_at <= now) {
      throw new HttpError(401, "INVALID_GRANT", "Refresh token expired or session revoked")
    }
    let cookie: string
    try {
      cookie = decryptSecret(session.session_enc)
    } catch {
      this.revokeSession(session.id, now)
      throw new HttpError(401, "INVALID_GRANT", "Stored session cannot be read")
    }
    const identity = await this.deps.whoami(cookie).catch(() => null)
    if (!identity || identity.tenantId !== session.tenant_id || identity.userId !== session.user_id) {
      this.revokeSession(session.id, now)
      throw new HttpError(401, "INVALID_GRANT", "BackAI session is no longer valid")
    }
    const nextAccess = `${CLIENT_AUTH_PREFIX}${base64url(randomBytes(32))}`
    const nextRefresh = `${REFRESH_PREFIX}${base64url(randomBytes(48))}`
    const nextAccessHash = sha256Hex(nextAccess)
    const nextRefreshHash = sha256Hex(nextRefresh)
    const rotated = db
      .query(
        "UPDATE desktop_auth_tokens SET revoked_at = ?, replaced_by = ? WHERE token_hash = ? AND revoked_at IS NULL",
      )
      .run(now, nextRefreshHash, tokenHash)
    if ((rotated.changes ?? 0) !== 1) {
      this.revokeSession(session.id, now)
      throw new HttpError(401, "INVALID_GRANT", "Refresh token was rotated concurrently")
    }
    db.query(
      "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'access', ?, ?)",
    ).run(nextAccessHash, session.id, now + this.accessTtlMs, now)
    db.query(
      "INSERT INTO desktop_auth_tokens (token_hash, session_id, kind, expires_at, created_at) VALUES (?, ?, 'refresh', ?, ?)",
    ).run(nextRefreshHash, session.id, now + this.refreshTtlMs, now)
    db.query("UPDATE desktop_auth_sessions SET last_refreshed_at = ? WHERE id = ?").run(now, session.id)
    return {
      access_token: nextAccess,
      refresh_token: nextRefresh,
      token_type: "Bearer",
      expires_in: Math.floor(this.accessTtlMs / 1000),
      refresh_expires_in: Math.floor(this.refreshTtlMs / 1000),
      account: this.accountFromSession(session),
    }
  }

  authenticate(accessToken: string): {
    sessionId: string
    identity: Identity
    cookie: string
    account: DesktopAccount
    expiresAt: number
  } | null {
    if (!accessToken.startsWith(CLIENT_AUTH_PREFIX)) return null
    const now = this.now()
    const row = this.token(sha256Hex(accessToken))
    if (!row || row.kind !== "access" || row.revoked_at != null || row.expires_at <= now) return null
    const session = this.session(row.session_id)
    if (!session || session.revoked_at != null) return null
    let cookie: string
    try {
      cookie = decryptSecret(session.session_enc)
    } catch {
      return null
    }
    return {
      sessionId: session.id,
      identity: { tenantId: session.tenant_id, userId: session.user_id },
      cookie,
      account: this.accountFromSession(session),
      expiresAt: row.expires_at,
    }
  }

  sessionInfo(accessToken: string): {
    account: DesktopAccount
    expiresAt: number
    scope: "desktop"
  } {
    const auth = this.authenticate(accessToken)
    if (!auth) throw new HttpError(401, "INVALID_TOKEN", "Desktop token is invalid or expired")
    return { account: auth.account, expiresAt: auth.expiresAt, scope: "desktop" }
  }

  revoke(token: string): { ok: true } {
    const now = this.now()
    const row = this.token(sha256Hex(token))
    if (row) this.revokeSession(row.session_id, now)
    return { ok: true }
  }

  async logout(token: string): Promise<{ ok: true }> {
    const now = this.now()
    const row = this.token(sha256Hex(token))
    if (row) {
      const session = this.session(row.session_id)
      this.revokeSession(row.session_id, now)
      if (session) {
        try {
          const cookie = decryptSecret(session.session_enc)
          await this.deps.signOut(cookie).catch(() => undefined)
        } catch {
          // Session is still revoked locally.
        }
      }
      logInfo("desktop auth session revoked", { sessionId: row.session_id })
    }
    return { ok: true }
  }

  /** Drop long-expired authorization flows. Replay protection relies on code_used_at, not flow logs. */
  sweep(): void {
    const now = this.now()
    db.query("DELETE FROM desktop_auth_flows WHERE expires_at < ? AND created_at < ?").run(
      now - 24 * 3600 * 1000,
      now - 24 * 3600 * 1000,
    )
    db.query(
      "DELETE FROM desktop_auth_sessions WHERE revoked_at IS NOT NULL AND revoked_at < ?",
    ).run(now - 30 * 24 * 3600 * 1000)
  }
}

export function createDesktopAuthService(): DesktopAuthService {
  return new DesktopAuthService({
    whoami,
    profile: authProfile,
    signOut: signOutBackai,
  })
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization")
  if (!header) return null
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
  return match?.[1] ?? null
}
