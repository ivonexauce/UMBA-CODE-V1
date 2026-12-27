import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useRouter } from "../router"
import { Callout, LoadingPanel, PageHero, StatePanel } from "../components/ui"
import { Icon } from "../components/Icon"
import {
  ApiError,
  lookupSession,
  signInWithEmail,
  signOutAccount,
  signUpWithEmail,
  type AccountSession,
} from "../lib/api"
import { formatDateLabel } from "../lib/format"

type AccountState =
  | { kind: "loading" }
  | { kind: "unavailable"; message: string }
  | { kind: "signed-out" }
  | { kind: "signed-in"; session: AccountSession }

type AuthMode = "signin" | "signup"

export function AccountPage() {
  const router = useRouter()
  const [state, setState] = useState<AccountState>({ kind: "loading" })
  const [mode, setMode] = useState<AuthMode>("signin")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  async function refreshSession() {
    setState({ kind: "loading" })
    const lookup = await lookupSession()
    if (!alive.current) return lookup
    if (lookup.state === "authenticated") setState({ kind: "signed-in", session: lookup.session })
    else if (lookup.state === "signed-out") setState({ kind: "signed-out" })
    else setState({ kind: "unavailable", message: lookup.message })
    return lookup
  }

  useEffect(() => {
    void refreshSession()
  }, [])

  function switchMode(next: AuthMode) {
    setMode(next)
    setError(null)
    setNotice(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)
    const trimmedEmail = email.trim()
    const trimmedName = name.trim()
    if (mode === "signup" && !trimmedName) {
      setError("Name is required to create an account.")
      return
    }
    if (!trimmedEmail) {
      setError("Email is required.")
      return
    }
    if (!password) {
      setError("Password is required.")
      return
    }
    setBusy(true)
    try {
      if (mode === "signup") await signUpWithEmail(trimmedName, trimmedEmail, password)
      else await signInWithEmail(trimmedEmail, password)
      setPassword("")
      const lookup = await lookupSession()
      if (!alive.current) return
      if (lookup.state === "authenticated") {
        setState({ kind: "signed-in", session: lookup.session })
        setNotice(
          mode === "signup"
            ? "Your UMBA Account was created and signed in. New tenants can take a brief moment to provision before the console opens."
            : "You are signed in.",
        )
        if (mode === "signup") setName("")
        return
      }
      if (lookup.state === "signed-out") {
        setError(
          "The auth request succeeded, but /api/auth/get-session still reports signed out. Cookies may be blocked or the gateway proxy may not be attached.",
        )
        setState({ kind: "signed-out" })
        return
      }
      setState({ kind: "unavailable", message: lookup.message })
    } catch (reason) {
      if (!alive.current) return
      if (reason instanceof ApiError) {
        if (reason.unavailable) {
          setState({ kind: "unavailable", message: reason.message })
        } else {
          setError(reason.message)
        }
      } else {
        setError("Authentication failed. Please try again.")
      }
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    setError(null)
    setNotice(null)
    try {
      await signOutAccount()
    } catch (reason) {
      if (reason instanceof ApiError && !reason.unavailable) {
        setError(reason.message)
      }
    }
    const lookup = await lookupSession()
    if (!alive.current) return
    if (lookup.state === "authenticated") {
      setState({ kind: "signed-in", session: lookup.session })
      setError("The sign-out request completed but the session is still active. Reload to check again.")
    } else if (lookup.state === "signed-out") {
      setState({ kind: "signed-out" })
      setNotice("You have been signed out.")
    } else {
      setState({ kind: "unavailable", message: lookup.message })
    }
    setSigningOut(false)
  }

  return (
    <>
      <PageHero
        eyebrow="UMBA Account"
        title="One account for identity, console and desktop handoff"
        lead="UMBA Account uses the connected BackAI Better Auth email/password flow through the gateway's same-origin /api/auth/* proxy. It is identity and workspace access — not third-party AI credits."
      />

      <section className="section section-tight">
        <div className="container account-layout">
          <div className="account-main">
            {state.kind === "loading" ? (
              <LoadingPanel title="Checking for an active UMBA Account session…">
                <p>Asking this origin's /api/auth/get-session endpoint. If no gateway is connected, an explicit unavailable message will appear.</p>
              </LoadingPanel>
            ) : null}

            {state.kind === "unavailable" ? (
              <StatePanel
                tone="warning"
                icon="alert"
                title="Account backend unavailable"
                actions={
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshSession()}>
                      <Icon name="refresh" size={14} /> Retry
                    </button>
                    <Link className="btn btn-primary btn-sm" to="/docs/troubleshooting">
                      Account troubleshooting
                    </Link>
                  </>
                }
              >
                <p>{state.message}</p>
                <p>
                  On a static-only deployment there is no same-origin auth backend. To enable account sign-in, deploy the optional Node server with{" "}
                  <code className="inline-code">UMBA_GATEWAY_ORIGIN</code> pointing at a reachable UMBA Gateway and set the gateway's{" "}
                  <code className="inline-code">UMBA_PUBLIC_URL</code> to this website origin. Nothing is simulated here.
                </p>
              </StatePanel>
            ) : null}

            {state.kind === "signed-out" ? (
              <div className="auth-panel panel">
                <div className="auth-tabs" role="group" aria-label="Account form mode">
                  <button type="button" className={`auth-tab${mode === "signin" ? " is-active" : ""}`} aria-pressed={mode === "signin"} onClick={() => switchMode("signin")}>
                    Sign in
                  </button>
                  <button type="button" className={`auth-tab${mode === "signup" ? " is-active" : ""}`} aria-pressed={mode === "signup"} onClick={() => switchMode("signup")}>
                    Create account
                  </button>
                </div>

                <h2>{mode === "signup" ? "Create an UMBA Account" : "Sign in to UMBA Account"}</h2>
                <p className="auth-intro">
                  {mode === "signup"
                    ? "Email and password only. Social sign-in, SSO, 2FA, email verification and password reset are not implemented on this website."
                    : "Use the email and password for your UMBA Account on this deployment. The page only talks to same-origin /api/auth/* endpoints."}
                </p>

                {notice ? (
                  <div className="inline-message inline-message-success" role="status">
                    {notice}
                  </div>
                ) : null}
                {error ? (
                  <div className="inline-message inline-message-error" role="alert">
                    {error}
                  </div>
                ) : null}

                <form onSubmit={submit} className="form-stack" noValidate>
                  {mode === "signup" ? (
                    <div className="field">
                      <label htmlFor="account-name">Name</label>
                      <input
                        id="account-name"
                        name="name"
                        className="input"
                        type="text"
                        autoComplete="name"
                        placeholder="Your name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        disabled={busy}
                      />
                    </div>
                  ) : null}
                  <div className="field">
                    <label htmlFor="account-email">Email</label>
                    <input
                      id="account-email"
                      name="email"
                      className="input"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="account-password">Password</label>
                    <input
                      id="account-password"
                      name="password"
                      className="input"
                      type="password"
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      placeholder="Password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                    {busy ? "Submitting…" : mode === "signup" ? "Create account" : "Sign in"}
                  </button>
                </form>
                <p className="form-footnote">
                  {mode === "signup" ? (
                    <>
                      Already have an account?{" "}
                      <button type="button" className="link-button" onClick={() => switchMode("signin")}>
                        Sign in
                      </button>
                    </>
                  ) : (
                    <>
                      Need an account?{" "}
                      <button type="button" className="link-button" onClick={() => switchMode("signup")}>
                        Create one
                      </button>
                    </>
                  )}
                </p>
              </div>
            ) : null}

            {state.kind === "signed-in" ? (
              <div className="account-card panel">
                <div className="account-card-head">
                  <span className="account-avatar" aria-hidden="true">
                    <Icon name="lock" size={22} />
                  </span>
                  <div>
                    <p className="eyebrow">Signed in</p>
                    <h2>{state.session.user.name || state.session.user.email || "UMBA Account"}</h2>
                    {state.session.user.email ? <p className="account-email">{state.session.user.email}</p> : null}
                  </div>
                </div>

                {notice ? (
                  <div className="inline-message inline-message-success" role="status">
                    {notice}
                  </div>
                ) : null}
                {error ? (
                  <div className="inline-message inline-message-error" role="alert">
                    {error}
                  </div>
                ) : null}

                <dl className="detail-list">
                  <div>
                    <dt>User ID</dt>
                    <dd>{state.session.user.id ?? "Not returned by the auth endpoint"}</dd>
                  </div>
                  <div>
                    <dt>Email verified</dt>
                    <dd>{typeof state.session.user.emailVerified === "boolean" ? (state.session.user.emailVerified ? "Yes" : "No") : "Not returned"}</dd>
                  </div>
                  <div>
                    <dt>Session expires</dt>
                    <dd>{state.session.session?.expiresAt ? formatDateLabel(state.session.session.expiresAt) : "Not returned"}</dd>
                  </div>
                </dl>

                <div className="inline-actions">
                  <button type="button" className="btn btn-primary" onClick={() => router.navigate("/console")}>
                    Open Developer Console <Icon name="arrow-right" size={16} />
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => void signOut()} disabled={signingOut}>
                    {signingOut ? "Signing out…" : "Sign out"}
                  </button>
                </div>

                <p className="small-note">
                  Profile editing, password changes and account deletion are not offered here because those endpoints were not verified. Sign out ends the
                  backend session through <code className="inline-code">POST /api/auth/sign-out</code>.
                </p>
              </div>
            ) : null}
          </div>

          <aside className="account-aside">
            <Callout tone="important" title="An account is not an AI allowance">
              <p>
                Creating an UMBA Account does not grant third-party model access, credits or quotas. Model access comes from your deployment's BackAI
                catalog or provider keys you configure per workspace. Read <Link to="/free-ai">Free AI &amp; BYOK</Link>.
              </p>
            </Callout>

            <div className="panel">
              <h2>What this page does with your data</h2>
              <ul className="check-list">
                <li>
                  <Icon name="check" size={15} /> Sends credentials only to same-origin <code className="inline-code">/api/auth/*</code>.
                </li>
                <li>
                  <Icon name="check" size={15} /> Keeps form fields in memory; nothing is written to localStorage or sessionStorage.
                </li>
                <li>
                  <Icon name="check" size={15} /> Reads no tracking cookies and loads no analytics or third-party scripts.
                </li>
                <li>
                  <Icon name="alert" size={15} /> If the gateway is missing or unreachable, shows an unavailable state instead of simulating sign-in.
                </li>
              </ul>
              <Link className="text-link" to="/legal/privacy">
                Privacy policy <Icon name="arrow-right" size={14} />
              </Link>
            </div>

            <figure className="evidence-card">
              <div className="shot-frame">
                <img
                  src="/assets/screenshots/account-signin.webp"
                  alt="Gateway-hosted UMBA Account sign-in screen captured during the V1 UI audit"
                  width={1100}
                  height={773}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <figcaption>
                <strong>V1 UI audit evidence</strong>
                <span>
                  Gateway-hosted account sign-in page used during verification. See <Link to="/docs/umba-account">UMBA Account docs</Link>.
                </span>
              </figcaption>
            </figure>
          </aside>
        </div>
      </section>
    </>
  )
}
