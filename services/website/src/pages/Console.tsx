import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link, useRouter } from "../router"
import { Badge, Callout, CodeBlock, CopyButton, LoadingPanel, StatePanel } from "../components/ui"
import { Icon } from "../components/Icon"
import { consoleNav, consoleSection, type ConsoleNavItem } from "../data/site"
import {
  createApiKey,
  getMe,
  listApiKeys,
  listWorkspaces,
  lookupSession,
  revokeApiKey,
  signOutAccount,
  type AccountSession,
  type ApiKeyRecord,
  type MeResponse,
  type WorkspaceRecord,
} from "../lib/api"
import { formatDateTime, formatTimestamp } from "../lib/format"
import {
  ConsoleContext,
  ErrorBanner,
  SignInRequiredPanel,
  errorText,
  isUnauthorized,
  prettyJson,
  useConsole,
  type ConsoleContextValue,
} from "./console-shared"
import { ModelsSection, ProjectsSection, ProvidersSection } from "./ConsoleWorkspace"

type GateState =
  | { kind: "loading" }
  | { kind: "unavailable"; message: string }
  | { kind: "signed-out" }
  | { kind: "signed-in"; session: AccountSession }

function ConsoleNotice({ section, children }: { section: ConsoleNavItem; children: ReactNode }) {
  return (
    <div className="console-page">
      <div className="container console-top">
        <div>
          <p className="eyebrow">Developer Console</p>
          <h1>{section.label}</h1>
        </div>
      </div>
      <div className="container console-notice">{children}</div>
    </div>
  )
}

export function ConsolePage({ path }: { path: string }) {
  const section = consoleSection(path)
  const [gate, setGate] = useState<GateState>({ kind: "loading" })
  const alive = useRef(true)

  async function checkGate() {
    setGate({ kind: "loading" })
    const lookup = await lookupSession()
    if (!alive.current) return
    if (lookup.state === "authenticated") setGate({ kind: "signed-in", session: lookup.session })
    else if (lookup.state === "signed-out") setGate({ kind: "signed-out" })
    else setGate({ kind: "unavailable", message: lookup.message })
  }

  useEffect(() => {
    alive.current = true
    void checkGate()
    return () => {
      alive.current = false
    }
  }, [])

  if (gate.kind === "loading") {
    return (
      <ConsoleNotice section={section}>
        <LoadingPanel title="Checking your UMBA Account session…">
          <p>
            Asking <code className="inline-code">GET /api/auth/get-session</code> on this origin. The console needs an active account session before it
            calls any gateway API.
          </p>
        </LoadingPanel>
      </ConsoleNotice>
    )
  }

  if (gate.kind === "unavailable") {
    return (
      <ConsoleNotice section={section}>
        <StatePanel
          tone="warning"
          icon="alert"
          title="Console auth backend unavailable"
          actions={
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void checkGate()}>
                <Icon name="refresh" size={14} /> Retry
              </button>
              <Link className="btn btn-primary btn-sm" to="/account">
                UMBA Account page <Icon name="arrow-right" size={14} />
              </Link>
            </>
          }
        >
          <p>{gate.message}</p>
          <p>
            The developer console only works when this origin serves or proxies the UMBA Gateway under <code className="inline-code">/api/auth/*</code>{" "}
            and <code className="inline-code">/api/umba/*</code>. Nothing is simulated on a static-only deployment.
          </p>
        </StatePanel>
      </ConsoleNotice>
    )
  }

  if (gate.kind === "signed-out") {
    return (
      <ConsoleNotice section={section}>
        <StatePanel
          tone="warning"
          icon="lock"
          title="Sign in to open the Developer Console"
          actions={
            <>
              <Link className="btn btn-primary btn-sm" to="/account">
                Sign in with UMBA Account <Icon name="arrow-right" size={14} />
              </Link>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void checkGate()}>
                <Icon name="refresh" size={14} /> Retry
              </button>
            </>
          }
        >
          <p>
            <code className="inline-code">/api/auth/get-session</code> reports no active session for this origin. Sign in or create an UMBA Account on
            this deployment first.
          </p>
          <p>
            If you just signed in, cookies may be blocked or the gateway's <code className="inline-code">UMBA_PUBLIC_URL</code> may not match this
            origin. See <Link to="/docs/troubleshooting">troubleshooting</Link>.
          </p>
        </StatePanel>
      </ConsoleNotice>
    )
  }

  return <ConsoleApp session={gate.session} section={section} path={path} />
}

type MeState =
  | { kind: "loading" }
  | { kind: "unauthorized"; message: string }
  | { kind: "error"; error: unknown }
  | { kind: "ready"; me: MeResponse }

function ConsoleApp({ session, section, path }: { session: AccountSession; section: ConsoleNavItem; path: string }) {
  const [meState, setMeState] = useState<MeState>({ kind: "loading" })
  const [meReloadKey, setMeReloadKey] = useState(0)
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[] | null>(null)
  const [workspacesLoading, setWorkspacesLoading] = useState(false)
  const [workspacesError, setWorkspacesError] = useState<unknown>(null)
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setMeState({ kind: "loading" })
    getMe()
      .then((me) => {
        if (active) setMeState({ kind: "ready", me })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (isUnauthorized(error)) setMeState({ kind: "unauthorized", message: errorText(error) })
        else setMeState({ kind: "error", error })
      })
    return () => {
      active = false
    }
  }, [meReloadKey])

  const meReady = meState.kind === "ready"

  useEffect(() => {
    if (!meReady) return
    let active = true
    setWorkspacesLoading(true)
    setWorkspacesError(null)
    listWorkspaces()
      .then((list) => {
        if (!active) return
        setWorkspaces(list)
        setSelectedWorkspaceId((previous) => {
          if (previous && list.some((workspace) => workspace.id === previous)) return previous
          return list[0]?.id ?? null
        })
      })
      .catch((error: unknown) => {
        if (!active) return
        setWorkspacesError(error)
      })
      .finally(() => {
        if (active) setWorkspacesLoading(false)
      })
    return () => {
      active = false
    }
  }, [meReady, meReloadKey])

  async function refreshWorkspaces(preferredId?: string): Promise<WorkspaceRecord[]> {
    setWorkspacesLoading(true)
    try {
      const list = await listWorkspaces()
      setWorkspaces(list)
      setWorkspacesError(null)
      setSelectedWorkspaceId((previous) => {
        if (preferredId && list.some((workspace) => workspace.id === preferredId)) return preferredId
        if (previous && list.some((workspace) => workspace.id === previous)) return previous
        return list[0]?.id ?? null
      })
      return list
    } catch (error) {
      setWorkspacesError(error)
      throw error
    } finally {
      setWorkspacesLoading(false)
    }
  }

  if (meState.kind === "loading") {
    return (
      <ConsoleNotice section={section}>
        <LoadingPanel title="Loading your gateway profile…">
          <p>
            Session found. Asking <code className="inline-code">GET /api/umba/me</code> for your tenant identity and entitlements.
          </p>
        </LoadingPanel>
      </ConsoleNotice>
    )
  }

  if (meState.kind === "unauthorized") {
    return (
      <ConsoleNotice section={section}>
        <SignInRequiredPanel
          message={`The gateway rejected GET /api/umba/me with HTTP 401 while checking your console access. ${meState.message} You may need to sign in again, or the gateway may not accept this session cookie yet.`}
          onRetry={() => setMeReloadKey((key) => key + 1)}
        />
      </ConsoleNotice>
    )
  }

  if (meState.kind === "error") {
    return (
      <ConsoleNotice section={section}>
        <StatePanel
          tone="warning"
          icon="alert"
          title="Gateway profile could not be loaded"
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMeReloadKey((key) => key + 1)}>
              <Icon name="refresh" size={14} /> Retry
            </button>
          }
        >
          <p>{errorText(meState.error, "GET /api/umba/me failed.")}</p>
          <p>
            The console will not show placeholder identity data. Check that the same-origin UMBA Gateway is reachable and that its BackAI backend is
            healthy.
          </p>
        </StatePanel>
      </ConsoleNotice>
    )
  }

  const contextValue: ConsoleContextValue = {
    session,
    me: meState.me,
    refreshMe: () => setMeReloadKey((key) => key + 1),
    workspaces,
    workspacesLoading,
    workspacesError,
    selectedWorkspaceId,
    selectWorkspace: (id: string) => setSelectedWorkspaceId(id),
    refreshWorkspaces,
  }

  return (
    <ConsoleContext.Provider value={contextValue}>
      <ConsoleLayout session={session} me={meState.me} section={section} path={path}>
        <ConsoleSectionSwitch path={path} />
      </ConsoleLayout>
    </ConsoleContext.Provider>
  )
}

function ConsoleLayout({
  session,
  me,
  section,
  path,
  children,
}: {
  session: AccountSession
  me: MeResponse
  section: ConsoleNavItem
  path: string
  children: ReactNode
}) {
  return (
    <div className="console-page">
      <div className="container console-top">
        <div>
          <p className="eyebrow">Developer Console</p>
          <h1>{section.label}</h1>
          <p className="console-sub">
            Signed in as <strong>{session.user.email ?? session.user.name ?? "UMBA Account"}</strong> · Tenant{" "}
            <code className="inline-code">{me.identity.tenantId || "not returned"}</code>
          </p>
        </div>
        <div className="console-top-actions">
          <Link to="/account" className="btn btn-sm btn-secondary">
            Account page
          </Link>
          <Link to="/developers" className="btn btn-sm btn-ghost">
            API reference
          </Link>
        </div>
      </div>

      <div className="container console-layout">
        <aside className="console-sidebar">
          <nav className="console-nav" aria-label="Developer Console sections">
            <ul>
              {consoleNav.map((item) => {
                const active = item.href === path
                return (
                  <li key={item.href}>
                    <Link
                      to={item.href}
                      className={`console-nav-link${active ? " is-active" : ""}`}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon name={item.icon} size={17} />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
          <p className="console-sidebar-note">
            All requests go to same-origin <code className="inline-code">/api/umba/*</code> with your session cookie. Nothing in this console is
            persisted to browser storage.
          </p>
        </aside>
        <div className="console-main">{children}</div>
      </div>
    </div>
  )
}

function ConsoleSectionSwitch({ path }: { path: string }) {
  switch (path) {
    case "/console":
      return <OverviewSection />
    case "/console/organizations":
      return <OrganizationsSection />
    case "/console/projects":
      return <ProjectsSection />
    case "/console/api-keys":
      return <ApiKeysSection />
    case "/console/providers":
      return <ProvidersSection />
    case "/console/models":
      return <ModelsSection />
    case "/console/usage":
      return <UsageSection />
    case "/console/documentation":
      return <DocumentationSection />
    case "/console/settings":
      return <SettingsSection />
    default:
      return <OverviewSection />
  }
}

function OverviewSection() {
  const { session, me, workspaces, workspacesLoading, workspacesError, refreshWorkspaces, refreshMe } = useConsole()
  const user = session.user

  return (
    <div className="console-section">
      <div className="console-grid-2">
        <section className="panel">
          <div className="panel-head-row">
            <div>
              <h2>UMBA Account</h2>
              <p className="small-note">Session from GET /api/auth/get-session</p>
            </div>
            <Badge tone="green">Signed in</Badge>
          </div>
          <dl className="detail-list">
            <div>
              <dt>Name</dt>
              <dd>{user.name || "Not returned"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email || "Not returned"}</dd>
            </div>
            <div>
              <dt>Email verified</dt>
              <dd>{typeof user.emailVerified === "boolean" ? (user.emailVerified ? "Yes" : "No") : "Not returned"}</dd>
            </div>
            <div>
              <dt>User ID</dt>
              <dd>
                <code className="inline-code">{user.id ?? "Not returned"}</code>
              </dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head-row">
            <div>
              <h2>Gateway identity</h2>
              <p className="small-note">From GET /api/umba/me</p>
            </div>
            <div className="panel-head-actions">
              <Badge tone="blue">Authenticated</Badge>
              <button type="button" className="btn btn-sm btn-ghost" onClick={refreshMe} aria-label="Refresh gateway profile">
                <Icon name="refresh" size={14} /> Refresh
              </button>
            </div>
          </div>
          <dl className="detail-list">
            <div>
              <dt>Tenant ID</dt>
              <dd>
                <code className="inline-code">{me.identity.tenantId || "Not returned"}</code>
              </dd>
            </div>
            <div>
              <dt>Gateway user ID</dt>
              <dd>
                <code className="inline-code">{me.identity.userId || "Not returned"}</code>
              </dd>
            </div>
            <div>
              <dt>Entitlements payload</dt>
              <dd>{me.entitlements === null || me.entitlements === undefined ? "None returned" : "Received (read-only)"}</dd>
            </div>
          </dl>
          <p className="small-note">
            Entitlements are shown exactly as returned on the <Link to="/console/settings">Account Settings</Link> page. They do not imply third-party
            AI credits.
          </p>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Workspaces</h2>
            <p className="small-note">
              From <code className="inline-code">GET /api/umba/workspaces</code> — provisions a Default workspace and scoped engine key when none exists.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => void refreshWorkspaces().catch(() => {})}
            disabled={workspacesLoading}
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>

        {workspacesError ? <ErrorBanner error={workspacesError} prefix="Workspaces request failed:" /> : null}
        {workspacesLoading && workspaces === null && !workspacesError ? (
          <p className="empty-inline" role="status">
            Loading workspaces…
          </p>
        ) : null}
        {workspaces && workspaces.length > 0 ? (
          <ul className="workspace-summary-list">
            {workspaces.map((workspace) => (
              <li key={workspace.id}>
                <div>
                  <strong>{workspace.name}</strong>
                  <code className="inline-code">{workspace.id}</code>
                </div>
                <span className="workspace-summary-meta">
                  {typeof workspace.projectCount === "number"
                    ? `${workspace.projectCount} ${workspace.projectCount === 1 ? "project" : "projects"}`
                    : "Project count not returned"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {!workspacesLoading && workspaces && workspaces.length === 0 && !workspacesError ? (
          <p className="empty-inline">No workspaces were returned. Open Projects to create one.</p>
        ) : null}
        <div className="inline-actions">
          <Link className="btn btn-sm btn-secondary" to="/console/projects">
            Manage workspaces &amp; projects <Icon name="arrow-right" size={14} />
          </Link>
        </div>
      </section>

      <section className="panel">
        <h2>Jump back in</h2>
        <div className="console-quick-grid">
          <Link to="/console/projects" className="console-quick-card">
            <Icon name="projects" size={20} />
            <strong>Workspaces &amp; projects</strong>
            <span>Create workspaces and projects for your tenant.</span>
          </Link>
          <Link to="/console/api-keys" className="console-quick-card">
            <Icon name="key" size={20} />
            <strong>API Keys</strong>
            <span>Create and revoke tenant BackAI API keys with one-time secrets.</span>
          </Link>
          <Link to="/console/providers" className="console-quick-card">
            <Icon name="provider" size={20} />
            <strong>AI Providers</strong>
            <span>Configure encrypted BYOK workspace providers and model IDs.</span>
          </Link>
          <Link to="/console/models" className="console-quick-card">
            <Icon name="models" size={20} />
            <strong>Models</strong>
            <span>Inspect the live catalog from /api/umba/models.</span>
          </Link>
        </div>
      </section>

      <section className="panel">
        <h2>What this console does not provide</h2>
        <ul className="check-list">
          <li>
            <Icon name="alert" size={15} /> No organizations, teams, members or RBAC endpoints exist in this gateway — tenancy is the UMBA Account
            tenant.
          </li>
          <li>
            <Icon name="alert" size={15} /> Organizations, teams, members and RBAC endpoints do not exist in this gateway — tenancy is the UMBA Account
            tenant. <code className="inline-code">GET /api/umba/usage</code> exists, but this website console does not render it yet; the{" "}
            <Link to="/console/usage">Usage</Link> page states this explicitly.
          </li>
          <li>
            <Icon name="alert" size={15} /> No project deletion, rename or sharing endpoint exists, and workspaces cannot be renamed or deleted here.
          </li>
          <li>
            <Icon name="alert" size={15} /> API key secrets are shown only once at creation and are never listed again.
          </li>
          <li>
            <Icon name="alert" size={15} /> No profile editing, password change or account deletion flow is offered by this website.
          </li>
        </ul>
        <div className="inline-actions">
          <Link className="text-link" to="/docs/limitations">
            Known limitations <Icon name="arrow-right" size={14} />
          </Link>
          <Link className="text-link" to="/developers#limits">
            API limits &amp; boundaries <Icon name="arrow-right" size={14} />
          </Link>
        </div>
      </section>
    </div>
  )
}

function OrganizationsSection() {
  const { me, workspaces } = useConsole()
  const count = workspaces ? workspaces.length : null

  return (
    <div className="console-section">
      <StatePanel tone="neutral" icon="organizations" title="Organizations are not available in this build">
        <p>
          The gateway exposes no organization, team, member, invite or role endpoints. Access is scoped to the UMBA Account tenant returned by{" "}
          <code className="inline-code">GET /api/umba/me</code>.
        </p>
        <p>
          There is no shared-workspace membership or RBAC to manage here. This page states that explicitly rather than showing placeholder
          organizations or members.
        </p>
      </StatePanel>

      <section className="panel">
        <h2>Your tenancy</h2>
        <dl className="detail-list">
          <div>
            <dt>Tenant ID</dt>
            <dd>
              <code className="inline-code">{me.identity.tenantId || "Not returned"}</code>
            </dd>
          </div>
          <div>
            <dt>Workspace ownership</dt>
            <dd>
              Workspaces returned by <code className="inline-code">/api/umba/workspaces</code> belong to this tenant
              {count === null ? "." : count === 0 ? " (none returned yet)." : ` (${count} ${count === 1 ? "workspace" : "workspaces"} returned).`}
            </dd>
          </div>
          <div>
            <dt>Members &amp; roles</dt>
            <dd>No endpoints exist to list other users, invite members or change roles.</dd>
          </div>
        </dl>
        <p className="small-note">
          Tenant membership is enforced server-side by the gateway against the BackAI identity. Individual workspaces and projects are not shared
          between tenants through this API.
        </p>
        <div className="inline-actions">
          <Link className="btn btn-sm btn-secondary" to="/console/projects">
            Open Projects
          </Link>
          <Link className="btn btn-sm btn-ghost" to="/developers#limits">
            API limits
          </Link>
        </div>
      </section>
    </div>
  )
}

function ApiKeysSection() {
  const [keys, setKeys] = useState<ApiKeyRecord[] | null>(null)
  const [keysLoading, setKeysLoading] = useState(true)
  const [keysError, setKeysError] = useState<unknown>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [name, setName] = useState("")
  const [createBusy, setCreateBusy] = useState(false)
  const [createError, setCreateError] = useState<unknown>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [oneTime, setOneTime] = useState<{ secret: string; name: string } | null>(null)

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)
  const [revokeBusyId, setRevokeBusyId] = useState<string | null>(null)
  const [revokeError, setRevokeError] = useState<unknown>(null)

  useEffect(() => {
    let active = true
    setKeysLoading(true)
    setKeysError(null)
    listApiKeys()
      .then((list) => {
        if (!active) return
        setKeys(list)
      })
      .catch((error: unknown) => {
        if (!active) return
        setKeys(null)
        setKeysError(error)
      })
      .finally(() => {
        if (active) setKeysLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (createBusy) return
    setCreateError(null)
    setNotice(null)
    setRevokeError(null)
    const trimmed = name.trim()
    if (trimmed.length < 1 || trimmed.length > 80) {
      setCreateError("API key name must be between 1 and 80 characters.")
      return
    }
    setCreateBusy(true)
    try {
      const created = await createApiKey(trimmed)
      setName("")
      if (created.secret) {
        setOneTime({ secret: created.secret, name: trimmed })
        setNotice(`API key “${trimmed}” created.`)
      } else {
        setOneTime(null)
        setNotice(
          `API key “${trimmed}” was created, but the gateway response did not include a one-time secret field. Check the key list below; revoke and recreate if you need the secret.`,
        )
      }
      setReloadKey((key) => key + 1)
    } catch (error) {
      setCreateError(error)
    } finally {
      setCreateBusy(false)
    }
  }

  async function handleRevoke(key: ApiKeyRecord) {
    if (revokeBusyId) return
    setRevokeError(null)
    setNotice(null)
    setRevokeBusyId(key.id)
    try {
      await revokeApiKey(key.id)
      setConfirmRevokeId(null)
      setNotice(`API key “${key.name}” revoked.`)
      setReloadKey((value) => value + 1)
    } catch (error) {
      setRevokeError(error)
    } finally {
      setRevokeBusyId(null)
    }
  }

  return (
    <div className="console-section">
      <Callout tone="important" title="Tenant API keys are for BackAI /api/v1/llm/* — not /api/umba/*">
        <p>
          Keys created here are BackAI tenant keys with the scopes <code className="inline-code">llm:read</code> and{" "}
          <code className="inline-code">llm:write</code>. They authenticate direct BackAI API usage such as <code className="inline-code">/api/v1/llm/*</code>.
          Gateway routes under <code className="inline-code">/api/umba/*</code> accept only the browser session cookie or a UMBA CODE Desktop bearer
          token, not these keys.
        </p>
      </Callout>

      {oneTime ? (
        <section className="secret-panel" aria-labelledby="one-time-secret-title" role="alert">
          <div className="secret-head">
            <span className="secret-icon" aria-hidden="true">
              <Icon name="key" size={20} />
            </span>
            <div>
              <h2 id="one-time-secret-title">Copy your API key now</h2>
              <p>
                This is the only time the full secret for “{oneTime.name}” will be shown. The gateway returns it once on creation and never lists it
                again.
              </p>
            </div>
          </div>
          <div className="secret-value-row">
            <code className="secret-value" aria-label="One-time API key secret">
              {oneTime.secret}
            </code>
            <CopyButton text={oneTime.secret} label="Copy key" />
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOneTime(null)}>
              Dismiss
            </button>
          </div>
          <ul className="check-list">
            <li>
              <Icon name="check" size={15} /> Store it in a secret manager or environment variable; it is not persisted by this website.
            </li>
            <li>
              <Icon name="check" size={15} /> Dismissing this panel or leaving the page clears the secret from page state.
            </li>
            <li>
              <Icon name="alert" size={15} /> The Copy button writes to your operating system clipboard, which may be visible to other applications.
            </li>
            <li>
              <Icon name="alert" size={15} /> Never commit keys, paste them into chats or share them in public GitHub issues.
            </li>
          </ul>
        </section>
      ) : null}

      {notice && !oneTime ? (
        <div className="inline-message inline-message-success" role="status">
          {notice}
        </div>
      ) : null}

      <section className="panel">
        <h2>Create a tenant API key</h2>
        <form className="form-row" onSubmit={handleCreate} noValidate>
          <div className="field field-grow">
            <label htmlFor="api-key-name" className="field-label">
              Key name
            </label>
            <input
              id="api-key-name"
              className="input"
              name="key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. laptop-cli"
              maxLength={80}
              autoComplete="off"
              disabled={createBusy}
            />
            <p className="field-hint">1–80 characters. A label to recognise the key — not the secret itself.</p>
          </div>
          <button type="submit" className="btn btn-primary" disabled={createBusy}>
            {createBusy ? "Creating…" : "Create API key"}
          </button>
        </form>
        {createError ? <ErrorBanner error={createError} prefix="Could not create API key:" /> : null}
      </section>

      {revokeError ? <ErrorBanner error={revokeError} prefix="Could not revoke API key:" /> : null}

      <section className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Your API keys</h2>
            <p className="small-note">
              Metadata from <code className="inline-code">GET /api/umba/keys</code>. Full secrets are never returned in this list.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={keysLoading}
            aria-label="Refresh API keys"
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>

        {keysError ? (
          isUnauthorized(keysError) ? (
            <SignInRequiredPanel message={errorText(keysError)} onRetry={() => setReloadKey((key) => key + 1)} />
          ) : (
            <StatePanel
              tone="warning"
              icon="alert"
              title="API keys could not be loaded"
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              }
            >
              <p>{errorText(keysError, "The API keys request failed.")}</p>
            </StatePanel>
          )
        ) : keysLoading && keys === null ? (
          <LoadingPanel title="Loading API keys…">
            <p>Asking GET /api/umba/keys for tenant key metadata.</p>
          </LoadingPanel>
        ) : keys && keys.length === 0 ? (
          <StatePanel tone="neutral" icon="key" title="No tenant API keys yet">
            <p>Create a key above when you need direct BackAI API access. The secret is shown once at creation.</p>
          </StatePanel>
        ) : keys ? (
          <div className="table-scroll">
            <table className="data-table keys-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Prefix</th>
                  <th scope="col">Scopes</th>
                  <th scope="col">Created</th>
                  <th scope="col">Last used</th>
                  <th scope="col">Expires</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => {
                  const revoked = Boolean(key.revoked_at)
                  const expired =
                    !revoked && key.expires_at !== null && key.expires_at !== undefined
                      ? new Date(key.expires_at).getTime() <= Date.now()
                      : false
                  const status = revoked ? "Revoked" : expired ? "Expired" : "Active"
                  const tone = revoked ? "red" : expired ? "gold" : "green"
                  const revoking = revokeBusyId === key.id
                  return (
                    <tr key={key.id}>
                      <td>
                        <strong>{key.name}</strong>
                        <span className="small-note block-note">
                          <code className="inline-code">{key.id}</code>
                        </span>
                      </td>
                      <td>{key.prefix ? <code className="inline-code">{key.prefix}…</code> : <span className="muted">Not returned</span>}</td>
                      <td>{key.scopes.length > 0 ? key.scopes.join(", ") : "—"}</td>
                      <td>{formatTimestamp(key.created_at)}</td>
                      <td>{key.last_used_at ? formatDateTime(key.last_used_at) : "Never"}</td>
                      <td>{key.expires_at ? formatTimestamp(key.expires_at) : "No expiry"}</td>
                      <td>
                        <Badge tone={tone}>{status}</Badge>
                      </td>
                      <td className="table-actions">
                        {revoked ? (
                          <span className="muted">Revoked</span>
                        ) : confirmRevokeId === key.id ? (
                          <span className="confirm-row" role="group" aria-label={`Confirm revoking ${key.name}`}>
                            <span className="confirm-text">Revoke this key?</span>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => void handleRevoke(key)}
                              disabled={revoking}
                            >
                              {revoking ? "Revoking…" : "Confirm revoke"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              onClick={() => setConfirmRevokeId(null)}
                              disabled={revoking}
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger-outline"
                            onClick={() => {
                              setConfirmRevokeId(key.id)
                              setRevokeError(null)
                            }}
                            aria-label={`Revoke ${key.name}`}
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        <p className="small-note">
          Secrets are returned only once on creation and are held only in this page's temporary memory until dismissed. See{" "}
          <Link to="/docs/api-keys">API keys documentation</Link> for scopes and usage.
        </p>
      </section>
    </div>
  )
}

function UsageSection() {
  return (
    <div className="console-section">
      <StatePanel tone="neutral" icon="usage" title="Usage is not rendered in this console build">
        <p>
          The gateway exposes <code className="inline-code">GET /api/umba/usage</code> with gateway-observed counters and real BackAI billing meters when
          available, but this website console does not call or chart that endpoint yet. It shows no estimated or placeholder analytics.
        </p>
      </StatePanel>

      <div className="console-grid-2">
        <section className="panel">
          <div className="panel-head-row">
            <div>
              <h2>Platform usage (UMBA Gateway)</h2>
              <p className="small-note">Requests routed through your self-hosted gateway deployment</p>
            </div>
            <Badge tone="neutral">Unavailable — not rendered here</Badge>
          </div>
          <p>
            The gateway endpoint exists, but this console has no usage or billing view wired to it, so it cannot chart requests, tokens, costs or model
            usage over time.
          </p>
          <ul className="check-list">
            <li>
              <Icon name="check" size={15} /> Available key metadata: creation time, last-used time, expiry and revocation status on the{" "}
              <Link to="/console/api-keys">API Keys</Link> page.
            </li>
            <li>
              <Icon name="alert" size={15} /> Unavailable here: request history, token totals, per-model spend, cost reports, charts or trends.
            </li>
            <li>
              <Icon name="info" size={15} /> Server-side operational logs belong to your deployment operator and are not exposed through these routes.
            </li>
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head-row">
            <div>
              <h2>Third-party provider usage</h2>
              <p className="small-note">BYOK workspace providers you configure with your own keys</p>
            </div>
            <Badge tone="blue">Outside this console</Badge>
          </div>
          <p>
            Provider free tiers, rate limits, trial credits and bills are governed by each third-party provider and shown in that provider's own
            dashboard. UMBA CODE does not enforce or aggregate those quotas.
          </p>
          <p>
            For models served by your deployment's BackAI backend, usage and billing accounting is handled outside the <code className="inline-code">/api/umba/*</code>{" "}
            routes documented here. No plan, invoice or usage endpoint is available to this console.
          </p>
          <div className="inline-actions">
            <Link className="btn btn-sm btn-secondary" to="/docs/free-ai">
              Free AI &amp; BYOK guide <Icon name="arrow-right" size={14} />
            </Link>
            <Link className="btn btn-sm btn-ghost" to="/models">
              Models Directory
            </Link>
          </div>
        </section>
      </div>

      <section className="panel">
        <h2>What you can check today</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">Status here</th>
                <th scope="col">Where to find it</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>API key created / last used / expires / revoked</td>
                <td>
                  <Badge tone="green">Available</Badge>
                </td>
                <td>
                  <Link to="/console/api-keys">Console › API Keys</Link> via <code className="inline-code">/api/umba/keys</code>
                </td>
              </tr>
              <tr>
                <td>Platform request or token history</td>
                <td>
                  <Badge tone="neutral">Not rendered here</Badge>
                </td>
                <td>
                  Gateway endpoint exists (<code className="inline-code">GET /api/umba/usage</code>), not wired to this console yet
                </td>
              </tr>
              <tr>
                <td>Aggregated platform spend or cost report</td>
                <td>
                  <Badge tone="neutral">Unavailable</Badge>
                </td>
                <td>No billing endpoint is configured or exposed here</td>
              </tr>
              <tr>
                <td>Third-party provider quota, usage and bills</td>
                <td>
                  <Badge tone="blue">External</Badge>
                </td>
                <td>The AI provider's own dashboard under your account</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="small-note">
          Keep provider API keys and tenant API keys out of screenshots, issues and shared logs. See{" "}
          <Link to="/docs/security-privacy">Security &amp; privacy</Link>.
        </p>
      </section>
    </div>
  )
}

const consoleDocLinks: { href: string; title: string; body: string; icon: "code" | "key" | "provider" | "models" | "console" | "shield" }[] = [
  {
    href: "/developers",
    title: "Developers & API reference",
    body: "Every gateway endpoint, the four authentication models, error codes and request limits.",
    icon: "code",
  },
  {
    href: "/docs/api-keys",
    title: "API keys documentation",
    body: "Tenant key scopes llm:read and llm:write, one-time secrets, revocation and storage rules.",
    icon: "key",
  },
  {
    href: "/docs/providers-byok",
    title: "BYOK workspace providers",
    body: "Provider slug, package, settings masking, model declarations and engine restart behaviour.",
    icon: "provider",
  },
  {
    href: "/docs/models-catalog",
    title: "Models & catalog",
    body: "How the global BackAI catalog differs from workspace provider models and authorization.",
    icon: "models",
  },
  {
    href: "/docs/console",
    title: "Developer console documentation",
    body: "What this console and the self-hosted gateway web console each cover, and their boundaries.",
    icon: "console",
  },
  {
    href: "/docs/security-privacy",
    title: "Security & privacy",
    body: "Encryption at rest, masked secrets, session handling and open V1 security risks.",
    icon: "shield",
  },
]

function DocumentationSection() {
  return (
    <div className="console-section">
      <section className="panel">
        <h2>Documentation for this console</h2>
        <p className="small-note">
          The console calls only real same-origin routes documented in the repository. Use these guides for full details, limits and security notes.
        </p>
        <div className="console-doc-grid">
          {consoleDocLinks.map((link) => (
            <Link to={link.href} className="console-doc-card" key={link.href}>
              <Icon name={link.icon} size={20} />
              <strong>{link.title}</strong>
              <span>{link.body}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Request samples</h2>
        <p className="small-note">
          Replace placeholder values. These samples use documented gateway routes only; never commit real cookies or keys into scripts.
        </p>
        <div className="samples-grid">
          <CodeBlock
            language="bash"
            label="Create a tenant API key (browser session cookie)"
            code={`curl -sS -X POST "https://code.umbaconsulting.com/api/umba/keys" \\
  -H "Content-Type: application/json" \\
  -H "Cookie: $UMBA_SESSION_COOKIE" \\
  -d '{"name":"laptop-cli"}'`}
          />
          <CodeBlock
            language="bash"
            label="Use a tenant API key with BackAI /api/v1/llm/*"
            code={`# Set BACKAI_RUNTIME_URL to your deployment's BackAI runtime origin.
curl -sS "$BACKAI_RUNTIME_URL/api/v1/llm/models" \\
  -H "Authorization: Bearer $UMBA_API_KEY"`}
          />
          <CodeBlock
            language="bash"
            label="Deactivate a workspace provider (browser session cookie)"
            code={`curl -sS -X PATCH \\
  "https://code.umbaconsulting.com/api/umba/workspaces/$WORKSPACE_ID/providers/$PROVIDER_ID" \\
  -H "Content-Type: application/json" \\
  -H "Cookie: $UMBA_SESSION_COOKIE" \\
  -d '{"is_active":false}'`}
          />
          <CodeBlock
            language="bash"
            label="Sign out (browser session cookie)"
            code={`curl -sS -X POST "https://code.umbaconsulting.com/api/auth/sign-out" \\
  -H "Content-Type: application/json" \\
  -H "Cookie: $UMBA_SESSION_COOKIE" \\
  -d '{}'`}
          />
        </div>
        <p className="small-note">
          Note that tenant API keys created in this console authenticate BackAI <code className="inline-code">/api/v1/llm/*</code>, not the gateway's{" "}
          <code className="inline-code">/api/umba/*</code> routes. Desktop clients use a PKCE bearer token instead of a cookie; see{" "}
          <Link to="/docs/desktop-auth">desktop authentication</Link>.
        </p>
      </section>

      <section className="panel">
        <h2>Console boundaries</h2>
        <ul className="check-list">
          <li>
            <Icon name="alert" size={15} /> No organizations, members or RBAC endpoints exist.
          </li>
          <li>
            <Icon name="alert" size={15} /> No usage history or billing aggregation endpoint exists.
          </li>
          <li>
            <Icon name="alert" size={15} /> No project deletion or rename endpoint exists.
          </li>
          <li>
            <Icon name="alert" size={15} /> No profile edit, password change or account deletion flow is offered here.
          </li>
        </ul>
        <Link to="/developers#limits" className="text-link">
          Full API limit list <Icon name="arrow-right" size={14} />
        </Link>
      </section>
    </div>
  )
}

function SettingsSection() {
  const { session, me } = useConsole()
  const router = useRouter()
  const [signOutBusy, setSignOutBusy] = useState(false)
  const [signOutError, setSignOutError] = useState<unknown>(null)
  const user = session.user

  async function handleSignOut() {
    if (signOutBusy) return
    setSignOutError(null)
    setSignOutBusy(true)
    try {
      await signOutAccount()
      const lookup = await lookupSession()
      if (lookup.state === "authenticated") {
        setSignOutError("The sign-out request completed, but the session still reports as signed in. Reload the page to check again.")
        return
      }
      if (lookup.state === "unavailable") {
        setSignOutError(lookup.message)
        return
      }
      router.navigate("/account")
    } catch (error) {
      setSignOutError(error)
    } finally {
      setSignOutBusy(false)
    }
  }

  return (
    <div className="console-section">
      {signOutError ? <ErrorBanner error={signOutError} prefix="Sign out failed:" /> : null}

      <div className="console-grid-2">
        <section className="panel">
          <h2>Account identity</h2>
          <dl className="detail-list">
            <div>
              <dt>Name</dt>
              <dd>{user.name || "Not returned"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email || "Not returned"}</dd>
            </div>
            <div>
              <dt>Email verified</dt>
              <dd>{typeof user.emailVerified === "boolean" ? (user.emailVerified ? "Yes" : "No") : "Not returned"}</dd>
            </div>
            <div>
              <dt>Better Auth user ID</dt>
              <dd>
                <code className="inline-code">{user.id ?? "Not returned"}</code>
              </dd>
            </div>
            <div>
              <dt>Session expires</dt>
              <dd>{session.session?.expiresAt ? formatDateTime(session.session.expiresAt) : "Not returned"}</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <h2>Gateway identity</h2>
          <dl className="detail-list">
            <div>
              <dt>Tenant ID</dt>
              <dd>
                <code className="inline-code">{me.identity.tenantId || "Not returned"}</code>
              </dd>
            </div>
            <div>
              <dt>Gateway user ID</dt>
              <dd>
                <code className="inline-code">{me.identity.userId || "Not returned"}</code>
              </dd>
            </div>
          </dl>
          <div className="inline-actions">
            <button type="button" className="btn btn-danger-outline" onClick={() => void handleSignOut()} disabled={signOutBusy}>
              {signOutBusy ? "Signing out…" : "Sign out"}
            </button>
            <Link className="btn btn-secondary" to="/account">
              Open UMBA Account page
            </Link>
          </div>
          <p className="small-note">
            Signing out calls <code className="inline-code">POST /api/auth/sign-out</code> with an empty JSON object and ends the backend session. The
            browser session cookie is then cleared or invalidated by the backend.
          </p>
        </section>
      </div>

      <section className="panel">
        <h2>Entitlements (read-only)</h2>
        <p className="small-note">
          Returned by <code className="inline-code">GET /api/umba/me</code>. Displayed exactly as received; no pricing, billing or third-party AI credit
          is implied.
        </p>
        <pre className="json-view" tabIndex={0} aria-label="Entitlements JSON returned by the gateway">
          {prettyJson(me.entitlements)}
        </pre>
      </section>

      <section className="panel">
        <h2>Not available from this website</h2>
        <ul className="check-list">
          <li>
            <Icon name="alert" size={15} /> No profile editing endpoint is used or offered here; the form lives in the connected BackAI customer app,
            not this website.
          </li>
          <li>
            <Icon name="alert" size={15} /> No password change, password reset, email verification resend or two-factor setup is implemented on this
            website.
          </li>
          <li>
            <Icon name="alert" size={15} /> No account deletion endpoint is exposed through this console.
          </li>
        </ul>
        <p className="small-note">
          This website never stores your credentials, session cookie value, API key secrets or provider settings in localStorage, sessionStorage or
          document cookies. See the <Link to="/legal/privacy">Privacy Policy</Link>.
        </p>
      </section>
    </div>
  )
}
