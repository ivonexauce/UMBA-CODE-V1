// UMBA CODE Console — vanilla ES module, no build step.
// All data rendered with DOM text nodes (never innerHTML) because messages,
// file names, and diffs originate from model output and repository content.

const app = document.getElementById("app")

const state = {
  authChecked: false,
  me: null,
  profile: null,
  models: [],
  defaultModel: "",
  selectedModel: "",
  workspaces: [],
  workspaceId: null,
  projects: [],
  projectId: null,
  sessions: [],
  sessionId: null,
  messages: [],
  permissions: [],
  msgFingerprint: "",
  polling: false,
  sending: false,
  draft: "",
  tab: "sessions",
  filesPath: "",
  files: [],
  filesLoading: false,
  filePreview: null,
  git: { status: [], diff: [], loading: false, error: null },
  panel: null,
  keys: null,
  keysError: "",
  keyName: "",
  newKey: null,
  keyCopied: false,
  authMode: "signin",
  authName: "",
  authEmail: "",
  authPassword: "",
  authError: "",
  authNotice: "",
  authBusy: false,
  banner: "",
  modelError: "",
  // Provider management
  providers: [],
  providersLoading: false,
  providerError: "",
  providerForm: {
    provider_id: "",
    name: "",
    package: "",
    settings: {},
    models: {},
  },
  editingProviderId: null,
  // OpenCode capability surfaces
  agents: [],
  commands: [],
  skills: [],
  mcpServers: {},
  engineConfig: {},
  capabilitiesLoading: false,
  // File editing
  editingFile: null,
  editContent: "",
}

// ─── tiny DOM + API helpers ──────────────────────────────────────────────────

function h(tag, attrs, ...children) {
  const node = document.createElement(tag)
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue
      if (key === "class") node.className = value
      else if (key === "text") node.textContent = value
      else if (key === "value") node.value = value
      else if (key === "checked") node.checked = Boolean(value)
      else if (key === "disabled") node.disabled = Boolean(value)
      else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value)
      } else node.setAttribute(key, value === true ? "" : String(value))
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue
    node.append(child instanceof Node ? child : document.createTextNode(String(child)))
  }
  return node
}

async function api(path, opts = {}) {
  const headers = { accept: "application/json" }
  let body
  if (opts.body !== undefined) {
    headers["content-type"] = "application/json"
    body = JSON.stringify(opts.body)
  }
  const res = await fetch(`/api/umba${path}`, {
    method: opts.method || "GET",
    headers,
    body,
    credentials: "same-origin",
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const message =
      (data && data.error && data.error.message) ||
      (data && data.message) ||
      `Request failed (${res.status})`
    const err = new Error(message)
    err.status = res.status
    err.code = data && data.error && data.error.code
    throw err
  }
  return data
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function storageGet(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // storage may be unavailable
  }
}

function fmtTime(ms) {
  if (!ms) return ""
  const d = new Date(ms)
  const diff = Date.now() - ms
  if (diff < 60_000) return "just now"
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function truncate(text, max) {
  const s = String(text ?? "")
  return s.length > max ? s.slice(0, max) + "\n… (truncated)" : s
}

function wsBase() {
  return `/workspaces/${encodeURIComponent(state.workspaceId)}/projects/${encodeURIComponent(state.projectId)}`
}

function activeProject() {
  return state.projects.find((p) => p.id === state.projectId) || null
}

function activeSession() {
  return state.sessions.find((s) => s.id === state.sessionId) || null
}

function activeModelId() {
  const session = activeSession()
  if (session && session.model && session.model.id) return session.model.id
  return state.selectedModel
}

function setBanner(message) {
  state.banner = message || ""
  render()
}

// ─── auth ────────────────────────────────────────────────────────────────────

async function bootstrap() {
  try {
    const me = await api("/me")
    state.me = me
    await afterSignIn()
  } catch (error) {
    if (error.status === 401) {
      state.me = null
    } else {
      state.authError = error.message || "Could not reach the UMBA gateway."
    }
  }
  state.authChecked = true
  render()
}

async function completeSignIn() {
  state.authBusy = true
  state.authError = ""
  state.authNotice = ""
  render()
  let lastError = null
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const me = await api("/me")
      state.me = me
      await afterSignIn()
      state.authBusy = false
      render()
      return
    } catch (error) {
      lastError = error
      if (error.status !== 401 && error.status !== 403) break
      await sleep(600)
    }
  }
  state.authBusy = false
  state.authError =
    lastError && lastError.status === 401
      ? "Signed in, but your tenant is still being provisioned. Wait a moment and try signing in again."
      : (lastError && lastError.message) || "Could not load your UMBA workspace."
  render()
}

async function afterSignIn() {
  state.authenticated = true
  state.banner = ""
  state.panel = null
  state.projects = []
  state.sessions = []
  state.sessionId = null
  state.messages = []
  state.permissions = []
  state.msgFingerprint = ""
  state.draft = ""
  state.tab = "sessions"
  state.filesPath = ""
  state.files = []
  state.filePreview = null
  state.git = { status: [], diff: [], loading: false, error: null }

  const [profileResult, modelsResult, workspacesResult] = await Promise.allSettled([
    fetch("/api/auth/get-session", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)),
    api("/models"),
    api("/workspaces"),
  ])
  state.profile = profileResult.status === "fulfilled" ? profileResult.value : null
  if (modelsResult.status === "fulfilled") {
    state.models = modelsResult.value.models || []
    state.defaultModel = modelsResult.value.default || state.models[0]?.id || ""
  }
  const savedModel = storageGet("umba.model")
  state.selectedModel =
    savedModel && state.models.some((m) => m.id === savedModel) ? savedModel : state.defaultModel

  if (workspacesResult.status === "fulfilled") {
    state.workspaces = workspacesResult.value.workspaces || []
  } else {
    state.authError = workspacesResult.reason?.message || "Could not load workspaces."
  }

  const savedWs = storageGet("umba.workspace")
  const ws = state.workspaces.find((w) => w.id === savedWs) || state.workspaces[0] || null
  state.workspaceId = ws ? ws.id : null
  if (state.workspaceId) {
    storageSet("umba.workspace", state.workspaceId)
    await loadProjects()
    await loadProviders()
  }
}

async function submitAuth() {
  if (state.authBusy) return
  const email = state.authEmail.trim()
  const password = state.authPassword
  const name = state.authName.trim()
  if (!email) {
    state.authError = "Email is required."
    render()
    return
  }
  if (!password) {
    state.authError = "Password is required."
    render()
    return
  }
  if (state.authMode === "signup" && !name) {
    state.authError = "Name is required to create an account."
    render()
    return
  }
  state.authBusy = true
  state.authError = ""
  render()
  try {
    const endpoint = state.authMode === "signup" ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email"
    const payload =
      state.authMode === "signup" ? { name, email, password } : { email, password }
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload),
      credentials: "same-origin",
    })
    const text = await res.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }
    if (!res.ok) {
      const message = (data && (data.message || (data.error && data.error.message))) || `Authentication failed (${res.status})`
      const err = new Error(message)
      err.status = res.status
      throw err
    }
    state.authPassword = ""
    await completeSignIn()
  } catch (error) {
    state.authBusy = false
    state.authError = error.message || "Authentication failed."
    render()
  }
}

async function signOut() {
  try {
    await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      credentials: "same-origin",
    })
  } catch {
    // proceed with local reset regardless
  }
  state.me = null
  state.profile = null
  state.authenticated = false
  state.panel = null
  state.workspaces = []
  state.projects = []
  state.sessions = []
  state.sessionId = null
  state.messages = []
  state.permissions = []
  state.authMode = "signin"
  state.authError = ""
  state.authNotice = "You have been signed out."
  render()
}

function handleUnauthorized() {
  state.me = null
  state.authenticated = false
  state.panel = null
  state.sessionId = null
  state.messages = []
  state.permissions = []
  state.authError = "Your session expired. Sign in again."
  render()
}

// ─── data loading ────────────────────────────────────────────────────────────

async function loadWorkspaces() {
  const data = await api("/workspaces")
  state.workspaces = data.workspaces || []
}

async function loadProjects() {
  if (!state.workspaceId) return
  const data = await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/projects`)
  state.projects = data.projects || []
  const ws = state.workspaces.find((w) => w.id === state.workspaceId)
  if (ws) ws.projectCount = state.projects.length
  if (state.workspaceId) storageSet("umba.workspace", state.workspaceId)
}

async function loadSessions(quiet = false) {
  if (!state.workspaceId || !state.projectId) return
  try {
    const data = await api(`${wsBase()}/sessions`)
    state.sessions = data.data || []
    if (state.sessionId && !state.sessions.some((s) => s.id === state.sessionId)) {
      // keep the active session visible even if the engine list lags behind
    }
    if (!quiet) render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    if (!quiet) setBanner(error.message)
  }
}

async function loadMessages(sessionId) {
  if (!state.workspaceId || !state.projectId || !sessionId) return
  const data = await api(
    `${wsBase()}/sessions/${encodeURIComponent(sessionId)}/messages?order=desc&limit=200`,
  )
  if (state.sessionId !== sessionId) return
  const raw = Array.isArray(data.data) ? data.data : []
  // The engine caps page size at 200; request newest-first and display chronologically.
  const messages = raw.slice().reverse()
  const fingerprint = JSON.stringify(messages)
  if (fingerprint !== state.msgFingerprint) {
    state.messages = messages
    state.msgFingerprint = fingerprint
    state.forceScroll = true
    render()
  }
}

async function loadPermissions(sessionId) {
  if (!state.workspaceId || !state.projectId || !sessionId) return
  const data = await api(`${wsBase()}/sessions/${encodeURIComponent(sessionId)}/permission`)
  if (state.sessionId !== sessionId) return
  const permissions = Array.isArray(data.data) ? data.data : []
  const fingerprint = JSON.stringify(permissions)
  if (fingerprint !== state.permFingerprint) {
    state.permissions = permissions
    state.permFingerprint = fingerprint
    render()
  }
}

async function pollActive() {
  const sessionId = state.sessionId
  if (!sessionId || state.polling || !state.workspaceId || !state.projectId) return
  state.polling = true
  try {
    await Promise.all([loadMessages(sessionId), loadPermissions(sessionId)])
  } catch (error) {
    if (error.status === 401) handleUnauthorized()
    else if (error.status === 404) {
      state.sessionId = null
      state.messages = []
      state.permissions = []
      state.msgFingerprint = ""
      state.permFingerprint = ""
      render()
    }
  } finally {
    state.polling = false
  }
}

// ─── actions ─────────────────────────────────────────────────────────────────

async function selectWorkspace(workspaceId) {
  if (workspaceId === state.workspaceId) return
  state.workspaceId = workspaceId
  storageSet("umba.workspace", workspaceId)
  state.projectId = null
  storageSet("umba.project", null)
  state.projects = []
  state.sessions = []
  state.sessionId = null
  state.messages = []
  state.permissions = []
  state.msgFingerprint = ""
  state.tab = "sessions"
  render()
  try {
    await loadProjects()
    await loadProviders()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
    return
  }
  render()
}

async function createWorkspace() {
  const name = window.prompt("Workspace name")
  if (name === null) return
  const trimmed = name.trim()
  if (!trimmed) return
  try {
    const data = await api("/workspaces", { method: "POST", body: { name: trimmed } })
    await loadWorkspaces()
    const created = data.workspace
    if (created) {
      state.workspaceId = created.id
      storageSet("umba.workspace", created.id)
      state.projectId = null
      state.projects = []
      state.sessions = []
      state.sessionId = null
      await loadProjects()
    }
    render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function selectProject(projectId) {
  state.projectId = projectId
  storageSet("umba.project", projectId)
  state.sessionId = null
  state.sessions = []
  state.messages = []
  state.permissions = []
  state.msgFingerprint = ""
  state.permFingerprint = ""
  state.draft = ""
  state.tab = "sessions"
  state.filesPath = ""
  state.files = []
  state.filePreview = null
  state.git = { status: [], diff: [], loading: false, error: null }
  render()
  if (!projectId) return
  await loadSessions()
  await loadCapabilities()
  const savedSession = storageGet("umba.session")
  if (savedSession && state.sessions.some((s) => s.id === savedSession)) {
    await selectSession(savedSession)
  }
}

async function createProject() {
  if (!state.workspaceId) return
  const name = window.prompt("Project name")
  if (name === null) return
  const trimmed = name.trim()
  if (!trimmed) return
  try {
    const data = await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/projects`, {
      method: "POST",
      body: { name: trimmed },
    })
    await loadProjects()
    if (data.project) await selectProject(data.project.id)
    else render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function selectSession(sessionId) {
  state.sessionId = sessionId
  storageSet("umba.session", sessionId)
  state.messages = []
  state.permissions = []
  state.msgFingerprint = ""
  state.permFingerprint = ""
  state.draft = ""
  state.forceScroll = true
  state.tab = "sessions"
  render()
  await pollActive()
}

async function createSession() {
  if (!state.workspaceId || !state.projectId) return
  try {
    const body = { title: `Session ${new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}` }
    const modelId = state.selectedModel || state.defaultModel
    if (modelId) body.model = { id: modelId }
    const data = await api(`${wsBase()}/sessions`, { method: "POST", body })
    const session = data && data.data ? data.data : data
    await loadSessions(true)
    if (session && session.id) await selectSession(session.id)
    else render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function renameSession() {
  const session = activeSession()
  if (!session) return
  const current = session.title || "Untitled session"
  const next = window.prompt("Session title", current)
  if (next === null) return
  const title = next.trim()
  if (!title || title === current) return
  try {
    await api(`${wsBase()}/sessions/${encodeURIComponent(session.id)}`, { method: "PATCH", body: { title } })
    await loadSessions(true)
    render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function deleteSession() {
  const session = activeSession()
  if (!session) return
  if (!window.confirm(`Delete "${session.title || "this session"}"? This cannot be undone.`)) return
  try {
    await api(`${wsBase()}/sessions/${encodeURIComponent(session.id)}`, { method: "DELETE" })
    state.sessionId = null
    storageSet("umba.session", null)
    state.messages = []
    state.permissions = []
    state.msgFingerprint = ""
    state.permFingerprint = ""
    state.draft = ""
    await loadSessions(true)
    render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function changeModel() {
  const select = document.getElementById("model-select")
  if (!select) return
  const modelId = select.value
  if (!modelId) return
  state.selectedModel = modelId
  state.modelError = ""
  storageSet("umba.model", modelId)
  render()
  const session = activeSession()
  if (!session) return
  try {
    await api(`${wsBase()}/sessions/${encodeURIComponent(session.id)}/model`, {
      method: "POST",
      body: { model: { id: modelId } },
    })
    await loadSessions(true)
    render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.modelError = error.message
    render()
  }
}

// ─── provider management ─────────────────────────────────────────────────────

async function loadProviders() {
  if (!state.workspaceId) return
  state.providersLoading = true
  state.providerError = ""
  render()
  try {
    const data = await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/providers`)
    state.providers = Array.isArray(data.providers) ? data.providers : []
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.providerError = error.message
  } finally {
    state.providersLoading = false
    render()
  }
}

async function createProvider() {
  const f = state.providerForm
  if (!f.provider_id || !f.package || !f.name) {
    state.providerError = "Provider ID, name, and package are required."
    render()
    return
  }
  try {
    const data = await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/providers`, {
      method: "POST",
      body: {
        provider_id: f.provider_id,
        name: f.name,
        package: f.package,
        settings: f.settings,
        models: f.models,
      },
    })
    state.providerForm = { provider_id: "", name: "", package: "", settings: {}, models: {} }
    state.editingProviderId = null
    state.providerError = ""
    await loadProviders()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.providerError = error.message
    render()
  }
}

async function updateProvider(providerId) {
  const provider = state.providers.find((p) => p.provider_id === providerId)
  if (!provider) return
  try {
    await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/providers/${encodeURIComponent(providerId)}`, {
      method: "PATCH",
      body: {
        name: provider.name,
        settings: provider.settings,
        models: provider.models,
        is_active: provider.is_active,
      },
    })
    state.editingProviderId = null
    await loadProviders()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.providerError = error.message
    render()
  }
}

async function deleteProvider(providerId) {
  if (!window.confirm("Delete this provider? Sessions using its models will be affected.")) return
  try {
    await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/providers/${encodeURIComponent(providerId)}`, {
      method: "DELETE",
    })
    state.editingProviderId = null
    await loadProviders()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.providerError = error.message
    render()
  }
}

async function toggleProviderActive(provider) {
  const next = !provider.is_active
  try {
    await api(`/workspaces/${encodeURIComponent(state.workspaceId)}/providers/${encodeURIComponent(provider.provider_id)}`, {
      method: "PATCH",
      body: { is_active: next },
    })
    await loadProviders()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.providerError = error.message
    render()
  }
}

function startEditingProvider(providerId) {
  const provider = state.providers.find((p) => p.provider_id === providerId)
  if (!provider) return
  state.providerForm = {
    provider_id: provider.provider_id,
    name: provider.name,
    package: provider.package,
    settings: provider.settings,
    models: provider.models,
  }
  state.editingProviderId = providerId
  render()
}

function cancelEditingProvider() {
  state.providerForm = { provider_id: "", name: "", package: "", settings: {}, models: {} }
  state.editingProviderId = null
  render()
}

// ─── OpenCode capability surfaces ────────────────────────────────────────────

async function loadCapabilities() {
  if (!state.workspaceId || !state.projectId) return
  state.capabilitiesLoading = true
  render()
  try {
    const base = wsBase()
    const [agentsData, commandsData, skillsData, mcpData, configData] = await Promise.allSettled([
      api(`${base}/agents`),
      api(`${base}/commands`),
      api(`${base}/skills`),
      api(`${base}/mcp`),
      api(`${base}/config`),
    ])
    state.agents = agentsData.status === "fulfilled" ? (agentsData.value.data || []) : []
    state.commands = commandsData.status === "fulfilled" ? (commandsData.value.data || []) : []
    state.skills = skillsData.status === "fulfilled" ? (skillsData.value.data || []) : []
    state.mcpServers =
      mcpData.status === "fulfilled" && mcpData.value && mcpData.value.data
        ? Object.fromEntries(
            Object.entries(mcpData.value.data.servers || {}).map(([name, server]) => [name, server]),
          )
        : {}
    state.engineConfig = configData.status === "fulfilled" ? configData.value : {}
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  } finally {
    state.capabilitiesLoading = false
    render()
  }
}

async function switchAgent(agentId) {
  const session = activeSession()
  if (!session) return
  try {
    await api(`${wsBase()}/sessions/${encodeURIComponent(session.id)}/agent`, {
      method: "POST",
      body: { agent: agentId },
    })
    await loadSessions(true)
    render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function writeFileContent(path, content) {
  if (!state.workspaceId || !state.projectId) return
  try {
    await api(`${wsBase()}/files/write?path=${encodeURIComponent(path)}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: content,
    })
    state.filePreview = { path, text: content, loading: false }
    state.editingFile = null
    state.editContent = ""
    render()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.filePreview = { path, text: error.message, loading: false, error: true }
    render()
  }
}

function startEditingFile(path, currentContent) {
  state.editingFile = path
  state.editContent = currentContent
  render()
}

function cancelEditFile() {
  state.editingFile = null
  state.editContent = ""
  render()
}

async function saveFile() {
  if (!state.editingFile) return
  try {
    await writeFileContent(state.editingFile, state.editContent)
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function sendPrompt() {
  const session = activeSession()
  if (!session || !state.workspaceId || !state.projectId) return
  const text = state.draft.trim()
  if (!text) return
  if (state.sending) return
  state.sending = true
  state.draft = ""
  render()
  try {
    await api(`${wsBase()}/sessions/${encodeURIComponent(session.id)}/prompt`, {
      method: "POST",
      body: { text },
    })
    await loadSessions(true)
    await pollActive()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.draft = text
    setBanner(error.message)
  } finally {
    state.sending = false
    render()
  }
}

async function interruptSession() {
  const session = activeSession()
  if (!session) return
  try {
    await api(`${wsBase()}/sessions/${encodeURIComponent(session.id)}/interrupt`, { method: "POST" })
    await pollActive()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

async function replyPermission(requestId, decision) {
  const session = activeSession()
  if (!session) return
  try {
    await api(
      `${wsBase()}/sessions/${encodeURIComponent(session.id)}/permission/${encodeURIComponent(requestId)}/reply`,
      { method: "POST", body: { decision } },
    )
    await pollActive()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  }
}

// ─── files & git ─────────────────────────────────────────────────────────────

function entryPath(entry) {
  let p = String(entry.path || "")
  if (state.filesPath && p.startsWith(state.filesPath + "/")) p = p.slice(state.filesPath.length + 1)
  return p
}

async function refreshFiles() {
  if (!state.workspaceId || !state.projectId) return
  state.filesLoading = true
  render()
  try {
    const query = new URLSearchParams({ path: state.filesPath })
    const data = await api(`${wsBase()}/files?${query.toString()}`)
    const entries = Array.isArray(data.data) ? data.data : []
    state.files = entries.slice().sort((a, b) => {
      const aDir = a.type === "directory" || a.type === "dir"
      const bDir = b.type === "directory" || b.type === "dir"
      if (aDir !== bDir) return aDir ? -1 : 1
      return entryPath(a).localeCompare(entryPath(b))
    })
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    setBanner(error.message)
  } finally {
    state.filesLoading = false
    render()
  }
}

function browseTo(path) {
  state.filesPath = path
  state.filePreview = null
  refreshFiles()
}

async function openFile(entry) {
  const rel = entryPath(entry)
  const full = state.filesPath ? `${state.filesPath}/${rel}` : rel
  state.filePreview = { path: full, text: "Loading…", loading: true }
  render()
  try {
    const query = new URLSearchParams({ path: full })
    const data = await api(`${wsBase()}/files/content?${query.toString()}`)
    state.filePreview = { path: full, text: typeof data === "string" ? data : JSON.stringify(data, null, 2), loading: false }
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.filePreview = { path: full, text: error.message, loading: false, error: true }
  }
  render()
}

async function refreshGit() {
  if (!state.workspaceId || !state.projectId) return
  state.git = { ...state.git, loading: true, error: null }
  render()
  try {
    const [statusData, diffData] = await Promise.all([
      api(`${wsBase()}/git/status`),
      api(`${wsBase()}/git/diff?mode=working`),
    ])
    state.git = {
      status: Array.isArray(statusData.data) ? statusData.data : [],
      diff: Array.isArray(diffData.data) ? diffData.data : [],
      loading: false,
      error: null,
    }
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.git = { status: [], diff: [], loading: false, error: error.message }
  }
  render()
}

function setTab(tab) {
  state.tab = tab
  render()
  if (tab === "files") refreshFiles()
  if (tab === "git") refreshGit()
  if (tab === "providers") loadProviders()
  if (tab === "capabilities") loadCapabilities()
}

// ─── panels (keys, account) ──────────────────────────────────────────────────

async function openPanel(panel) {
  state.panel = panel
  state.keysError = ""
  state.newKey = null
  state.keyCopied = false
  state.keyName = ""
  if (panel === "keys") {
    state.keys = null
    render()
    await loadKeys()
    return
  }
  if (panel === "account") {
    try {
      const me = await api("/me")
      state.me = me
    } catch (error) {
      if (error.status === 401) return handleUnauthorized()
    }
  }
  render()
}

async function loadKeys() {
  try {
    const data = await api("/keys")
    const list = Array.isArray(data) ? data : data && Array.isArray(data.keys) ? data.keys : []
    state.keys = list
    state.keysError = ""
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.keys = []
    state.keysError = error.message
  }
  render()
}

async function createKey() {
  const name = state.keyName.trim()
  if (!name) {
    state.keysError = "Give the key a name first."
    render()
    return
  }
  try {
    const data = await api("/keys", { method: "POST", body: { name } })
    state.newKey = data
    state.keyName = ""
    state.keyCopied = false
    state.keysError = ""
    await loadKeys()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.keysError = error.message
    render()
  }
}

async function revokeKey(keyId) {
  if (!window.confirm("Revoke this API key? Any client using it will stop working.")) return
  try {
    await api(`/keys/${encodeURIComponent(keyId)}`, { method: "DELETE" })
    await loadKeys()
  } catch (error) {
    if (error.status === 401) return handleUnauthorized()
    state.keysError = error.message
    render()
  }
}

function copySecret() {
  const value = state.newKey && (state.newKey.value || state.newKey.api_key || state.newKey.key)
  if (!value) return
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(String(value)).then(() => {
      state.keyCopied = true
      render()
    }).catch(() => {})
  }
}

// ─── rendering: auth ─────────────────────────────────────────────────────────

function renderAuth() {
  const signup = state.authMode === "signup"
  const submit = (event) => {
    event.preventDefault()
    submitAuth()
  }
  return h(
    "div",
    { class: "auth-shell" },
    h(
      "div",
      { class: "auth-card" },
      h(
        "div",
        { class: "auth-brand" },
        h("img", { src: "/assets/mark.svg", alt: "UMBA CODE" }),
        h("h1", { text: "UMBA CODE" }),
        h("p", { text: "Sign in to your engineering workspace" }),
      ),
      h(
        "div",
        { class: "auth-tabs", role: "tablist" },
        h("button", {
          class: `auth-tab ${!signup ? "active" : ""}`,
          type: "button",
          role: "tab",
          "aria-selected": !signup ? "true" : "false",
          text: "Sign in",
          onclick: () => {
            state.authMode = "signin"
            state.authError = ""
            state.authNotice = ""
            render()
          },
        }),
        h("button", {
          class: `auth-tab ${signup ? "active" : ""}`,
          type: "button",
          role: "tab",
          "aria-selected": signup ? "true" : "false",
          text: "Create account",
          onclick: () => {
            state.authMode = "signup"
            state.authError = ""
            state.authNotice = ""
            render()
          },
        }),
      ),
      state.authNotice ? h("div", { class: "notice-box", text: state.authNotice }) : null,
      state.authError ? h("div", { class: "error-box", role: "alert", text: state.authError }) : null,
      h(
        "form",
        { onsubmit: submit, novalidate: true },
        signup
          ? h(
              "div",
              { class: "field" },
              h("label", { class: "label", for: "auth-name", text: "Name" }),
              h("input", {
                class: "input",
                id: "auth-name",
                name: "name",
                type: "text",
                autocomplete: "name",
                placeholder: "Your name",
                value: state.authName,
                oninput: (e) => {
                  state.authName = e.target.value
                },
              }),
            )
          : null,
        h(
          "div",
          { class: "field" },
          h("label", { class: "label", for: "auth-email", text: "Email" }),
          h("input", {
            class: "input",
            id: "auth-email",
            name: "email",
            type: "email",
            autocomplete: "email",
            placeholder: "you@example.com",
            value: state.authEmail,
            oninput: (e) => {
              state.authEmail = e.target.value
            },
          }),
        ),
        h(
          "div",
          { class: "field" },
          h("label", { class: "label", for: "auth-password", text: "Password" }),
          h("input", {
            class: "input",
            id: "auth-password",
            name: "password",
            type: "password",
            autocomplete: signup ? "new-password" : "current-password",
            placeholder: signup ? "At least 8 characters" : "Your password",
            value: state.authPassword,
            oninput: (e) => {
              state.authPassword = e.target.value
            },
          }),
        ),
        h("button", {
          class: "btn btn-primary auth-submit",
          type: "submit",
          disabled: state.authBusy,
          text: state.authBusy
            ? signup
              ? "Creating account…"
              : "Signing in…"
            : signup
              ? "Create account"
              : "Sign in",
        }),
      ),
      h(
        "div",
        { class: "auth-hint" },
        signup ? "Accounts get a dedicated tenant and workspace on sign-up." : "New to UMBA CODE? Create an account.",
      ),
      h(
        "div",
        { class: "auth-footnote" },
        "Authentication, tenants, model access, usage metering, and entitlements are provided by the connected UMBA Account backend. UMBA CODE never stores your password.",
      ),
    ),
  )
}

// ─── rendering: app shell ────────────────────────────────────────────────────

function renderTopbar() {
  const user = state.profile && state.profile.user
  const label = user ? user.email || user.name : state.me?.identity?.userId
  return h(
    "header",
    { class: "topbar" },
    h(
      "div",
      { class: "topbar-brand" },
      h("img", { src: "/assets/mark.svg", alt: "" }),
      h("span", { class: "name", text: "UMBA CODE" }),
      h("span", { class: "sub", text: "Console" }),
    ),
    h("div", { class: "spacer" }),
    h(
      "div",
      { class: "topbar-user" },
      h("span", { class: "who", title: label || "", text: label || "Signed in" }),
      h("button", {
        class: "btn btn-sm btn-ghost",
        type: "button",
        text: "Account",
        onclick: () => openPanel("account"),
      }),
      h("button", {
        class: "btn btn-sm btn-ghost",
        type: "button",
        text: "API keys",
        onclick: () => openPanel("keys"),
      }),
    ),
  )
}

function renderSidebar() {
  const currentWs = state.workspaces.find((w) => w.id === state.workspaceId)
  return h(
    "aside",
    { class: "sidebar" },
    h(
      "div",
      { class: "sidebar-section" },
      h("div", { class: "sidebar-title" }, h("span", { text: "Workspace" })),
      h(
        "select",
        {
          class: "select",
          "aria-label": "Workspace",
          onchange: (e) => selectWorkspace(e.target.value),
        },
        state.workspaces.map((ws) =>
          h("option", { value: ws.id, selected: ws.id === state.workspaceId, text: ws.name }),
        ),
      ),
      h(
        "div",
        { class: "sidebar-title" },
        h("span", { text: "Projects" }),
        h("button", {
          class: "btn btn-sm btn-ghost",
          type: "button",
          title: "New project",
          text: "+ New",
          disabled: !state.workspaceId,
          onclick: createProject,
        }),
      ),
      state.projects.length === 0
        ? h("div", {
            class: "sidebar-empty",
            text: state.workspaceId
              ? "No projects yet. Create one to start an engineering session."
              : "Create a workspace to get started.",
          })
        : null,
    ),
    h(
      "div",
      { class: "sidebar-section grow" },
      state.projects.map((project) =>
        h(
          "button",
          {
            class: `nav-item ${project.id === state.projectId ? "active" : ""}`,
            type: "button",
            title: project.name,
            onclick: () => selectProject(project.id),
          },
          h("span", { class: "nav-icon", text: "▣" }),
          h("span", { class: "nav-label", text: project.name }),
        ),
      ),
    ),
    h(
      "div",
      { class: "sidebar-foot" },
      h("button", {
        class: "nav-item",
        type: "button",
        onclick: createWorkspace,
      }, h("span", { class: "nav-icon", text: "+" }), h("span", { class: "nav-label", text: "New workspace" })),
      currentWs
        ? h("div", {
            class: "sidebar-empty",
            text: `${currentWs.projectCount} project${currentWs.projectCount === 1 ? "" : "s"}`,
          })
        : null,
    ),
  )
}

function renderWelcome() {
  return h(
    "div",
    { class: "view-scroll" },
    h(
      "div",
      { class: "view-head" },
      h(
        "div",
        {},
        h("h2", { text: "Welcome to UMBA CODE" }),
        h("p", {
          text: "Your engineering sessions run on the UMBA CODE agent engine, with identity, tenancy, model access, and usage handled by the SaaS backend.",
        }),
      ),
    ),
    h(
      "div",
      { class: "welcome-grid" },
      h(
        "div",
        { class: "card" },
        h("h3", {}, h("span", { class: "step-num", text: "1" }), "Create a project"),
        h("p", {
          text: "Projects are isolated git repositories inside your tenant workspace. Nothing outside your workspace is accessible to the coding agent.",
        }),
        h(
          "div",
          {},
          h("button", {
            class: "btn btn-primary btn-sm",
            type: "button",
            text: "New project",
            disabled: !state.workspaceId,
            onclick: createProject,
          }),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h("h3", {}, h("span", { class: "step-num", text: "2" }), "Open a session"),
        h("p", {
          text: "Each session is a persistent conversation with the coding agent, scoped to one project directory with file browsing and diffs.",
        }),
      ),
      h(
        "div",
        { class: "card" },
        h("h3", {}, h("span", { class: "step-num", text: "3" }), "Choose an authorized model"),
        h("p", {
          text:
            state.models.length > 0
              ? `Your plan exposes ${state.models.length} model${state.models.length === 1 ? "" : "s"} through the SaaS gateway. Every request is attributed to your tenant and metered.`
              : "Models available to your tenant are loaded from the SaaS gateway. If none are listed, configure a provider key in the UMBA Account runtime.",
        }),
      ),
      h(
        "div",
        { class: "card" },
        h("h3", {}, h("span", { class: "step-num", text: "4" }), "Build with the agent"),
        h("p", {
          text: "Ask the agent to create or edit files, run tests, and explain changes. Actions that need your approval surface as permission cards in the console.",
        }),
      ),
    ),
  )
}

function renderBanner() {
  if (!state.banner) return null
  return h(
    "div",
    { style: null, class: "error-box", role: "alert" },
    state.banner,
    " ",
    h("button", {
      class: "btn btn-sm btn-ghost",
      type: "button",
      text: "Dismiss",
      onclick: () => {
        state.banner = ""
        render()
      },
    }),
  )
}

// ─── rendering: sessions & chat ──────────────────────────────────────────────

function toolStateText(tool) {
  const st = tool.state || {}
  const status = st.status || "running"
  return status
}

function renderToolContent(content) {
  if (!Array.isArray(content) || content.length === 0) return null
  const parts = content.map((item) => {
    if (item && typeof item === "object" && item.type === "text" && typeof item.text === "string") return item.text
    if (typeof item === "string") return item
    return JSON.stringify(item, null, 2)
  })
  return truncate(parts.join("\n"), 1600)
}

function renderAssistantMessage(message) {
  const parts = []
  const content = Array.isArray(message.content) ? message.content : []
  for (const item of content) {
    if (!item || typeof item !== "object") continue
    if (item.type === "text" && typeof item.text === "string") {
      if (item.text.trim()) parts.push(h("div", { class: "msg-text", text: item.text }))
    } else if (item.type === "reasoning" && typeof item.text === "string") {
      parts.push(
        h(
          "details",
          { class: "block" },
          h("summary", { text: "Reasoning" }),
          h("div", { class: "block-body" }, h("pre", { class: "code", text: truncate(item.text, 2500) })),
        ),
      )
    } else if (item.type === "tool") {
      const st = item.state || {}
      const status = st.status || "running"
      let inputText = ""
      if (typeof st.input === "string") inputText = st.input
      else if (st.input !== undefined) inputText = JSON.stringify(st.input, null, 2)
      const outputText = renderToolContent(st.content)
      const errorText = st.error && (st.error.message || JSON.stringify(st.error))
      parts.push(
        h(
          "div",
          { class: "tool" },
          h(
            "div",
            { class: "tool-head" },
            h("span", { class: "tool-name", text: item.name || "tool" }),
            h("span", { class: `tool-status ${status}`, text: status }),
          ),
          inputText && inputText !== "{}"
            ? h(
                "div",
                { class: "tool-section" },
                h("div", { class: "caption", text: "Input" }),
                h("pre", { text: truncate(inputText, 1200) }),
              )
            : null,
          errorText
            ? h(
                "div",
                { class: "tool-section" },
                h("div", { class: "caption", text: "Error" }),
                h("pre", { text: truncate(errorText, 1000) }),
              )
            : null,
          outputText
            ? h(
                "div",
                { class: "tool-section" },
                h("div", { class: "caption", text: "Result" }),
                h("pre", { text: outputText }),
              )
            : null,
        ),
      )
    }
  }
  if (message.error && message.error.message) {
    parts.push(h("div", { class: "msg-error", text: message.error.message }))
  }
  const meta = []
  if (message.model && message.model.id) meta.push(message.model.id)
  if (message.tokens && typeof message.tokens.input === "number") {
    meta.push(`${message.tokens.input} in / ${message.tokens.output ?? 0} out tokens`)
  }
  if (typeof message.cost === "number" && message.cost > 0) meta.push(`$${message.cost.toFixed(4)}`)
  if (meta.length > 0) parts.push(h("div", { class: "msg-meta" }, meta.map((m) => h("span", { text: m }))))
  if (parts.length === 0) {
    return null
  }
  return h("div", { class: "msg msg-assistant" }, parts)
}

function renderMessages() {
  const nodes = []
  for (const message of state.messages) {
    if (!message || typeof message !== "object") continue
    if (message.type === "user") {
      const text = typeof message.text === "string" ? message.text : ""
      nodes.push(
        h(
          "div",
          { class: "msg msg-user" },
          h("div", { class: "msg-role", text: "You" }),
          h("div", { text }),
        ),
      )
    } else if (message.type === "assistant") {
      const node = renderAssistantMessage(message)
      if (node) nodes.push(node)
    }
  }

  for (const permission of state.permissions) {
    if (!permission) continue
    const detailParts = []
    if (permission.message) detailParts.push(permission.message)
    if (Array.isArray(permission.resources) && permission.resources.length > 0) {
      detailParts.push(permission.resources.join("\n"))
    }
    nodes.push(
      h(
        "div",
        { class: "permission-card" },
        h("div", { class: "perm-title", text: `Permission required: ${permission.action || "action"}` }),
        h("div", { class: "perm-detail", text: truncate(detailParts.join("\n"), 1200) }),
        h(
          "div",
          { class: "perm-actions" },
          h("button", {
            class: "btn btn-sm btn-primary",
            type: "button",
            text: "Allow once",
            onclick: () => replyPermission(permission.id, "once"),
          }),
          h("button", {
            class: "btn btn-sm",
            type: "button",
            text: "Always allow",
            onclick: () => replyPermission(permission.id, "always"),
          }),
          h("button", {
            class: "btn btn-sm btn-danger",
            type: "button",
            text: "Reject",
            onclick: () => replyPermission(permission.id, "reject"),
          }),
        ),
      ),
    )
  }

  const last = state.messages[state.messages.length - 1]
  const working =
    state.sending ||
    (last &&
      (last.type === "user" ||
        (last.type === "assistant" && last.time && typeof last.time.completed !== "number")))
  if (working) {
    nodes.push(
      h(
        "div",
        { class: "msg msg-assistant" },
        h(
          "div",
          { class: "thinking" },
          h("span", { class: "dot-pulse" }),
          h("span", { text: state.sending ? "Sending prompt…" : "Agent is working…" }),
        ),
      ),
    )
  }

  if (nodes.length === 0) {
    return h(
      "div",
      { class: "messages", id: "messages" },
      h(
        "div",
        { class: "empty-state" },
        h("div", { class: "big", text: "Start the conversation" }),
        h("div", {
          text:
            "Describe what you want to build or change in this project. The coding agent can read and edit files inside the project and run commands — actions that need approval will ask you first.",
        }),
      ),
    )
  }
  return h("div", { class: "messages", id: "messages" }, nodes)
}

function renderSessionsTab() {
  if (!state.sessionId) {
    return h(
      "div",
      { class: "split" },
      renderSessionList(),
      h(
        "div",
        { class: "chat" },
        h(
          "div",
          { class: "messages" },
          h(
            "div",
            { class: "empty-state" },
            h("div", { class: "big", text: "No session selected" }),
            h("div", {
              text: "Create a new session to start working with the coding agent in this project.",
            }),
            h(
              "div",
              {},
              h("button", {
                class: "btn btn-primary btn-sm",
                type: "button",
                text: "New session",
                onclick: createSession,
              }),
            ),
          ),
        ),
      ),
    )
  }

  const session = activeSession()
  const title = session?.title || "Untitled session"
  const modelId = activeModelId()
  const modelOptions = state.models.map((m) =>
    h("option", { value: m.id, selected: m.id === modelId, text: m.display_name || m.id }),
  )
  if (modelId && !state.models.some((m) => m.id === modelId)) {
    modelOptions.unshift(h("option", { value: modelId, selected: true, text: modelId }))
  }

  return h(
    "div",
    { class: "split" },
    renderSessionList(),
    h(
      "div",
      { class: "chat" },
      h(
        "div",
        { class: "chat-head" },
        h("div", { class: "chat-title", title: "Click to rename", text: title, onclick: renameSession }),
        h(
          "select",
          {
            class: "select model-select",
            id: "model-select",
            "aria-label": "Model",
            title: "Model",
            onchange: changeModel,
          },
          modelOptions,
        ),
        state.agents.length > 0
          ? h(
              "select",
              {
                class: "select agent-select",
                "aria-label": "Agent",
                title: "Agent",
                onchange: (e) => switchAgent(e.target.value),
              },
              state.agents.map((agent) => {
                const current = activeSession()
                return h("option", {
                  value: agent.id,
                  selected: current && current.agent === agent.id,
                  text: agent.name || agent.id,
                })
              }),
            )
          : null,
        h("button", {
          class: "btn btn-sm btn-danger",
          type: "button",
          text: "Delete",
          onclick: deleteSession,
        }),
      ),
      state.modelError ? h("div", { class: "error-box", text: state.modelError }) : null,
      renderMessages(),
      h(
        "div",
        { class: "composer" },
        h(
          "div",
          { class: "composer-inner" },
          h("textarea", {
            id: "composer-input",
            placeholder: "Describe a task, ask a question, or paste an error…",
            value: state.draft,
            rows: "3",
            oninput: (e) => {
              state.draft = e.target.value
            },
            onkeydown: (e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                sendPrompt()
              }
            },
          }),
          h(
            "div",
            { class: "composer-actions" },
            h("button", {
              class: "btn btn-primary",
              type: "button",
              disabled: state.sending || !state.draft.trim(),
              text: state.sending ? "Sending…" : "Send",
              onclick: sendPrompt,
            }),
            h("button", {
              class: "btn",
              type: "button",
              text: "Stop",
              title: "Interrupt the agent",
              onclick: interruptSession,
            }),
            h("span", { class: "composer-hint", text: "Enter to send · Shift+Enter for newline" }),
          ),
        ),
      ),
    ),
  )
}

function renderSessionList() {
  const sessions = state.sessions.slice()
  return h(
    "div",
    { class: "session-list" },
    h(
      "div",
      { class: "session-list-head" },
      h("button", {
        class: "btn btn-sm btn-primary",
        type: "button",
        text: "+ New session",
        onclick: createSession,
      }),
    ),
    h(
      "div",
      { class: "session-items" },
      sessions.length === 0
        ? h("div", { class: "sidebar-empty", text: "No sessions in this project yet." })
        : sessions.map((session) =>
            h(
              "button",
              {
                class: `session-item ${session.id === state.sessionId ? "active" : ""}`,
                type: "button",
                onclick: () => selectSession(session.id),
              },
              h("div", { class: "title", text: session.title || "Untitled session" }),
              h("div", {
                class: "meta",
                text: fmtTime(session.time?.updated || session.time?.created || 0),
              }),
            ),
          ),
    ),
  )
}

// ─── rendering: files & git ──────────────────────────────────────────────────

function renderFilesTab() {
  const segments = state.filesPath ? state.filesPath.split("/") : []
  const crumbs = [
    h("button", {
      class: "btn btn-sm btn-ghost",
      type: "button",
      text: "root",
      onclick: () => browseTo(""),
    }),
  ]
  segments.forEach((segment, index) => {
    const path = segments.slice(0, index + 1).join("/")
    crumbs.push(h("span", { class: "faint", text: "/" }))
    crumbs.push(
      h("button", {
        class: "btn btn-sm btn-ghost",
        type: "button",
        text: segment,
        onclick: () => browseTo(path),
      }),
    )
  })
  return h(
    "div",
    { class: "files-layout" },
    h(
      "div",
      { class: "files-pane" },
      h(
        "div",
        { class: "pane-head" },
        h("div", { class: "spacer" }, crumbs),
        h("button", {
          class: "btn btn-sm btn-ghost",
          type: "button",
          text: "Refresh",
          onclick: refreshFiles,
        }),
      ),
      h(
        "div",
        { class: "file-entries" },
        state.filesLoading
          ? h("div", { class: "sidebar-empty", text: "Loading…" })
          : state.files.length === 0
            ? h("div", { class: "sidebar-empty", text: "This directory is empty." })
            : state.files.map((entry) => {
                const isDir = entry.type === "directory" || entry.type === "dir"
                const rel = entryPath(entry)
                const full = state.filesPath ? `${state.filesPath}/${rel}` : rel
                const selected = state.filePreview && state.filePreview.path === full
                return h(
                  "button",
                  {
                    class: `file-entry ${selected ? "active" : ""}`,
                    type: "button",
                    title: rel,
                    onclick: () => (isDir ? browseTo(full) : openFile(entry)),
                  },
                  h("span", { class: "icon", text: isDir ? "▸" : "·" }),
                  h("span", { text: rel }),
                )
              }),
      ),
    ),
    h(
      "div",
      { class: "preview" },
      h(
        "div",
        { class: "preview-head" },
        h("span", { text: state.filePreview ? state.filePreview.path : "Select a file to preview" }),
        h("div", { class: "spacer" }),
        state.filePreview && state.editingFile === null
          ? h("button", {
              class: "btn btn-sm btn-ghost",
              type: "button",
              text: "Edit",
              onclick: () => startEditingFile(state.filePreview.path, state.filePreview.text),
            })
          : null,
        state.editingFile !== null
          ? h("button", {
              class: "btn btn-sm btn-ghost",
              type: "button",
              text: "Cancel",
              onclick: cancelEditFile,
            })
          : null,
        state.editingFile !== null
          ? h("button", {
              class: "btn btn-sm btn-primary",
              type: "button",
              text: "Save",
              disabled: state.editContent === state.filePreview?.text,
              onclick: saveFile,
            })
          : null,
      ),
      h(
        "div",
        { class: "preview-body" },
        state.editingFile !== null
          ? h("textarea", {
              class: "textarea",
              value: state.editContent,
              oninput: (e) => {
                state.editContent = e.target.value
              },
            })
          : state.filePreview
            ? h("pre", { text: state.filePreview.text })
            : h("div", { class: "empty-state" }, h("div", { text: "Files inside this project are listed on the left. Click a file to read it." })),
      ),
    ),
  )
}

function renderGitTab() {
  const git = state.git
  return h(
    "div",
    { class: "git-scroll" },
    h(
      "div",
      { class: "view-head" },
      h(
        "div",
        {},
        h("h2", { text: "Changes" }),
        h("p", { text: "Working tree status and diff for this project." }),
      ),
      h("div", { class: "spacer" }),
      h("button", { class: "btn btn-sm", type: "button", text: "Refresh", onclick: refreshGit }),
    ),
    git.error ? h("div", { class: "error-box", text: git.error }) : null,
    git.loading ? h("div", { class: "muted", text: "Loading changes…" }) : null,
    git.status.length === 0 && !git.loading
      ? h("div", { class: "card" }, h("p", { text: "Working tree is clean. Changes made by the agent will appear here." }))
      : git.status.map((entry) =>
          h(
            "div",
            { class: "status-row" },
            h("span", { class: `status-badge ${entry.status}`, text: entry.status }),
            h("span", { class: "spacer", text: entry.file }),
            h("span", { class: "stat-add", text: `+${entry.additions ?? 0}` }),
            h("span", { class: "stat-del", text: `-${entry.deletions ?? 0}` }),
          ),
        ),
    git.diff.map((entry) =>
      h(
        "details",
        { class: "block", open: true },
        h(
          "summary",
          {},
          h("span", { text: entry.file }),
          h("span", { class: "stat-add", text: `+${entry.additions ?? 0}` }),
          h("span", { class: "stat-del", text: `-${entry.deletions ?? 0}` }),
        ),
        h("div", { class: "block-body" }, h("pre", { class: "code", text: entry.patch || "" })),
      ),
    ),
  )
}

// ─── rendering: providers ────────────────────────────────────────────────────

function renderProvidersTab() {
  const providers = state.providers
  return h(
    "div",
    { class: "providers-scroll" },
    h(
      "div",
      { class: "view-head" },
      h("div", {}, h("h2", { text: "Providers" }), h("p", { text: "Connect LLM providers to this workspace." })),
      h("div", { class: "spacer" }),
      h("button", { class: "btn btn-sm", type: "button", text: "Refresh", onclick: loadProviders }),
    ),
    state.providerError ? h("div", { class: "error-box", text: state.providerError }) : null,
    providers.length === 0 && !state.providersLoading
      ? h(
          "div",
          { class: "card" },
          h("p", { text: "No providers configured yet. Built-in models are always available. Add a provider to use OpenAI-compatible, Anthropic, Google, or other model catalogs." }),
          h(
            "button",
            {
              class: "btn btn-primary btn-sm",
              type: "button",
              text: "Add provider",
              onclick: () => {
                state.providerForm = { provider_id: "", name: "", package: "", settings: {}, models: {} }
                state.editingProviderId = "__new__"
                render()
              },
            },
          ),
        )
      : null,
    state.providersLoading ? h("div", { class: "muted", text: "Loading providers…" }) : null,
    providers.map((provider) => renderProviderRow(provider)),
    state.editingProviderId !== null ? renderProviderForm() : null,
  )
}

function renderProviderRow(provider) {
  const editing = state.editingProviderId === provider.provider_id
  const modelsCount = provider.models && typeof provider.models === "object" ? Object.keys(provider.models).length : 0
  const settings = provider.settings || {}
  return h(
    "div",
    { class: "provider-row" },
    h(
      "div",
      { class: "provider-main" },
      h("div", { class: "provider-name", text: provider.name || provider.provider_id }),
      h("div", { class: "provider-meta", text: `${provider.provider_id} · ${provider.package} · ${modelsCount} model${modelsCount === 1 ? "" : "s"}` }),
      h(
        "div",
        { class: "provider-actions" },
        h("button", {
          class: `btn btn-sm btn-ghost ${editing ? "btn-primary" : ""}`,
          type: "button",
          text: editing ? "Cancel" : "Edit",
          onclick: () => (editing ? cancelEditingProvider() : startEditingProvider(provider.provider_id)),
        }),
        h("button", {
          class: `btn btn-sm btn-ghost`,
          type: "button",
          text: provider.is_active ? "Disable" : "Enable",
          onclick: () => toggleProviderActive(provider),
        }),
        h("button", {
          class: "btn btn-sm btn-danger",
          type: "button",
          text: "Delete",
          onclick: () => deleteProvider(provider.provider_id),
        }),
      ),
    ),
    h(
      "div",
      { class: "provider-settings" },
      h("div", { class: "label", text: "Settings" }),
      h("pre", { class: "code", text: JSON.stringify(settings, null, 2) }),
    ),
  )
}

function renderProviderForm() {
  const editing = state.editingProviderId !== null && state.editingProviderId !== "__new__"
  return h(
    "div",
    { class: "card provider-form" },
    h(
      "div",
      { class: "view-head" },
      h("h2", { text: editing ? "Edit provider" : "Add provider" }),
      h("button", { class: "btn btn-sm btn-ghost", type: "button", text: "Cancel", onclick: cancelEditingProvider }),
    ),
    h(
      "form",
      {
        class: "provider-form-body",
        onsubmit: (e) => {
          e.preventDefault()
          if (editing) updateProvider(state.providerForm.provider_id)
          else createProvider()
        },
        novalidate: true,
      },
      h(
        "div",
        { class: "field" },
        h("label", { class: "label", for: "prv-id", text: "Provider ID" }),
        h("input", {
          class: "input",
          id: "prv-id",
          disabled: editing,
          placeholder: "e.g. myopenai",
          value: state.providerForm.provider_id,
          oninput: (e) => {
            state.providerForm.provider_id = e.target.value
          },
        }),
        editing ? h("div", { class: "muted", text: "Provider ID cannot be changed after creation." }) : null,
      ),
      h(
        "div",
        { class: "field" },
        h("label", { class: "label", for: "prv-name", text: "Name" }),
        h("input", {
          class: "input",
          id: "prv-name",
          placeholder: "e.g. My OpenAI",
          value: state.providerForm.name,
          oninput: (e) => {
            state.providerForm.name = e.target.value
          },
        }),
      ),
      h(
        "div",
        { class: "field" },
        h("label", { class: "label", for: "prv-package", text: "Package" }),
        h("input", {
          class: "input",
          id: "prv-package",
          placeholder: '@opencode/ai/providers/openai-compatible',
          value: state.providerForm.package,
          oninput: (e) => {
            state.providerForm.package = e.target.value
          },
        }),
        h("div", { class: "muted", text: 'Example: @opencode/ai/providers/openai-compatible' }),
      ),
      h(
        "div",
        { class: "field" },
        h("label", { class: "label", text: "Settings (JSON)" }),
        h("textarea", {
          class: "textarea",
          placeholder: '{"baseURL": "https://api.openai.com/v1", "apiKey": "sk-..."}',
          value: JSON.stringify(state.providerForm.settings, null, 2),
          oninput: (e) => {
            try {
              state.providerForm.settings = e.target.value ? JSON.parse(e.target.value) : {}
            } catch {
              // invalid JSON, keep previous
            }
          },
        }),
      ),
      h(
        "div",
        { class: "field" },
        h("label", { class: "label", text: "Models (JSON)" }),
        h("textarea", {
          class: "textarea",
          placeholder: '{"gpt-4": {"name": "GPT-4", "capabilities": {"tools": true, "input": ["text"], "output": ["text"], "temperature": true}}}',
          value: JSON.stringify(state.providerForm.models, null, 2),
          oninput: (e) => {
            try {
              state.providerForm.models = e.target.value ? JSON.parse(e.target.value) : {}
            } catch {
              // invalid JSON, keep previous
            }
          },
        }),
      ),
      h("div", { class: "muted", text: "API keys are encrypted at rest and masked in the UI. The secret is never logged." }),
      h(
        "div",
        {},
        h("button", {
          class: "btn btn-primary",
          type: "submit",
          text: editing ? "Update provider" : "Create provider",
        }),
      ),
    ),
  )
}

// ─── rendering: OpenCode capabilities ────────────────────────────────────────

function renderCapabilitiesTab() {
  return h(
    "div",
    { class: "capabilities-scroll" },
    h(
      "div",
      { class: "view-head" },
      h("div", {}, h("h2", { text: "Capabilities" }), h("p", { text: "OpenCode engine capabilities for this project." })),
      h("div", { class: "spacer" }),
      h("button", { class: "btn btn-sm", type: "button", text: "Refresh", onclick: loadCapabilities }),
    ),
    state.capabilitiesLoading ? h("div", { class: "muted", text: "Loading capabilities…" }) : null,
    h("h3", { text: "Agents" }),
    state.agents.length === 0
      ? h("div", { class: "muted", text: "No agents registered." })
      : h(
          "div",
          { class: "agent-list" },
          state.agents.map((agent) =>
            h(
              "div",
              { class: "status-row agent-row" },
              h("span", { class: "spacer", text: agent.name || agent.id }),
              h("span", { class: "faint", text: agent.mode || "" }),
              h("button", {
                class: "btn btn-sm btn-ghost",
                type: "button",
                text: "Use",
                onclick: () => switchAgent(agent.id),
              }),
            ),
          ),
        ),
    h("h3", { text: "Commands" }),
    state.commands.length === 0
      ? h("div", { class: "muted", text: "No commands registered." })
      : h(
          "div",
          { class: "command-list" },
          state.commands.map((cmd) => h("div", { class: "status-row" }, h("span", { class: "spacer", text: cmd.name }))),
        ),
    h("h3", { text: "Skills" }),
    state.skills.length === 0
      ? h("div", { class: "muted", text: "No skills registered." })
      : h(
          "div",
          { class: "skill-list" },
          state.skills.map((skill) => h("div", { class: "status-row" }, h("span", { class: "spacer", text: skill.id }))),
        ),
    h("h3", { text: "MCP Servers" }),
    Object.keys(state.mcpServers).length === 0
      ? h("div", { class: "muted", text: "No MCP servers configured." })
      : h(
          "div",
          { class: "mcp-list" },
          Object.entries(state.mcpServers).map(([name, server]) =>
            h("div", { class: "status-row" }, h("span", { class: "spacer", text: name })),
          ),
        ),
    h("h3", { text: "Engine Config" }),
    state.engineConfig && Object.keys(state.engineConfig).length > 0
      ? h("pre", { class: "code", text: JSON.stringify(state.engineConfig, null, 2) })
      : h("div", { class: "muted", text: "No engine config." }),
  )
}

// ─── rendering: panels ───────────────────────────────────────────────────────

function renderKeyRow(key) {
  const id = key.id || key.key_id || key.api_key_id || ""
  const name = key.name || key.service_account_name || id
  const metaParts = [id]
  if (key.prefix) metaParts.push(key.prefix)
  if (key.created_at) metaParts.push(`created ${fmtTime(new Date(key.created_at).getTime())}`)
  if (key.expires_at) metaParts.push(`expires ${new Date(key.expires_at).toLocaleDateString()}`)
  if (key.revoked_at) metaParts.push("revoked")
  return h(
    "div",
    { class: "key-row" },
    h(
      "div",
      { class: "key-main" },
      h("div", { class: "key-name", text: name }),
      h("div", { class: "key-meta", text: metaParts.filter(Boolean).join(" · ") }),
    ),
    id
      ? h("button", {
          class: "btn btn-sm btn-danger",
          type: "button",
          text: "Revoke",
          onclick: () => revokeKey(id),
        })
      : null,
  )
}

function renderKeysPanel() {
  const value = state.newKey && (state.newKey.value || state.newKey.api_key || state.newKey.key)
  return h(
    "div",
    {
      class: "overlay",
      onclick: (e) => {
        if (e.target === e.currentTarget) {
          state.panel = null
          render()
        }
      },
    },
    h(
      "div",
      { class: "modal", role: "dialog", "aria-label": "API keys" },
      h(
        "div",
        { class: "modal-head" },
        h("h2", { text: "API keys" }),
        h("button", {
          class: "btn btn-sm btn-ghost",
          type: "button",
          text: "Close",
          onclick: () => {
            state.panel = null
            render()
          },
        }),
      ),
      h(
        "div",
        { class: "modal-body" },
        h("div", {
          class: "muted",
          text: "Issue tenant-scoped keys for scripts, CI, or direct UMBA Account API access. Keys are stored and enforced by the UMBA Account backend; the secret value is shown only once.",
        }),
        state.keysError ? h("div", { class: "error-box", text: state.keysError }) : null,
        value
          ? h(
              "div",
              { class: "secret-box" },
              h("div", { class: "label", text: "New key — copy it now, it will not be shown again" }),
              h("div", { class: "secret-value", text: String(value) }),
              h("div", {}, h("button", {
                class: "btn btn-sm",
                type: "button",
                text: state.keyCopied ? "Copied" : "Copy",
                onclick: copySecret,
              })),
            )
          : null,
        h(
          "form",
          {
            class: "key-form",
            onsubmit: (e) => {
              e.preventDefault()
              createKey()
            },
          },
          h(
            "div",
            { class: "field" },
            h("label", { class: "label", for: "key-name", text: "Key name" }),
            h("input", {
              class: "input",
              id: "key-name",
              placeholder: "e.g. laptop-cli",
              value: state.keyName,
              oninput: (e) => {
                state.keyName = e.target.value
              },
            }),
          ),
          h("button", { class: "btn btn-primary", type: "submit", text: "Create key" }),
        ),
        state.keys === null
          ? h("div", { class: "muted", text: "Loading keys…" })
          : state.keys.length === 0
            ? h("div", { class: "muted", text: "No API keys yet." })
            : h("div", { style: null }, state.keys.map(renderKeyRow)),
      ),
    ),
  )
}

function renderAccountPanel() {
  const identity = state.me && state.me.identity
  const entitlements = state.me && state.me.entitlements
  return h(
    "div",
    {
      class: "overlay",
      onclick: (e) => {
        if (e.target === e.currentTarget) {
          state.panel = null
          render()
        }
      },
    },
    h(
      "div",
      { class: "modal", role: "dialog", "aria-label": "Account" },
      h(
        "div",
        { class: "modal-head" },
        h("h2", { text: "Account" }),
        h("button", {
          class: "btn btn-sm btn-ghost",
          type: "button",
          text: "Close",
          onclick: () => {
            state.panel = null
            render()
          },
        }),
      ),
      h(
        "div",
        { class: "modal-body" },
        h(
          "dl",
          { class: "kv" },
          h("dt", { text: "Tenant" }),
          h("dd", { text: identity ? identity.tenantId : "—" }),
          h("dt", { text: "User" }),
          h("dd", { text: identity ? identity.userId : "—" }),
        ),
        h("div", { class: "label", text: "Entitlements" }),
        entitlements
          ? h("pre", { class: "code", text: JSON.stringify(entitlements, null, 2) })
          : h("div", { class: "muted", text: "No billing entitlement record was returned for this tenant." }),
        h("div", { class: "label", text: "Authorized models" }),
        state.models.length === 0
          ? h("div", { class: "muted", text: "No models available." })
          : h(
              "div",
              {},
              state.models.map((m) =>
                h("div", { class: "status-row" }, h("span", { class: "spacer", text: m.display_name || m.id })),
              ),
            ),
        h(
          "div",
          {},
          h("button", { class: "btn btn-danger", type: "button", text: "Sign out", onclick: signOut }),
        ),
      ),
    ),
  )
}

// ─── rendering: root ─────────────────────────────────────────────────────────

function renderProjectArea() {
  if (!state.projectId) return renderWelcome()
  const project = activeProject()
  const tabs = [
    { id: "sessions", label: "Sessions" },
    { id: "files", label: "Files" },
    { id: "git", label: "Git" },
    { id: "providers", label: "Providers" },
    { id: "capabilities", label: "Capabilities" },
  ]
  return h(
    "div",
    { class: "main" },
    h(
      "div",
      { class: "tabs", role: "tablist" },
      h("span", { class: "chip", text: project ? project.name : "Project" }),
      h("span", { class: "spacer" }),
      tabs.map((tab) =>
        h("button", {
          class: `tab ${state.tab === tab.id ? "active" : ""}`,
          type: "button",
          role: "tab",
          "aria-selected": state.tab === tab.id ? "true" : "false",
          text: tab.label,
          onclick: () => setTab(tab.id),
        }),
      ),
    ),
    state.banner ? h("div", { class: "error-box", text: state.banner }) : null,
    state.tab === "sessions"
      ? renderSessionsTab()
      : state.tab === "files"
        ? renderFilesTab()
        : state.tab === "git"
          ? renderGitTab()
          : state.tab === "providers"
            ? renderProvidersTab()
            : renderCapabilitiesTab(),
  )
}

function render() {
  const active = document.activeElement
  const focusId = active && active.id ? active.id : null
  let caretStart = null
  let caretEnd = null
  if (focusId && typeof active.selectionStart === "number") {
    try {
      caretStart = active.selectionStart
      caretEnd = active.selectionEnd
    } catch {
      caretStart = null
    }
  }
  const previousMessages = document.getElementById("messages")
  const wasStuck =
    previousMessages === null ||
    previousMessages.scrollHeight - previousMessages.scrollTop - previousMessages.clientHeight < 140

  let content
  if (!state.authChecked) {
    content = h(
      "div",
      { class: "auth-shell" },
      h("div", { class: "auth-card" }, h("div", { class: "muted", text: "Loading UMBA CODE…" })),
    )
  } else if (!state.me) {
    content = renderAuth()
  } else {
    content = h(
      "div",
      { class: "app-shell" },
      renderTopbar(),
      h("div", { class: "app-body" }, renderSidebar(), renderProjectArea()),
      state.panel === "keys"
        ? renderKeysPanel()
        : state.panel === "account"
          ? renderAccountPanel()
          : null,
    )
  }
  app.replaceChildren(content)

  if (state.forceScroll) {
    state.forceScroll = false
    const box = document.getElementById("messages")
    if (box) box.scrollTop = box.scrollHeight
  } else if (wasStuck) {
    const box = document.getElementById("messages")
    if (box) box.scrollTop = box.scrollHeight
  }

  if (focusId) {
    const next = document.getElementById(focusId)
    if (next && next.focus) {
      next.focus()
      if (caretStart !== null && typeof next.setSelectionRange === "function") {
        try {
          next.setSelectionRange(caretStart, caretEnd ?? caretStart)
        } catch {
          // not a text input
        }
      }
    }
  }
}

// ─── global listeners & polling ──────────────────────────────────────────────

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.panel) {
    state.panel = null
    render()
  }
})

let pollTick = 0
setInterval(() => {
  pollTick += 1
  if (!state.me || state.panel || !state.projectId) return
  if (state.tab === "sessions" && state.sessionId) pollActive()
  else if (state.tab === "sessions" && pollTick % 5 === 0) loadSessions(true)
}, 1100)

state.authChecked = false
render()
bootstrap()
