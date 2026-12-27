import { createContext, useContext, type ReactNode } from "react"
import { Link } from "../router"
import { LoadingPanel, StatePanel } from "../components/ui"
import { Icon } from "../components/Icon"
import { ApiError, type AccountSession, type MeResponse, type WorkspaceRecord } from "../lib/api"

export interface ConsoleContextValue {
  session: AccountSession
  me: MeResponse
  refreshMe: () => void
  workspaces: WorkspaceRecord[] | null
  workspacesLoading: boolean
  workspacesError: unknown
  selectedWorkspaceId: string | null
  selectWorkspace: (id: string) => void
  refreshWorkspaces: (preferredId?: string) => Promise<WorkspaceRecord[]>
}

export const ConsoleContext = createContext<ConsoleContextValue | null>(null)

export function useConsole(): ConsoleContextValue {
  const value = useContext(ConsoleContext)
  if (!value) throw new Error("useConsole must be used inside the developer console")
  return value
}

export function errorText(error: unknown, fallback = "The request failed."): string {
  if (typeof error === "string" && error) return error
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return fallback
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.kind === "http" && error.status === 401
}

export function prettyJson(value: unknown): string {
  if (value === null || value === undefined) return "Not returned"
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    return String(value)
  }
}

export function UnauthorizedNotice({ message }: { message?: string }) {
  return (
    <div className="inline-message inline-message-error" role="alert">
      <strong>Sign-in required.</strong> {message ?? "The gateway rejected this request with HTTP 401."}{" "}
      <Link className="inline-link" to="/account">
        Sign in again
      </Link>
    </div>
  )
}

export function ErrorBanner({ error, prefix }: { error: unknown; prefix?: string }) {
  if (error === null || error === undefined) return null
  if (isUnauthorized(error)) return <UnauthorizedNotice message={errorText(error)} />
  return (
    <div className="inline-message inline-message-error" role="alert">
      {prefix ? `${prefix} ` : ""}
      {errorText(error)}
    </div>
  )
}

export function SignInRequiredPanel({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <StatePanel
      tone="warning"
      icon="lock"
      title="Sign-in required"
      actions={
        <>
          <Link className="btn btn-primary btn-sm" to="/account">
            Sign in with UMBA Account <Icon name="arrow-right" size={14} />
          </Link>
          {onRetry ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              <Icon name="refresh" size={14} /> Retry
            </button>
          ) : null}
        </>
      }
    >
      <p>{message ?? "The gateway requires an active UMBA Account session for this request."}</p>
      <p>
        Sign in on this deployment so the same-origin auth proxy can set your session cookie. This console does not simulate access or store
        credentials in browser storage.
      </p>
    </StatePanel>
  )
}

export function WorkspaceBar({
  selectId,
  label = "Workspace",
  hint,
}: {
  selectId: string
  label?: string
  hint?: ReactNode
}) {
  const ctx = useConsole()
  const list = ctx.workspaces

  if (list === null && ctx.workspacesLoading && !ctx.workspacesError) {
    return (
      <div className="workspace-bar panel">
        <LoadingPanel title="Loading workspaces…">
          <p>Asking <code className="inline-code">GET /api/umba/workspaces</code> with your session cookie.</p>
        </LoadingPanel>
      </div>
    )
  }

  if (list === null) {
    if (isUnauthorized(ctx.workspacesError)) {
      return (
        <div className="workspace-bar panel">
          <SignInRequiredPanel message={errorText(ctx.workspacesError)} onRetry={() => void ctx.refreshWorkspaces().catch(() => {})} />
        </div>
      )
    }
    return (
      <div className="workspace-bar panel">
        <StatePanel
          tone="warning"
          icon="alert"
          title="Workspaces could not be loaded"
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void ctx.refreshWorkspaces().catch(() => {})}>
              <Icon name="refresh" size={14} /> Retry
            </button>
          }
        >
          <p>{errorText(ctx.workspacesError, "The workspaces request failed.")}</p>
        </StatePanel>
      </div>
    )
  }

  return (
    <div className="workspace-bar panel">
      <div className="field workspace-select-field">
        <label htmlFor={selectId} className="field-label">
          {label}
        </label>
        <div className="workspace-select-row">
          <select
            id={selectId}
            className="input select-input"
            value={ctx.selectedWorkspaceId ?? ""}
            onChange={(event) => ctx.selectWorkspace(event.target.value)}
            disabled={list.length === 0 || ctx.workspacesLoading}
          >
            {list.length === 0 ? (
              <option value="">No workspaces returned</option>
            ) : (
              list.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                  {typeof workspace.projectCount === "number"
                    ? ` (${workspace.projectCount} ${workspace.projectCount === 1 ? "project" : "projects"})`
                    : ""}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => void ctx.refreshWorkspaces().catch(() => {})}
            disabled={ctx.workspacesLoading}
            aria-label="Refresh workspaces"
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
        {hint ? <p className="field-hint">{hint}</p> : null}
        {list.length === 0 ? (
          <p className="inline-message inline-message-info">
            No workspaces were returned for this tenant. Open <Link to="/console/projects">Projects</Link> to create one, then refresh.
          </p>
        ) : null}
        {ctx.workspacesError && list.length > 0 ? <ErrorBanner error={ctx.workspacesError} prefix="Could not refresh workspaces:" /> : null}
      </div>
    </div>
  )
}
