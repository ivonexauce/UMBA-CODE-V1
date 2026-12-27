import { useEffect, useState, type FormEvent } from "react"
import { Link } from "../router"
import { Badge, Callout, LoadingPanel, StatePanel } from "../components/ui"
import { Icon } from "../components/Icon"
import {
  ApiError,
  createProject,
  createProvider,
  createWorkspace,
  deleteProvider,
  getCatalog,
  listProjects,
  listProviders,
  parseJsonObjectInput,
  updateProvider,
  validateProviderFormBasics,
  type CatalogResponse,
  type ProjectRecord,
  type WorkspaceProvider,
} from "../lib/api"
import { formatDateTime, formatTimestamp } from "../lib/format"
import {
  ErrorBanner,
  SignInRequiredPanel,
  WorkspaceBar,
  errorText,
  isUnauthorized,
  prettyJson,
  useConsole,
} from "./console-shared"

function validateWorkspaceName(raw: string): string | null {
  const name = raw.trim()
  if (name.length < 2 || name.length > 60) return "Workspace name must be between 2 and 60 characters."
  return null
}

function validateProjectName(raw: string): string | null {
  const name = raw.trim()
  if (name.length < 1 || name.length > 60) return "Project name must be between 1 and 60 characters."
  return null
}

function validateModelsObject(models: Record<string, unknown>): string | null {
  const entries = Object.entries(models)
  if (entries.length > 500) return "Models may declare at most 500 entries."
  for (const [modelId, value] of entries) {
    if (!/^[a-zA-Z0-9/._:-]+$/.test(modelId)) {
      return `Model ID “${modelId}” may only contain letters, numbers and the characters / . _ : -`
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return `Model “${modelId}” must map to a JSON object such as {"name":"Model label"}.`
    }
  }
  return null
}

export function ProjectsSection() {
  const ctx = useConsole()
  const selected = ctx.selectedWorkspaceId
  const workspace = ctx.workspaces?.find((item) => item.id === selected) ?? null

  const [projects, setProjects] = useState<ProjectRecord[] | null>(null)
  const [projectsError, setProjectsError] = useState<unknown>(null)
  const [projectsReloadKey, setProjectsReloadKey] = useState(0)

  const [workspaceName, setWorkspaceName] = useState("")
  const [workspaceBusy, setWorkspaceBusy] = useState(false)
  const [workspaceFormError, setWorkspaceFormError] = useState<unknown>(null)

  const [projectName, setProjectName] = useState("")
  const [projectBusy, setProjectBusy] = useState(false)
  const [projectFormError, setProjectFormError] = useState<unknown>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!selected) {
      setProjects(null)
      setProjectsError(null)
      return
    }
    let active = true
    setProjects(null)
    setProjectsError(null)
    listProjects(selected)
      .then((list) => {
        if (active) setProjects(list)
      })
      .catch((error: unknown) => {
        if (!active) return
        setProjects(null)
        setProjectsError(error)
      })
    return () => {
      active = false
    }
  }, [selected, projectsReloadKey])

  async function handleCreateWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (workspaceBusy) return
    setWorkspaceFormError(null)
    setNotice(null)
    const validation = validateWorkspaceName(workspaceName)
    if (validation) {
      setWorkspaceFormError(validation)
      return
    }
    setWorkspaceBusy(true)
    try {
      const created = await createWorkspace(workspaceName.trim())
      await ctx.refreshWorkspaces(created.id)
      setWorkspaceName("")
      setNotice(`Workspace “${created.name}” created and selected.`)
    } catch (error) {
      setWorkspaceFormError(error)
    } finally {
      setWorkspaceBusy(false)
    }
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || projectBusy) return
    setProjectFormError(null)
    setNotice(null)
    const validation = validateProjectName(projectName)
    if (validation) {
      setProjectFormError(validation)
      return
    }
    setProjectBusy(true)
    try {
      const created = await createProject(selected, projectName.trim())
      setProjectName("")
      setNotice(`Project “${created.name}” created in ${workspace?.name ?? "the selected workspace"}.`)
      setProjects((current) => (current ? [...current, created] : [created]))
      void ctx.refreshWorkspaces().catch(() => {})
    } catch (error) {
      setProjectFormError(error)
    } finally {
      setProjectBusy(false)
    }
  }

  return (
    <div className="console-section">
      <Callout tone="note" title="One engine per workspace">
        <p>
          A workspace maps to one engine process and one local workspace slot. Projects in that workspace have separate directories and gateway
          ownership checks, but no extra OS-level isolation. A workspace's engine configuration is generated when its engine first starts.
        </p>
      </Callout>

      {notice ? (
        <div className="inline-message inline-message-success" role="status">
          {notice}
        </div>
      ) : null}

      <section className="panel">
        <h2>Workspace</h2>
        <WorkspaceBar
          selectId="workspace-select-projects"
          hint="GET /api/umba/workspaces provisions a “Default workspace” and scoped engine key when your tenant has none. Workspaces cannot be renamed or deleted through this gateway API."
        />
        <form className="form-row workspace-create-form" onSubmit={handleCreateWorkspace} noValidate>
          <div className="field field-grow">
            <label htmlFor="new-workspace-name" className="field-label">
              Create a workspace
            </label>
            <input
              id="new-workspace-name"
              className="input"
              value={workspaceName}
              onChange={(event) => setWorkspaceName(event.target.value)}
              placeholder="e.g. Platform team"
              maxLength={60}
              disabled={workspaceBusy}
              autoComplete="off"
            />
            <p className="field-hint">2–60 characters. POST /api/umba/workspaces</p>
          </div>
          <button type="submit" className="btn btn-secondary" disabled={workspaceBusy}>
            {workspaceBusy ? "Creating…" : "Create workspace"}
          </button>
        </form>
        {workspaceFormError ? <ErrorBanner error={workspaceFormError} prefix="Could not create workspace:" /> : null}
      </section>

      <section className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Projects{workspace ? ` in ${workspace.name}` : ""}</h2>
            <p className="small-note">
              Projects belong to the selected workspace. There is no project deletion, rename or member-sharing endpoint in the gateway API.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setProjectsReloadKey((key) => key + 1)}
            disabled={!selected}
            aria-label="Refresh projects"
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>

        <form className="form-row" onSubmit={handleCreateProject} noValidate>
          <div className="field field-grow">
            <label htmlFor="new-project-name" className="field-label">
              Create a project
            </label>
            <input
              id="new-project-name"
              className="input"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="e.g. checkout-service"
              maxLength={60}
              disabled={projectBusy || !selected}
              autoComplete="off"
            />
            <p className="field-hint">
              1–60 characters. The gateway allocates a project directory and unique slug on its host. POST /api/umba/workspaces/:ws/projects
            </p>
          </div>
          <button type="submit" className="btn btn-primary" disabled={projectBusy || !selected}>
            {projectBusy ? "Creating…" : "Create project"}
          </button>
        </form>
        {projectFormError ? <ErrorBanner error={projectFormError} prefix="Could not create project:" /> : null}

        {!selected ? (
          <p className="empty-inline">Select a workspace above to view its projects.</p>
        ) : projectsError ? (
          isUnauthorized(projectsError) ? (
            <SignInRequiredPanel message={errorText(projectsError)} onRetry={() => setProjectsReloadKey((key) => key + 1)} />
          ) : (
            <StatePanel
              tone="warning"
              icon="alert"
              title="Projects could not be loaded"
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setProjectsReloadKey((key) => key + 1)}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              }
            >
              <p>{errorText(projectsError, "The projects request failed.")}</p>
            </StatePanel>
          )
        ) : projects === null ? (
          <LoadingPanel title="Loading projects…">
            <p>Asking GET /api/umba/workspaces/:ws/projects for the selected workspace.</p>
          </LoadingPanel>
        ) : projects.length === 0 ? (
          <StatePanel tone="neutral" icon="projects" title="No projects in this workspace">
            <p>Use the form above to create the first project. The gateway initializes its project directory on the host.</p>
          </StatePanel>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Project ID</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <strong>{project.name}</strong>
                    </td>
                    <td>
                      <code className="inline-code">{project.slug}</code>
                    </td>
                    <td>
                      <code className="inline-code">{project.id}</code>
                    </td>
                    <td>{formatTimestamp(project.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="small-note">
          Project listing and creation are read from <code className="inline-code">/api/umba/workspaces/:ws/projects</code>. See{" "}
          <Link to="/docs/workspace-projects">Workspace &amp; projects docs</Link> for the full endpoint list.
        </p>
      </section>
    </div>
  )
}

export function ProvidersSection() {
  const ctx = useConsole()
  const selected = ctx.selectedWorkspaceId
  const workspace = ctx.workspaces?.find((item) => item.id === selected) ?? null

  const [providers, setProviders] = useState<WorkspaceProvider[] | null>(null)
  const [providersError, setProvidersError] = useState<unknown>(null)
  const [providersReloadKey, setProvidersReloadKey] = useState(0)

  const [createProviderId, setCreateProviderId] = useState("")
  const [createName, setCreateName] = useState("")
  const [createPackage, setCreatePackage] = useState("")
  const [createSettings, setCreateSettings] = useState("{}")
  const [createModels, setCreateModels] = useState("{}")
  const [createBusy, setCreateBusy] = useState(false)
  const [createError, setCreateError] = useState<unknown>(null)

  const [editing, setEditing] = useState<{ providerId: string; name: string; settingsText: string; modelsText: string } | null>(null)
  const [editError, setEditError] = useState<unknown>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<{ providerId: string; error: unknown } | null>(null)
  const [busyAction, setBusyAction] = useState<{ providerId: string; action: "toggle" | "delete" | "save" } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!selected) {
      setProviders(null)
      setProvidersError(null)
      return
    }
    let active = true
    setProviders(null)
    setProvidersError(null)
    setEditing(null)
    setEditError(null)
    setConfirmDeleteId(null)
    setActionError(null)
    listProviders(selected)
      .then((list) => {
        if (active) setProviders(list)
      })
      .catch((error: unknown) => {
        if (!active) return
        setProviders(null)
        setProvidersError(error)
      })
    return () => {
      active = false
    }
  }, [selected, providersReloadKey])

  function resetCreateForm() {
    setCreateProviderId("")
    setCreateName("")
    setCreatePackage("")
    setCreateSettings("{}")
    setCreateModels("{}")
    setCreateError(null)
  }

  async function handleCreateProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || createBusy) return
    setCreateError(null)
    setNotice(null)
    const providerId = createProviderId.trim()
    const pkg = createPackage.trim()
    const basics = validateProviderFormBasics({ provider_id: providerId, package: pkg })
    if (basics) {
      setCreateError(basics)
      return
    }
    const settingsResult = parseJsonObjectInput(createSettings, "Settings")
    if ("error" in settingsResult) {
      setCreateError(settingsResult.error)
      return
    }
    const modelsResult = parseJsonObjectInput(createModels, "Models")
    if ("error" in modelsResult) {
      setCreateError(modelsResult.error)
      return
    }
    const modelsProblem = validateModelsObject(modelsResult.value)
    if (modelsProblem) {
      setCreateError(modelsProblem)
      return
    }
    const name = createName.trim()
    setCreateBusy(true)
    try {
      const created = await createProvider(selected, {
        provider_id: providerId,
        ...(name ? { name } : {}),
        package: pkg,
        settings: settingsResult.value,
        models: modelsResult.value,
      })
      setProviders((current) => (current ? [...current, created] : [created]))
      setCreateProviderId("")
      setCreateName("")
      setCreatePackage("")
      setCreateSettings("{}")
      setCreateModels("{}")
      setNotice(
        `Provider “${created.name}” added. The workspace engine was stopped and rebuilds with active providers on the next request.`,
      )
    } catch (error) {
      setCreateError(error)
    } finally {
      setCreateBusy(false)
    }
  }

  function startEdit(provider: WorkspaceProvider) {
    setEditing({
      providerId: provider.provider_id,
      name: provider.name,
      settingsText: prettyJson(provider.settings),
      modelsText: prettyJson(provider.models),
    })
    setEditError(null)
    setConfirmDeleteId(null)
    setActionError(null)
    setNotice(null)
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>, provider: WorkspaceProvider) {
    event.preventDefault()
    if (!selected || busyAction || !editing) return
    setEditError(null)
    setNotice(null)
    const name = editing.name.trim()
    if (name.length < 1 || name.length > 100) {
      setEditError("Display name must be between 1 and 100 characters when updating a provider.")
      return
    }
    const settingsResult = parseJsonObjectInput(editing.settingsText, "Settings")
    if ("error" in settingsResult) {
      setEditError(settingsResult.error)
      return
    }
    const modelsResult = parseJsonObjectInput(editing.modelsText, "Models")
    if ("error" in modelsResult) {
      setEditError(modelsResult.error)
      return
    }
    const modelsProblem = validateModelsObject(modelsResult.value)
    if (modelsProblem) {
      setEditError(modelsProblem)
      return
    }
    setBusyAction({ providerId: provider.provider_id, action: "save" })
    try {
      const updated = await updateProvider(selected, provider.provider_id, {
        name,
        settings: settingsResult.value,
        models: modelsResult.value,
      })
      setProviders((current) => (current ? current.map((item) => (item.provider_id === provider.provider_id ? updated : item)) : [updated]))
      setEditing(null)
      setNotice(`Provider “${updated.name}” updated. The workspace engine was stopped and rebuilds with active providers on the next request.`)
    } catch (error) {
      setEditError(error)
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggle(provider: WorkspaceProvider) {
    if (!selected || busyAction) return
    setActionError(null)
    setNotice(null)
    setConfirmDeleteId(null)
    setBusyAction({ providerId: provider.provider_id, action: "toggle" })
    try {
      const updated = await updateProvider(selected, provider.provider_id, { is_active: !provider.is_active })
      setProviders((current) => (current ? current.map((item) => (item.provider_id === provider.provider_id ? updated : item)) : [updated]))
      setNotice(
        `Provider “${updated.name}” is now ${updated.is_active ? "active" : "inactive"}. The workspace engine was stopped and rebuilds on the next request.`,
      )
    } catch (error) {
      setActionError({ providerId: provider.provider_id, error })
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDelete(provider: WorkspaceProvider) {
    if (!selected || busyAction) return
    setActionError(null)
    setNotice(null)
    setBusyAction({ providerId: provider.provider_id, action: "delete" })
    try {
      await deleteProvider(selected, provider.provider_id)
      setProviders((current) => (current ? current.filter((item) => item.provider_id !== provider.provider_id) : current))
      setConfirmDeleteId(null)
      if (editing?.providerId === provider.provider_id) {
        setEditing(null)
        setEditError(null)
      }
      setNotice(`Provider “${provider.name}” deleted. The workspace engine was stopped and rebuilds on the next request.`)
    } catch (error) {
      setActionError({ providerId: provider.provider_id, error })
    } finally {
      setBusyAction(null)
    }
  }

  const globalBusy = busyAction !== null

  return (
    <div className="console-section">
      <Callout tone="warning" title="Provider changes stop the workspace engine">
        <p>
          Creating, editing, activating, deactivating or deleting a workspace provider stops the workspace engine so its configuration rebuilds on the
          next request. Secret-looking settings are encrypted at rest with AES-256-GCM by the gateway and masked as{" "}
          <code className="inline-code">***last4</code> in responses. Leave a masked value unchanged to preserve the stored secret.
        </p>
      </Callout>

      <WorkspaceBar
        selectId="workspace-select-providers"
        hint="Providers are configured per workspace. The route parameter is the provider slug (provider_id), not the internal row id."
      />

      {notice ? (
        <div className="inline-message inline-message-success" role="status">
          {notice}
        </div>
      ) : null}

      <section className="panel">
        <h2>Add a workspace provider</h2>
        <p className="small-note">
          Bring your own key for an OpenAI-compatible provider package. The gateway validates the slug, package and JSON structures server-side; this
          form mirrors the documented provider rules before sending.
        </p>
        <form className="form-stack" onSubmit={handleCreateProvider} noValidate>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="provider-id" className="field-label">
                Provider ID
              </label>
              <input
                id="provider-id"
                className="input"
                value={createProviderId}
                onChange={(event) => setCreateProviderId(event.target.value)}
                placeholder="e.g. my-openai"
                maxLength={64}
                disabled={createBusy}
                autoComplete="off"
                spellCheck={false}
              />
              <p className="field-hint">
                Lowercase slug: letters, numbers and hyphens. Reserved engine IDs: <code className="inline-code">backai</code>,{" "}
                <code className="inline-code">ollama</code>, <code className="inline-code">opencode</code>.
              </p>
            </div>
            <div className="field">
              <label htmlFor="provider-name" className="field-label">
                Display name (optional)
              </label>
              <input
                id="provider-name"
                className="input"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
                placeholder="Defaults to the provider ID"
                maxLength={100}
                disabled={createBusy}
                autoComplete="off"
              />
              <p className="field-hint">Up to 100 characters.</p>
            </div>
            <div className="field field-full">
              <label htmlFor="provider-package" className="field-label">
                Package
              </label>
              <input
                id="provider-package"
                className="input input-mono"
                value={createPackage}
                onChange={(event) => setCreatePackage(event.target.value)}
                placeholder="@opencode/ai/providers/openai-compatible"
                disabled={createBusy}
                autoComplete="off"
                spellCheck={false}
              />
              <p className="field-hint">
                Must match <code className="inline-code">@opencode/ai/providers/&lt;name&gt;</code>.
              </p>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="provider-settings" className="field-label">
                Settings (JSON object)
              </label>
              <textarea
                id="provider-settings"
                className="input textarea input-mono"
                rows={7}
                value={createSettings}
                onChange={(event) => setCreateSettings(event.target.value)}
                placeholder={'{\n  "api_key": "sk-...",\n  "baseURL": "https://api.openai.com/v1"\n}'}
                disabled={createBusy}
                spellCheck={false}
              />
              <p className="field-hint">
                Scalar values, string arrays or nested objects. Secret-looking keys become <code className="inline-code">***last4</code> when read
                back.
              </p>
            </div>
            <div className="field">
              <label htmlFor="provider-models" className="field-label">
                Models (JSON object)
              </label>
              <textarea
                id="provider-models"
                className="input textarea input-mono"
                rows={7}
                value={createModels}
                onChange={(event) => setCreateModels(event.target.value)}
                placeholder={'{\n  "gpt-4.1-mini": { "name": "GPT-4.1 mini" }\n}'}
                disabled={createBusy}
                spellCheck={false}
              />
              <p className="field-hint">
                Up to 500 model IDs matching <code className="inline-code">[a-zA-Z0-9/._:-]</code>; each maps to an object with optional{" "}
                <code className="inline-code">name</code>, <code className="inline-code">capabilities</code>,{" "}
                <code className="inline-code">limit</code> and <code className="inline-code">cost</code>.
              </p>
            </div>
          </div>

          {createError ? <ErrorBanner error={createError} prefix="Could not add provider:" /> : null}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={createBusy || !selected}>
              {createBusy ? "Adding provider…" : "Add provider"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={resetCreateForm} disabled={createBusy}>
              Clear form
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Workspace providers{workspace ? ` in ${workspace.name}` : ""}</h2>
            <p className="small-note">
              Listing from <code className="inline-code">GET /api/umba/workspaces/:ws/providers</code>. Secrets are masked in every response.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setProvidersReloadKey((key) => key + 1)}
            disabled={!selected}
            aria-label="Refresh providers"
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>

        {!selected ? (
          <p className="empty-inline">Select a workspace above to view its providers.</p>
        ) : providersError ? (
          isUnauthorized(providersError) ? (
            <SignInRequiredPanel message={errorText(providersError)} onRetry={() => setProvidersReloadKey((key) => key + 1)} />
          ) : (
            <StatePanel
              tone="warning"
              icon="alert"
              title="Providers could not be loaded"
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setProvidersReloadKey((key) => key + 1)}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              }
            >
              <p>{errorText(providersError, "The workspace providers request failed.")}</p>
            </StatePanel>
          )
        ) : providers === null ? (
          <LoadingPanel title="Loading workspace providers…">
            <p>Asking GET /api/umba/workspaces/:ws/providers for the selected workspace.</p>
          </LoadingPanel>
        ) : providers.length === 0 ? (
          <StatePanel tone="neutral" icon="provider" title="No workspace providers configured">
            <p>
              This workspace has no BYOK provider declarations yet. Add one above or use the global BackAI catalog shown on the{" "}
              <Link to="/console/models">Models</Link> page.
            </p>
          </StatePanel>
        ) : (
          <div className="provider-list">
            {providers.map((provider) => {
              const saving = busyAction?.providerId === provider.provider_id && busyAction.action === "save"
              const toggling = busyAction?.providerId === provider.provider_id && busyAction.action === "toggle"
              const deleting = busyAction?.providerId === provider.provider_id && busyAction.action === "delete"
              const modelCount = Object.keys(provider.models).length
              return (
                <article className="provider-card" key={provider.id}>
                  <div className="provider-card-head">
                    <div>
                      <div className="provider-title-row">
                        <h3>{provider.name}</h3>
                        <Badge tone={provider.is_active ? "green" : "neutral"}>{provider.is_active ? "Active" : "Inactive"}</Badge>
                      </div>
                      <p className="provider-sub">
                        ID <code className="inline-code">{provider.provider_id}</code> · Package{" "}
                        <code className="inline-code">{provider.package}</code>
                      </p>
                      <p className="small-note">
                        {modelCount} declared {modelCount === 1 ? "model" : "models"} · Updated {formatDateTime(provider.updated_at)} · Row{" "}
                        <code className="inline-code">{provider.id}</code>
                      </p>
                    </div>
                    <div className="provider-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => void handleToggle(provider)}
                        disabled={globalBusy}
                        aria-label={`${provider.is_active ? "Deactivate" : "Activate"} ${provider.name}`}
                      >
                        {toggling ? "Saving…" : provider.is_active ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => startEdit(provider)}
                        disabled={globalBusy}
                        aria-label={`Edit ${provider.name}`}
                      >
                        Edit
                      </button>
                      {confirmDeleteId === provider.provider_id ? (
                        <span className="confirm-row" role="group" aria-label={`Confirm deleting ${provider.name}`}>
                          <span className="confirm-text">Delete provider and stored settings?</span>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => void handleDelete(provider)}
                            disabled={globalBusy}
                          >
                            {deleting ? "Deleting…" : "Confirm delete"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={globalBusy}
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-outline"
                          onClick={() => {
                            setConfirmDeleteId(provider.provider_id)
                            setActionError(null)
                          }}
                          disabled={globalBusy}
                          aria-label={`Delete ${provider.name}`}
                        >
                          <Icon name="trash" size={14} /> Delete
                        </button>
                      )}
                    </div>
                  </div>

                  {actionError?.providerId === provider.provider_id ? (
                    <ErrorBanner error={actionError.error} prefix="Provider action failed:" />
                  ) : null}

                  {editing?.providerId === provider.provider_id ? (
                    <form className="provider-edit" onSubmit={(event) => void handleSaveEdit(event, provider)} noValidate>
                      <div className="field">
                        <label htmlFor={`edit-name-${provider.id}`} className="field-label">
                          Display name
                        </label>
                        <input
                          id={`edit-name-${provider.id}`}
                          className="input"
                          value={editing.name}
                          onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                          maxLength={100}
                          disabled={saving}
                          autoComplete="off"
                        />
                      </div>
                      <div className="form-grid-2">
                        <div className="field">
                          <label htmlFor={`edit-settings-${provider.id}`} className="field-label">
                            Settings JSON (masked values preserved)
                          </label>
                          <textarea
                            id={`edit-settings-${provider.id}`}
                            className="input textarea input-mono"
                            rows={7}
                            value={editing.settingsText}
                            onChange={(event) => setEditing({ ...editing, settingsText: event.target.value })}
                            disabled={saving}
                            spellCheck={false}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`edit-models-${provider.id}`} className="field-label">
                            Models JSON
                          </label>
                          <textarea
                            id={`edit-models-${provider.id}`}
                            className="input textarea input-mono"
                            rows={7}
                            value={editing.modelsText}
                            onChange={(event) => setEditing({ ...editing, modelsText: event.target.value })}
                            disabled={saving}
                            spellCheck={false}
                          />
                        </div>
                      </div>
                      <p className="field-hint">
                        Masked values such as <code className="inline-code">***last4</code> preserve the stored secret when submitted unchanged.
                        Writing a new value replaces the stored secret. Secrets are encrypted at rest by the gateway and never stored by this website.
                      </p>
                      {editError ? <ErrorBanner error={editError} prefix="Could not update provider:" /> : null}
                      <div className="form-actions">
                        <button type="submit" className="btn btn-primary btn-sm" disabled={globalBusy}>
                          {saving ? "Saving…" : "Save changes"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setEditing(null)
                            setEditError(null)
                          }}
                          disabled={globalBusy}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <details className="provider-details">
                      <summary>Masked settings &amp; declared models</summary>
                      <div className="provider-detail-grid">
                        <div>
                          <h4>Settings (masked response)</h4>
                          <pre className="json-view json-view-sm">{prettyJson(provider.settings)}</pre>
                        </div>
                        <div>
                          <h4>Declared models</h4>
                          <pre className="json-view json-view-sm">{prettyJson(provider.models)}</pre>
                        </div>
                      </div>
                    </details>
                  )}
                </article>
              )
            })}
          </div>
        )}
        <p className="small-note">
          Provider management follows <Link to="/docs/providers-byok">BYOK workspace providers documentation</Link>. Provider keys are for the
          gateway workspace engine; tenant API keys on <Link to="/console/api-keys">API Keys</Link> are separate BackAI credentials.
        </p>
      </section>
    </div>
  )
}

function formatPricePerMillion(value: number): string {
  if (!Number.isFinite(value)) return "—"
  if (value === 0) return "$0"
  if (value < 0.01) return `$${value.toFixed(4)}`
  if (value < 1) return `$${value.toFixed(3)}`
  return `$${Number(value.toFixed(2))}`
}

export function ModelsSection() {
  const ctx = useConsole()
  const selected = ctx.selectedWorkspaceId
  const workspace = ctx.workspaces?.find((item) => item.id === selected) ?? null

  const [catalog, setCatalog] = useState<CatalogResponse | null>(null)
  const [catalogError, setCatalogError] = useState<unknown>(null)
  const [providers, setProviders] = useState<WorkspaceProvider[] | null>(null)
  const [providersError, setProvidersError] = useState<unknown>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setCatalog(null)
    setCatalogError(null)
    getCatalog()
      .then((response) => {
        if (active) setCatalog(response)
      })
      .catch((error: unknown) => {
        if (!active) return
        setCatalog(null)
        setCatalogError(error)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    if (!selected) {
      setProviders(null)
      setProvidersError(null)
      return
    }
    let active = true
    setProviders(null)
    setProvidersError(null)
    listProviders(selected)
      .then((list) => {
        if (active) setProviders(list)
      })
      .catch((error: unknown) => {
        if (!active) return
        setProviders(null)
        setProvidersError(error)
      })
    return () => {
      active = false
    }
  }, [selected, reloadKey])

  const catalogUnavailable = catalogError instanceof ApiError && catalogError.code === "MODELS_UNAVAILABLE"
  const defaultModel = catalog?.models.find((model) => model.id === catalog.default) ?? null

  return (
    <div className="console-section">
      <Callout tone="note" title="Global catalog versus workspace context">
        <p>
          <code className="inline-code">GET /api/umba/models</code> returns the global catalog from your BackAI deployment and creates no merged view.
          Workspace provider models merge only when the gateway resolves models in a workspace context — session creation, model switching and the
          workspace engine configuration. The declarations below are listed separately and do not claim to be merged into the global response.
        </p>
      </Callout>

      <section className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Global model catalog</h2>
            <p className="small-note">
              Live response from <code className="inline-code">/api/umba/models</code>. Catalog model prices are deployment-reported hints per 1,000,000
              tokens, not a bill.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setReloadKey((key) => key + 1)}
            aria-label="Refresh models"
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>

        {catalogError ? (
          isUnauthorized(catalogError) ? (
            <SignInRequiredPanel message={errorText(catalogError)} onRetry={() => setReloadKey((key) => key + 1)} />
          ) : (
            <StatePanel
              tone="warning"
              icon="alert"
              title={catalogUnavailable ? "Model catalog unavailable (MODELS_UNAVAILABLE)" : "Model catalog could not be loaded"}
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              }
            >
              <p>{errorText(catalogError, "The models request failed.")}</p>
              <p>
                {catalogUnavailable
                  ? "The gateway answered HTTP 502 MODELS_UNAVAILABLE: it could not load the catalog from the SaaS backend. No placeholder models are shown."
                  : "No placeholder models are shown. Check your gateway connection and session, then retry."}
              </p>
            </StatePanel>
          )
        ) : catalog === null ? (
          <LoadingPanel title="Loading model catalog…">
            <p>Asking GET /api/umba/models. If the SaaS backend is unreachable the gateway returns 502 MODELS_UNAVAILABLE.</p>
          </LoadingPanel>
        ) : catalog.models.length === 0 ? (
          <StatePanel tone="neutral" icon="models" title="The catalog returned no models">
            <p>The gateway response contained an empty models list. No default model is advertised.</p>
          </StatePanel>
        ) : (
          <>
            <p className="small-note catalog-summary" role="status">
              {catalog.models.length} {catalog.models.length === 1 ? "model" : "models"} returned. Default:{" "}
              <strong>{defaultModel ? `${defaultModel.display_name} (${defaultModel.id})` : catalog.default || "None"}</strong>
            </p>
            <div className="table-scroll">
              <table className="data-table models-table">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Provider</th>
                    <th scope="col">Tools</th>
                    <th scope="col">Streaming</th>
                    <th scope="col">Prompt $/1M</th>
                    <th scope="col">Completion $/1M</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.models.map((model) => {
                    const isDefault = model.id === catalog.default
                    return (
                      <tr key={model.id} className={isDefault ? "row-default" : undefined}>
                        <td>
                          <div className="model-id-cell">
                            <strong>{model.display_name}</strong>
                            <code className="inline-code">{model.id}</code>
                            {isDefault ? <Badge tone="gold">Default</Badge> : null}
                          </div>
                        </td>
                        <td>
                          {model.provider}
                          <span className="small-note block-note">
                            <code className="inline-code">{model.providerID}</code>
                          </span>
                        </td>
                        <td>{model.supports_tools ? "Yes" : "No"}</td>
                        <td>{model.supports_streaming ? "Yes" : "No"}</td>
                        <td>{formatPricePerMillion(model.prompt_usd_per_1m)}</td>
                        <td>{formatPricePerMillion(model.completion_usd_per_1m)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="small-note">
              Prices are exactly the <code className="inline-code">prompt_usd_per_1m</code> and{" "}
              <code className="inline-code">completion_usd_per_1m</code> fields returned by your deployment. Free tiers, trial credits and provider
              billing stay on third-party dashboards; see the <Link to="/models">Models Directory</Link>.
            </p>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Workspace provider declarations{workspace ? ` in ${workspace.name}` : ""}</h2>
            <p className="small-note">
              Listed from <code className="inline-code">GET /api/umba/workspaces/:ws/providers</code>. Declared model IDs are configuration, not proof a
              provider is reachable.
            </p>
          </div>
        </div>

        <WorkspaceBar
          selectId="workspace-select-console-models"
          label="Workspace for provider declarations"
          hint="Choose a workspace to inspect its declared BYOK provider models. This selection is kept in memory only."
        />

        {!selected ? (
          <p className="empty-inline">Select a workspace to inspect its provider declarations.</p>
        ) : providersError ? (
          isUnauthorized(providersError) ? (
            <SignInRequiredPanel message={errorText(providersError)} onRetry={() => setReloadKey((key) => key + 1)} />
          ) : (
            <StatePanel
              tone="warning"
              icon="alert"
              title="Workspace providers could not be loaded"
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              }
            >
              <p>{errorText(providersError, "The workspace providers request failed.")}</p>
            </StatePanel>
          )
        ) : providers === null ? (
          <LoadingPanel title="Loading workspace provider declarations…">
            <p>Asking GET /api/umba/workspaces/:ws/providers for the selected workspace.</p>
          </LoadingPanel>
        ) : providers.length === 0 ? (
          <StatePanel tone="neutral" icon="provider" title="No workspace providers in this workspace">
            <p>
              Configure BYOK providers and their model IDs on the <Link to="/console/providers">AI Providers</Link> page.
            </p>
          </StatePanel>
        ) : (
          <div className="provider-model-list">
            {providers.map((provider) => {
              const modelIds = Object.keys(provider.models)
              return (
                <article className="provider-model-card" key={provider.id}>
                  <div className="provider-title-row">
                    <h3>{provider.name}</h3>
                    <Badge tone={provider.is_active ? "green" : "neutral"}>{provider.is_active ? "Active" : "Inactive"}</Badge>
                  </div>
                  <p className="provider-sub">
                    <code className="inline-code">{provider.provider_id}</code> · <code className="inline-code">{provider.package}</code>
                  </p>
                  {modelIds.length === 0 ? (
                    <p className="small-note">No model IDs are declared for this provider.</p>
                  ) : (
                    <ul className="check-list compact-list">
                      {modelIds.map((modelId) => {
                        const declaration = provider.models[modelId]
                        const label =
                          typeof declaration === "object" && declaration !== null && "name" in declaration && typeof declaration.name === "string"
                            ? declaration.name
                            : modelId
                        return (
                          <li key={modelId}>
                            <Icon name="check" size={14} />
                            <span>
                              <strong>{label}</strong> <code className="inline-code">{modelId}</code>
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </article>
              )
            })}
          </div>
        )}
        <p className="small-note">
          Read how model authorization and workspace provider merging work in <Link to="/docs/models-catalog">Models &amp; catalog docs</Link>.
        </p>
      </section>
    </div>
  )
}
