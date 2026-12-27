import { Link } from "../router"
import { Badge, Callout, CodeBlock, PageHero, SectionHeading } from "../components/ui"
import { Icon, type IconName } from "../components/Icon"
import { apiGroups, developerSamples, errorCodes } from "../data/developers"
import { REPO_URL } from "../data/site"

const authModels: { icon: IconName; title: string; who: string; detail: string; note: string }[] = [
  {
    icon: "globe",
    title: "Browser session cookie",
    who: "This website & gateway console",
    detail:
      "Same-origin UMBA Account session issued by BackAI Better Auth through the gateway's /api/auth/* proxy. Cookies are scoped to the public origin.",
    note: "Used for /api/auth/* and /api/umba/*.",
  },
  {
    icon: "lock",
    title: "Desktop bearer token",
    who: "UMBA CODE Desktop",
    detail:
      "Opaque umba_at_… access token obtained through the PKCE S256 system-browser handoff. If an Authorization header is present, it is validated strictly as a bearer token.",
    note: "Invalid bearer → 401 INVALID_TOKEN; never falls back to cookies.",
  },
  {
    icon: "key",
    title: "Tenant API key",
    who: "Direct BackAI API clients",
    detail:
      "Issued by BackAI and managed through /api/umba/keys with llm:read and llm:write scopes. The secret is returned once at creation and never listed again.",
    note: "Used for BackAI /api/v1/llm/* — not to call /api/umba/*.",
  },
  {
    icon: "shield",
    title: "Public health check",
    who: "Probes and uptime monitors",
    detail: "GET /api/umba/health needs no authentication and reports whether the gateway can reach BackAI.",
    note: "200 ok or 503 degraded.",
  },
]

export function DevelopersPage() {
  return (
    <>
      <PageHero
        eyebrow="Developers"
        title="Build on the UMBA Gateway"
        lead="A same-origin JSON API for workspaces, projects, sessions, files, Git, models, tenant API keys and encrypted workspace providers — plus the PKCE desktop-auth broker and BackAI LLM endpoints. Every endpoint documented here exists in the repository."
      >
        <Link className="btn btn-primary" to="/console">
          Open Developer Console <Icon name="arrow-right" size={16} />
        </Link>
        <Link className="btn btn-secondary" to="/docs/gateway-api">
          Gateway API guide
        </Link>
        <a className="btn btn-ghost" href={REPO_URL} target="_blank" rel="noopener noreferrer">
          GitHub repository <Icon name="external" size={16} />
        </a>
      </PageHero>

      <section className="section section-tight" id="authentication">
        <div className="container">
          <SectionHeading
            eyebrow="Authentication"
            title="Four callers, four credentials"
            lead="The gateway does not add CORS headers: browser requests must be same-origin, either served from the gateway origin or proxied under the website origin by the optional Node server."
          />
          <div className="auth-grid">
            {authModels.map((model) => (
              <article className="auth-card" key={model.title}>
                <div className="feature-head">
                  <span className="feature-icon">
                    <Icon name={model.icon} size={20} />
                  </span>
                  <Badge tone="outline">{model.who}</Badge>
                </div>
                <h3>{model.title}</h3>
                <p>{model.detail}</p>
                <p className="auth-note">{model.note}</p>
              </article>
            ))}
          </div>

          <Callout tone="important" title="Response conventions">
            <p>
              JSON responses use <code className="inline-code">cache-control: no-store</code>, <code className="inline-code">pragma: no-store</code> and{" "}
              <code className="inline-code">x-content-type-options: nosniff</code>. Errors share one envelope:{" "}
              <code className="inline-code">{"{ \"error\": { \"code\": string, \"message\": string } }"}</code>. Auth proxy requests are capped at 1 MiB
              and time out after 20 seconds.
            </p>
          </Callout>
        </div>
      </section>

      <section className="section section-alt" id="quickstart">
        <div className="container">
          <SectionHeading
            eyebrow="Samples"
            title="Real request shapes"
            lead="Copy-ready examples matching the gateway's actual routes and response handling. Replace placeholder IDs and URLs with your deployment values."
          />
          <div className="samples-grid">
            {developerSamples.map((sample) => (
              <div key={sample.id} id={`sample-${sample.id}`}>
                <CodeBlock code={sample.code} language={sample.language} label={sample.label} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="api-reference">
        <div className="container">
          <SectionHeading
            eyebrow="API Reference"
            title="UMBA Gateway & connected endpoints"
            lead="Paths under /api/umba/* are served by the gateway. BackAI endpoints are external to this website and available according to your deployment."
          />

          <nav className="api-index" aria-label="API groups">
            {apiGroups.map((group) => (
              <a key={group.id} href={`#api-${group.id}`}>
                {group.title}
              </a>
            ))}
            <a href="#errors">Error codes</a>
            <a href="#limits">Limits &amp; not present</a>
          </nav>

          <div className="api-groups">
            {apiGroups.map((group) => (
              <section className="api-group" id={`api-${group.id}`} key={group.id}>
                <div className="api-group-head">
                  <h3>{group.title}</h3>
                  <Badge tone="neutral">
                    {group.endpoints.length} {group.endpoints.length === 1 ? "endpoint" : "endpoints"}
                  </Badge>
                </div>
                <p className="api-group-desc">{group.description}</p>
                <div className="api-endpoints">
                  {group.endpoints.map((endpoint) => (
                    <article className="endpoint-card" key={`${endpoint.method}-${endpoint.path}`}>
                      <div className="endpoint-line">
                        <span className={`method-badge method-${endpoint.method.toLowerCase()}`}>{endpoint.method}</span>
                        <code className="endpoint-path">{endpoint.path}</code>
                      </div>
                      <p className="endpoint-summary">{endpoint.summary}</p>
                      <dl className="endpoint-meta">
                        <div>
                          <dt>Auth</dt>
                          <dd>{endpoint.auth}</dd>
                        </div>
                        {endpoint.request ? (
                          <div>
                            <dt>Request</dt>
                            <dd>
                              <code className="inline-code">{endpoint.request}</code>
                            </dd>
                          </div>
                        ) : null}
                        {endpoint.response ? (
                          <div>
                            <dt>Response</dt>
                            <dd>
                              <code className="inline-code">{endpoint.response}</code>
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-alt" id="errors">
        <div className="container">
          <SectionHeading eyebrow="Errors" title="Error envelope codes" lead="Every gateway error uses HTTP status codes plus one of these machine-readable error codes." />
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Typical status</th>
                  <th scope="col">Meaning</th>
                </tr>
              </thead>
              <tbody>
                {errorCodes.map((row) => (
                  <tr key={row.code}>
                    <td>
                      <code className="inline-code">{row.code}</code>
                    </td>
                    <td>{row.status}</td>
                    <td>{row.meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section" id="limits">
        <div className="container">
          <div className="split">
            <div>
              <SectionHeading eyebrow="Limits & boundaries" title="What the API deliberately does not do" />
              <ul className="check-list">
                <li>
                  <Icon name="alert" size={15} /> No organization, team, member or RBAC endpoints exist in the gateway — tenancy is the UMBA Account
                  tenant.
                </li>
                <li>
                  <Icon name="alert" size={15} /> Organization, team, member and RBAC endpoints do not exist in the gateway — tenancy is the UMBA Account
                  tenant. <code className="inline-code">GET /api/umba/usage</code> exists, but this website console does not render it yet.
                </li>
                <li>
                  <Icon name="alert" size={15} /> No project deletion, rename or member-sharing endpoint exists.
                </li>
                <li>
                  <Icon name="alert" size={15} /> No CORS headers are emitted. Process-local fixed-window rate limits protect desktop-auth (240/min),
                  /api/auth/* (120/min) and /api/umba/* (600/min plus per-tenant) with Retry-After headers; single instance only, not a distributed limiter
                  or WAF.
                </li>
                <li>
                  <Icon name="alert" size={15} /> Cookie-authenticated mutations require exact same-origin Origin headers and bearer tokens never fall
                  back to cookies. There is no per-session CSRF token and no independent penetration test. Local JSONL audit logging (mode 0600),
                  /healthz, /readyz and token-gated /metrics exist; log/metric shipping, tracing and alerting are not configured.
                </li>
              </ul>
              <div className="inline-actions">
                <Link className="btn btn-secondary" to="/docs/gateway-api">
                  Gateway API documentation <Icon name="arrow-right" size={15} />
                </Link>
                <Link className="btn btn-ghost" to="/docs/desktop-auth">
                  Desktop auth flow
                </Link>
              </div>
            </div>
            <div className="limits-panel panel">
              <h3>Request limits</h3>
              <dl className="spec-list">
                <div>
                  <dt>Default JSON body</dt>
                  <dd>1 MiB</dd>
                </div>
                <div>
                  <dt>Session prompt body</dt>
                  <dd>4 MiB</dd>
                </div>
                <div>
                  <dt>Prompt text</dt>
                  <dd>100,000 characters by default</dd>
                </div>
                <div>
                  <dt>File preview</dt>
                  <dd>2 MiB UTF-8 text</dd>
                </div>
                <div>
                  <dt>Auth proxy</dt>
                  <dd>1 MiB body · 20 s timeout</dd>
                </div>
                <div>
                  <dt>Desktop auth public routes</dt>
                  <dd>240 requests / 60 s per client key, per instance</dd>
                </div>
                <div>
                  <dt>Workspace provider models</dt>
                  <dd>Up to 500 entries per provider</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
