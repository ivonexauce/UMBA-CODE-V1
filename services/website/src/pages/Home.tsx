import { Link } from "../router"
import { directoryEntries, modelCategories, categoryById, directoryVerifiedLabel } from "../data/models"
import { docs, docsUpdatedLabel } from "../data/docs"
import { RELEASES_URL, REPO_URL, ISSUES_URL, OPENCODE_URL, BACKAI_URL, SITE_DESCRIPTION } from "../data/site"
import { Badge, ArrowLink, SectionHeading } from "../components/ui"
import { Icon, type IconName } from "../components/Icon"

const features: { icon: IconName; title: string; status: string; statusTone: "green" | "gold" | "neutral"; body: string; href: string; linkLabel: string }[] = [
  {
    icon: "desktop",
    title: "Desktop-first workspace",
    status: "Verified preview",
    statusTone: "gold",
    body: "Native Rune desktop app built from OpenCode Desktop and minimally rebranded with sessions, agents, tools, editor, terminal and settings preserved.",
    href: "/docs/desktop-app",
    linkLabel: "Explore the desktop app",
  },
  {
    icon: "spark",
    title: "Agentic sessions & tools",
    status: "In repository",
    statusTone: "green",
    body: "Streaming assistant output, tool calls, diffs and permission routes through the workspace engine. Review the observed shell-tool behaviour before use.",
    href: "/docs/sessions-agents",
    linkLabel: "How sessions work",
  },
  {
    icon: "terminal",
    title: "CLI & terminal workspace",
    status: "In repository",
    statusTone: "green",
    body: "The rebranded umba CLI and TUI come from the OpenCode v2.6.1 engine, with a standalone binary build for the current host.",
    href: "/docs/cli",
    linkLabel: "CLI and TUI guide",
  },
  {
    icon: "provider",
    title: "BYOK workspace providers",
    status: "Encrypted at rest",
    statusTone: "green",
    body: "Add OpenAI-compatible providers per workspace. Credentials are encrypted with AES-256-GCM and masked as ***last4 in gateway responses.",
    href: "/docs/providers-byok",
    linkLabel: "Configure providers",
  },
  {
    icon: "console",
    title: "Self-hosted gateway & console",
    status: "In repository",
    statusTone: "green",
    body: "A Bun control plane for tenants, workspaces, projects, sessions, files, Git, model authorization and tenant API keys — plus a developer console on this site.",
    href: "/developers",
    linkLabel: "Gateway API reference",
  },
  {
    icon: "shield",
    title: "Privacy-respecting by default",
    status: "No tracking",
    statusTone: "green",
    body: "This website loads no analytics, advertising pixels, external fonts or third-party scripts, and never stores credentials or API keys in browser storage.",
    href: "/docs/security-privacy",
    linkLabel: "Security and privacy",
  },
]

const screenshots: { src: string; alt: string; title: string; caption: string; width: number; height: number }[] = [
  {
    src: "/assets/screenshots/desktop-session.webp",
    alt: "UMBA CODE Desktop showing an engineering session",
    title: "Session workspace",
    caption: "Engineering session view in the native desktop app.",
    width: 1600,
    height: 1000,
  },
  {
    src: "/assets/screenshots/desktop-streaming.webp",
    alt: "UMBA CODE Desktop showing streaming assistant output",
    title: "Streaming responses",
    caption: "Assistant output streaming inside a session.",
    width: 1600,
    height: 1000,
  },
  {
    src: "/assets/screenshots/desktop-settings.webp",
    alt: "UMBA CODE Desktop settings screen",
    title: "Desktop settings",
    caption: "Settings area with account and tool configuration surfaces.",
    width: 1400,
    height: 875,
  },
  {
    src: "/assets/screenshots/desktop-account.webp",
    alt: "UMBA Account panel inside UMBA CODE Desktop settings",
    title: "UMBA Account entry",
    caption: "Settings › UMBA Account surface for browser-handoff sign-in.",
    width: 1400,
    height: 897,
  },
  {
    src: "/assets/screenshots/console-signin.webp",
    alt: "Gateway web console sign-in screen",
    title: "Retained web console",
    caption: "Sign-in screen of the self-hosted gateway console.",
    width: 1200,
    height: 900,
  },
]

export function HomePage() {
  const releaseCount = "0"
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow eyebrow-on-dark">Open-source · Desktop-first · Bring your own key</p>
            <h1>Build Anything. Think Beyond Code.</h1>
            <p className="hero-lead">{SITE_DESCRIPTION}</p>
            <div className="hero-actions">
              <Link className="btn btn-primary btn-lg" to="/download">
                Download UMBA CODE <Icon name="download" size={18} />
              </Link>
              <Link className="btn btn-outline-light btn-lg" to="/docs">
                Explore Documentation <Icon name="arrow-right" size={18} />
              </Link>
              <Link className="btn btn-ghost-light btn-lg" to="/account">
                Get Started Free
              </Link>
            </div>
            <ul className="hero-facts" aria-label="Product facts">
              <li>
                <Icon name="check" size={15} /> MIT licensed source
              </li>
              <li>
                <Icon name="check" size={15} /> No analytics or third-party scripts
              </li>
              <li>
                <Icon name="check" size={15} /> Free UMBA Account, no card
              </li>
            </ul>
            <p className="hero-footnote">
              V1 is a development preview. No public installers are published yet — <Link to="/download">check the Download Centre</Link>. UMBA
              Account is identity and workspace access, not third-party AI credits.
            </p>
          </div>

          <div className="hero-visual">
            <div className="window-frame">
              <div className="window-bar" aria-hidden="true">
                <span className="window-dot" />
                <span className="window-dot" />
                <span className="window-dot" />
                <span className="window-title">UMBA CODE Desktop — workspace</span>
              </div>
              <img
                src="/assets/screenshots/desktop-home.webp"
                alt="UMBA CODE Desktop application workspace showing navigation, session and editor panels"
                width={1600}
                height={1000}
                fetchPriority="high"
              />
            </div>
            <p className="hero-caption">
              Verified macOS arm64 desktop build — real render from the repository's V1 UI evidence. Not a signed installer.
            </p>
          </div>
        </div>
      </section>

      <section className="stat-band" aria-label="At a glance">
        <div className="container stat-grid">
          <div className="stat">
            <span className="stat-value">{docs.length}</span>
            <span className="stat-label">documentation sections covering implemented behaviour and limitations</span>
          </div>
          <div className="stat">
            <span className="stat-value">{directoryEntries.length}</span>
            <span className="stat-label">AI access options reviewed with official sources on {directoryVerifiedLabel}</span>
          </div>
          <div className="stat">
            <span className="stat-value">{releaseCount}</span>
            <span className="stat-label">public releases or tags published — installers appear here only when signed artifacts ship</span>
          </div>
          <div className="stat">
            <span className="stat-value">MIT</span>
            <span className="stat-label">open-source license preserving upstream OpenCode attribution</span>
          </div>
        </div>
      </section>

      <section className="section" id="features">
        <div className="container">
          <SectionHeading
            eyebrow="Product"
            title="A complete engineering workspace — with honest labels"
            lead="Everything below exists in the repository. Where verification stopped at a certain boundary, the card and the linked documentation say so."
          />
          <div className="feature-grid">
            {features.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <div className="feature-head">
                  <span className="feature-icon">
                    <Icon name={feature.icon} size={22} />
                  </span>
                  <Badge tone={feature.statusTone}>{feature.status}</Badge>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
                <ArrowLink to={feature.href}>{feature.linkLabel}</ArrowLink>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-alt" id="screenshots">
        <div className="container">
          <SectionHeading
            eyebrow="Real product screenshots"
            title="See the actual desktop app"
            lead="These are captured from the UMBA CODE Desktop verification build, not conceptual mockups. Signed installers and interactive QA on other operating systems remain release blockers."
          />
          <div className="screenshot-grid">
            {screenshots.map((shot) => (
              <figure className="shot-card" key={shot.src}>
                <div className="shot-frame">
                  <img src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} loading="lazy" decoding="async" />
                </div>
                <figcaption>
                  <strong>{shot.title}</strong>
                  <span>{shot.caption}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="grid-note">
            Need the account sign-in page too? <Link to="/account">Open UMBA Account</Link> or read the{" "}
            <Link to="/docs/desktop-app">desktop app documentation</Link>.
          </p>
        </div>
      </section>

      <section className="section" id="models">
        <div className="container">
          <div className="split">
            <div>
              <SectionHeading
                eyebrow="Models & free AI"
                title="Bring your own key. Know what is actually free."
                lead="UMBA CODE never bundles or invents third-party AI quotas. The Models directory is a dated editorial review of official provider documentation — free hosted inference, limited free tiers, trial credits and paid APIs are kept strictly separate."
              />
              <div className="inline-actions">
                <Link className="btn btn-primary" to="/models">
                  Browse AI Models Directory <Icon name="arrow-right" size={16} />
                </Link>
                <Link className="btn btn-secondary" to="/free-ai">
                  Read the Free AI &amp; BYOK guide
                </Link>
              </div>
            </div>
            <div className="category-panel">
              <p className="category-panel-head">Directory categories · verified {directoryVerifiedLabel}</p>
              <ul className="category-list">
                {modelCategories.map((category) => (
                  <li key={category.id}>
                    <Link to="/models" className="category-row">
                      <span>
                        <strong>{category.label}</strong>
                        <small>{category.description}</small>
                      </span>
                      <span className="category-count">
                        {directoryEntries.filter((entry) => entry.category === category.id).length}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="small-note">
                Example: {directoryEntries[1] ? `${directoryEntries[1].provider} — ${categoryById(directoryEntries[1].category).shortLabel}` : "see the directory"}.
                GitHub Models was retired on 30 July 2026 and is not listed as free.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-alt" id="extension">
        <div className="container">
          <div className="split split-center">
            <div>
              <SectionHeading
                eyebrow="Browser extension"
                title="No extension is shipping yet — and this page will not pretend otherwise"
                lead="This branch contains no Chrome extension or Browser Bridge package, and nothing is published on the Chrome Web Store by this project. The desktop app does preserve OpenCode Desktop's built-in in-app browser tooling, which is not a browser extension."
              />
              <div className="inline-actions">
                <Link className="btn btn-secondary" to="/docs/browser-extension">
                  Read the extension status <Icon name="arrow-right" size={16} />
                </Link>
                <Link className="btn btn-ghost" to="/download#browser-extension">
                  Download Centre status
                </Link>
              </div>
            </div>
            <aside className="unavailable-card" aria-label="Browser extension availability">
              <div className="unavailable-head">
                <span className="feature-icon">
                  <Icon name="globe" size={22} />
                </span>
                <Badge tone="neutral">Unavailable in this branch</Badge>
              </div>
              <h3>UMBA CODE Browser Extension</h3>
              <ul className="check-list">
                <li>
                  <Icon name="close" size={15} /> No Chrome extension package in this repository branch
                </li>
                <li>
                  <Icon name="close" size={15} /> No Browser Bridge protocol or host package
                </li>
                <li>
                  <Icon name="check" size={15} /> Desktop in-app browser panel is preserved as a desktop feature
                </li>
              </ul>
              <p className="small-note">Any third-party page offering an “UMBA Browser Extension” download right now is not from this project.</p>
            </aside>
          </div>
        </div>
      </section>

      <section className="section" id="ecosystem">
        <div className="container">
          <SectionHeading
            eyebrow="Developer ecosystem"
            title="From desktop workspace to self-hosted control plane"
            lead="UMBA CODE is more than a chat window: a native desktop app, terminal workspace, gateway API, console, provider management and open-source foundations working together."
          />
          <div className="ecosystem-grid">
            <Link to="/docs/desktop-app" className="ecosystem-card">
              <Icon name="desktop" size={22} />
              <h3>Desktop app</h3>
              <p>Rune native client and WebGPU workspace with UMBA Account and optional Docker/Kubernetes lifecycle plugins.</p>
              <span className="card-link">Documentation <Icon name="arrow-right" size={14} /></span>
            </Link>
            <Link to="/docs/cli" className="ecosystem-card">
              <Icon name="terminal" size={22} />
              <h3>Engine, CLI &amp; TUI</h3>
              <p>OpenCode v2.6.1 engine minimally rebranded — command name umba, standalone builds for the current host.</p>
              <span className="card-link">CLI guide <Icon name="arrow-right" size={14} /></span>
            </Link>
            <Link to="/developers" className="ecosystem-card">
              <Icon name="code" size={22} />
              <h3>Gateway HTTP API</h3>
              <p>Same-origin JSON control plane for workspaces, projects, sessions, files, Git, models, keys and providers.</p>
              <span className="card-link">API reference <Icon name="arrow-right" size={14} /></span>
            </Link>
            <Link to="/console" className="ecosystem-card">
              <Icon name="console" size={22} />
              <h3>Developer console</h3>
              <p>Account overview, projects, API keys with one-time secrets, encrypted workspace providers and honest empty states.</p>
              <span className="card-link">Open console <Icon name="arrow-right" size={14} /></span>
            </Link>
            <Link to="/docs/console" className="ecosystem-card">
              <Icon name="docs" size={22} />
              <h3>Retained web console</h3>
              <p>Self-hosted console served by the gateway for sessions, streaming messages, files, Git and capabilities.</p>
              <span className="card-link">Compare consoles <Icon name="arrow-right" size={14} /></span>
            </Link>
            <a href={BACKAI_URL} target="_blank" rel="noopener noreferrer" className="ecosystem-card">
              <Icon name="shield" size={22} />
              <h3>BackAI foundation</h3>
              <p>External Apache-2.0 backend for accounts, tenants, API keys, model catalog and entitlements. Beta/pre-alpha.</p>
              <span className="card-link">View on GitHub <Icon name="external" size={14} /></span>
            </a>
          </div>
        </div>
      </section>

      <section className="section section-dark" id="security">
        <div className="container">
          <div className="split split-center">
            <div>
              <p className="eyebrow eyebrow-on-dark">Security &amp; privacy</p>
              <h2>Built to fail closed — and honest about the gaps</h2>
              <p className="lead-on-dark">
                Controls in the codebase are verified by repository tests and evidence. Open risks are listed right next to them instead of hidden in a
                footnote.
              </p>
              <ul className="dark-list">
                <li>
                  <Icon name="shield" size={18} />
                  <span>
                    <strong>Secrets encrypted at rest.</strong> Workspace provider settings use AES-256-GCM with per-record HKDF-SHA256 keys and masked
                    API responses.
                  </span>
                </li>
                <li>
                  <Icon name="lock" size={18} />
                  <span>
                    <strong>Strict desktop auth.</strong> PKCE S256, one-time codes, hashed tokens, refresh rotation with reuse detection and no cookie
                    fallback on invalid bearer tokens.
                  </span>
                </li>
                <li>
                  <Icon name="globe" size={18} />
                  <span>
                    <strong>Nothing to track you here.</strong> No analytics, no third-party fonts or scripts, no credential persistence in web storage,
                    and a strict Content-Security-Policy.
                  </span>
                </li>
              </ul>
              <div className="inline-actions">
                <Link className="btn btn-outline-light" to="/docs/security-privacy">
                  Read security &amp; privacy <Icon name="arrow-right" size={16} />
                </Link>
                <Link className="btn btn-ghost-light" to="/legal/privacy">
                  Website privacy policy
                </Link>
              </div>
            </div>
            <aside className="risk-card">
              <h3>Known open risks (Phase 2)</h3>
              <ul>
                <li>No per-session CSRF token on cookie-authenticated gateway API routes; exact Origin enforcement is tested, but no independent penetration test has been performed.</li>
                <li>Default agent permissions require approval for shell and external_directory; explicit user overrides and native OS prompts were not exercised end-to-end.</li>
                <li>Workspace engine keys/passwords and provider secrets are encrypted at rest; key rotation is manual and backups deliberately exclude the key file.</li>
                <li>TLS termination, deployed backups/restore drills, WAF and monitoring are not executed in production yet; no production gateway is deployed.</li>
              </ul>
              <ArrowLink to="/docs/security-privacy" className="text-link text-link-on-dark">
                Full risk list
              </ArrowLink>
            </aside>
          </div>
        </div>
      </section>

      <section className="section section-alt" id="open-source">
        <div className="container">
          <SectionHeading
            eyebrow="Open source &amp; community"
            title="Source in the open. Releases when they are real."
            lead="UMBA CODE is an independent distribution maintained in public. Attribution to upstream OpenCode is preserved in the LICENSE and NOTICE."
          />
          <div className="cards-3">
            <article className="info-card">
              <Icon name="code" size={22} />
              <h3>MIT licensed</h3>
              <p>The source is available under the MIT License. Fork it, evaluate it, self-host it, and keep the upstream notice intact.</p>
              <ArrowLink to="/legal/licenses">Read licenses and attribution</ArrowLink>
            </article>
            <article className="info-card">
              <Icon name="github" size={22} />
              <h3>GitHub repository</h3>
              <p>Code, issues and release publication live in one public repository. No release artifacts exist until maintainers publish them there.</p>
              <ul className="link-list">
                <li>
                  <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                    ivonexauce/UMBA-CODE-V1 <Icon name="external" size={13} />
                  </a>
                </li>
                <li>
                  <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                    GitHub Releases <Icon name="external" size={13} />
                  </a>
                </li>
                <li>
                  <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
                    Issues and feedback <Icon name="external" size={13} />
                  </a>
                </li>
              </ul>
            </article>
            <article className="info-card">
              <Icon name="check" size={22} />
              <h3>Upstream attribution</h3>
              <p>
                Built on{" "}
                <a href={OPENCODE_URL} target="_blank" rel="noopener noreferrer">
                  OpenCode
                </a>{" "}
                and integrated with the open-source{" "}
                <a href={BACKAI_URL} target="_blank" rel="noopener noreferrer">
                  BackAI
                </a>{" "}
                foundation. UMBA CODE is not affiliated with or endorsed by the OpenCode team.
              </p>
              <ArrowLink to="/about">About UMBA CODE</ArrowLink>
            </article>
          </div>
          <div className="release-banner">
            <div>
              <Badge tone="gold">Release status</Badge>
              <h3>No public releases or tags yet</h3>
              <p>
                Signed installers, checksums and a UMBA-owned update feed are not published. The Download Centre reads GitHub Releases live and will list
                artifacts only after they exist. Documentation updated {docsUpdatedLabel}.
              </p>
            </div>
            <div className="release-banner-actions">
              <Link className="btn btn-primary" to="/download">
                Open Download Centre
              </Link>
              <Link className="btn btn-secondary" to="/docs/limitations">
                Known limitations
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="cta-band">
        <div className="container cta-grid">
          <div>
            <p className="eyebrow eyebrow-on-dark">Start here</p>
            <h2>Read the docs. Build from source. Bring your own key.</h2>
            <p>Everything on this site maps to real repository behaviour. If a feature or installer is not ready, the page tells you before you click.</p>
          </div>
          <div className="cta-actions">
            <Link className="btn btn-primary btn-lg" to="/download">
              Download Centre <Icon name="download" size={18} />
            </Link>
            <Link className="btn btn-outline-light btn-lg" to="/docs/getting-started">
              Getting started
            </Link>
            <Link className="btn btn-ghost-light btn-lg" to="/developers">
              Developer API
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
