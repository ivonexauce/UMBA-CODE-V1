import { Link } from "../router"
import { Badge, Callout, PageHero, SectionHeading } from "../components/ui"
import { Icon } from "../components/Icon"
import { ISSUES_URL, REPO_URL, COMPANY_URL, OPENCODE_URL, BACKAI_URL, SITE_UPDATED_LABEL } from "../data/site"

export function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="An open-source engineering workspace from UMBA Consulting Engineers"
        lead="UMBA CODE integrates the OpenCode desktop and engine with the open-source BackAI foundation under the UMBA CODE identity. It is an independent distribution — not affiliated with or endorsed by the OpenCode team."
      >
        <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noopener noreferrer">
          View repository <Icon name="external" size={16} />
        </a>
        <Link className="btn btn-secondary" to="/docs/introduction">
          Read the introduction
        </Link>
      </PageHero>

      <section className="section section-tight">
        <div className="container">
          <div className="about-grid">
            <article className="panel">
              <h2>What UMBA CODE is</h2>
              <p>
                UMBA CODE is a desktop-first AI-powered engineering workspace. The primary interface is a native Rune desktop app built from the upstream
                OpenCode Desktop (v2.6.1 engine) and minimally rebranded with the UMBA navy, cream and gold identity. Sessions, agents, tools, terminal,
                editor and settings are preserved.
              </p>
              <p>
                Behind the desktop app is a self-hosted Bun gateway that verifies identity against BackAI, enforces tenant/workspace/project/session
                ownership, authorises models, manages encrypted workspace providers and serves a retained web console. UMBA Account sign-up and sign-in
                use the connected BackAI customer-app's Better Auth email/password flow.
              </p>
              <p>
                UMBA CODE is maintained by UMBA Consulting Engineers. The public repository is{" "}
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                  ivonexauce/UMBA-CODE-V1
                </a>
                .
              </p>
            </article>

            <article className="panel">
              <h2>What is verified — and what is not</h2>
              <ul className="check-list">
                <li>
                  <Icon name="check" size={15} /> Gateway tests cover provider encryption/masking, shell and external-directory default approvals,
                  exact-Origin CSRF enforcement, PKCE desktop-auth, encrypted workspace credentials, rate limits, audit redaction, metrics and
                  backup/restore; a local live auth flow was exercised with a mock LLM.
                </li>
                <li>
                  <Icon name="check" size={15} /> Desktop app compiled and rendered offscreen on macOS arm64; Rune desktop evidence screenshots are shown
                  on this site.
                </li>
                <li>
                  <Icon name="alert" size={15} /> No production-signed installers, update feed, interactive OS credential-store dialogs or deployed
                  production BackAI/gateway origin were verified; no independent penetration test has been performed.
                </li>
                <li>
                  <Icon name="alert" size={15} /> BackAI is Beta/pre-alpha. Full-stack production deployment, TLS, backups, real third-party provider
                  keys and paid billing were not executed.
                </li>
              </ul>
              <Link to="/docs/limitations" className="text-link">
                Full limitations list <Icon name="arrow-right" size={14} />
              </Link>
            </article>
          </div>

          <div className="cards-3 about-cards">
            <article className="info-card">
              <Icon name="shield" size={22} />
              <h3>Upstream attribution</h3>
              <p>
                Built on{" "}
                <a href={OPENCODE_URL} target="_blank" rel="noopener noreferrer">
                  OpenCode
                </a>{" "}
                (MIT, © 2025 opencode) and integrated with{" "}
                <a href={BACKAI_URL} target="_blank" rel="noopener noreferrer">
                  BackAI
                </a>{" "}
                (Apache-2.0, fetched separately at a pinned commit). The repository's LICENSE and NOTICE preserve attribution.
              </p>
              <Link to="/legal/licenses" className="text-link">
                Licenses and notices <Icon name="arrow-right" size={14} />
              </Link>
            </article>
            <article className="info-card">
              <Icon name="spark" size={22} />
              <h3>Brand identity</h3>
              <p>
                The UMBA lion mark supplied by UMBA Consulting Engineers is recolored for UMBA CODE using the Phase 2 palette: navy #14243A, cream
                #F7F5F0, gold #B49A63, blue #245B8F and deep gold #7D6938.
              </p>
            </article>
            <article className="info-card">
              <Icon name="globe" size={22} />
              <h3>This website</h3>
              <p>
                A static-first Vite and React site with prerendered routes, strict Content-Security-Policy and no analytics, third-party fonts or
                credential storage. It connects to real same-origin gateway APIs when you sign in.
              </p>
              <Link to="/legal/privacy" className="text-link">
                Privacy policy <Icon name="arrow-right" size={14} />
              </Link>
            </article>
          </div>

          <section className="panel contact-panel" id="contact" aria-labelledby="contact-title">
            <h2 id="contact-title">Contact</h2>
            <p>
              We do not publish an invented support inbox or contact form. Use the public channels below; never include passwords, API keys, tokens or
              personal data in a public issue.
            </p>
            <div className="contact-grid">
              <div>
                <h3>Bugs, feature requests &amp; security reports</h3>
                <p>
                  Open an issue on the GitHub repository. For suspected vulnerabilities, keep exploit details and secrets out of public issues and contact
                  the maintainers privately through the repository profile.
                </p>
                <a className="btn btn-secondary" href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
                  GitHub Issues <Icon name="external" size={15} />
                </a>
              </div>
              <div>
                <h3>UMBA Consulting Engineers</h3>
                <p>
                  For company and engineering enquiries, visit the UMBA Consulting Engineers website. This site links only to the company's official
                  homepage and the public repository.
                </p>
                <a className="btn btn-secondary" href={COMPANY_URL} target="_blank" rel="noopener noreferrer">
                  umbaconsulting.com <Icon name="external" size={15} />
                </a>
              </div>
            </div>
          </section>
        </div>
      </section>
    </>
  )
}

const MIT_LICENSE = `MIT License

Copyright (c) 2026 ivonexauce (UMBA CODE)
Copyright (c) 2025 opencode

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

export function PrivacyPage() {
  return (
    <>
      <PageHero
        eyebrow={`Privacy Policy · Last updated ${SITE_UPDATED_LABEL}`}
        title="Privacy Policy"
        lead="This policy describes what the website's code actually does with data. It is written to match the implementation — not generic boilerplate — and should be reviewed by the operator before a production launch."
      />
      <section className="section section-tight">
        <div className="container legal-layout">
          <article className="prose legal-prose">
            <Callout tone="note" title="Short version">
              <p>
                The website sets no analytics, advertising or tracking cookies, loads no third-party scripts or fonts, and does not store credentials or
                API keys in localStorage, sessionStorage or cookies. When you choose to sign in or use the developer console, data goes only to the
                same-origin UMBA Gateway and the connected BackAI backend for that deployment.
              </p>
            </Callout>

            <h2 id="website-data">1. Data processed by simply browsing</h2>
            <p>
              Pages on this website are static files. The website's client code does not load analytics, session recording, heatmaps, advertising pixels,
              social embeds, third-party fonts or external scripts, and it does not write to <code className="inline-code">localStorage</code>,{" "}
              <code className="inline-code">sessionStorage</code> or <code className="inline-code">document.cookie</code>.
            </p>
            <ul>
              <li>
                <strong>Hosting provider request logs.</strong> The hosting provider serving <code className="inline-code">code.umbaconsulting.com</code>{" "}
                (currently Hostinger, per repository deployment documentation) may process standard web request metadata such as IP address, user agent,
                requested URL, referrer and timestamp for delivery, security and logging. The website itself has no analytics access to that data.
              </li>
              <li>
                <strong>GitHub Releases request.</strong> On the Download Centre page, your browser directly requests public release metadata from{" "}
                <code className="inline-code">api.github.com</code>. GitHub receives your request metadata under GitHub's own privacy statement. This
                website does not proxy or store that request.
              </li>
              <li>
                <strong>External links.</strong> Following a link to GitHub, UMBA Consulting Engineers' website or an AI provider's official documentation
                takes you to a third-party site governed by that site's own policies.
              </li>
            </ul>

            <h2 id="account-console">2. UMBA Account and Developer Console</h2>
            <p>
              The <Link to="/account">UMBA Account</Link> and <Link to="/console">Developer Console</Link> pages only contact same-origin endpoints under{" "}
              <code className="inline-code">/api/auth/*</code> and <code className="inline-code">/api/umba/*</code>. If no same-origin UMBA Gateway is
              connected, those endpoints return an error or HTML and the pages show an explicit backend-unavailable state; they do not simulate success
              or send data elsewhere.
            </p>
            <ul>
              <li>
                <strong>Account credentials.</strong> If you sign in or create an account, the email, password and (for sign-up) name you enter are sent
                in the request body to <code className="inline-code">/api/auth/sign-in/email</code> or <code className="inline-code">/api/auth/sign-up/email</code>{" "}
                so the deployment's BackAI Better Auth backend can authenticate you. The website does not persist those fields in browser storage.
              </li>
              <li>
                <strong>Session cookie.</strong> A successful account sign-in causes the backend to set a same-origin session cookie. Your browser sends it
                on subsequent requests. The website's JavaScript never reads or writes that cookie; it relies on the browser's same-origin credentials.
              </li>
              <li>
                <strong>Gateway data.</strong> When you use the console, requests you submit (workspace and project names, API key names, provider
                settings and model declarations) are sent to the connected UMBA Gateway. Provider settings containing secret-like keys are encrypted at
                rest by the gateway with AES-256-GCM and masked as <code className="inline-code">***last4</code> in responses.
              </li>
              <li>
                <strong>One-time API key secrets.</strong> A newly created tenant API key secret is held only in the page's temporary memory state so you
                can copy it. Dismissing or leaving the confirmation removes it from page state. It is never written to web storage, cookies or browser
                history. Data copied with the Copy button goes to your operating system clipboard.
              </li>
            </ul>

            <h2 id="storage">3. Browser storage and preferences</h2>
            <p>
              The website does not persist your theme choice or form inputs across reloads; theme selection and console forms live in memory for the
              current page view only. The optional light/dark theme reads your operating system's color-scheme preference through CSS/JavaScript media
              queries without storing it.
            </p>

            <h2 id="retention">4. Retention and your choices</h2>
            <ul>
              <li>Signing out calls <code className="inline-code">/api/auth/sign-out</code> to end the backend session.</li>
              <li>
                Refreshing or closing the page clears in-memory form inputs, provider JSON drafts and any undismissed one-time key secret (make sure you
                copy a new secret before leaving).
              </li>
              <li>
                Data stored by the gateway or BackAI backend (accounts, tenants, keys, provider settings and logs) is controlled by the operator of the
                deployment you use, not by this static website. Retention, backup and deletion practices depend on that deployment.
              </li>
            </ul>

            <h2 id="changes-contact">5. Changes and contact</h2>
            <p>
              This policy reflects the website implementation as of {SITE_UPDATED_LABEL}. Before production operation, the deploying organisation should
              adapt it with its legal identity, contact details, lawful basis and retention schedule. Questions about this repository can be raised via{" "}
              <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
                GitHub Issues
              </a>{" "}
              without including personal data or secrets.
            </p>
          </article>
        </div>
      </section>
    </>
  )
}

export function TermsPage() {
  return (
    <>
      <PageHero
        eyebrow={`Terms of Service · Last updated ${SITE_UPDATED_LABEL}`}
        title="Terms of Service"
        lead="These terms describe use of the UMBA CODE website and the published open-source project. They are technical terms for a development-preview project, not a substitute for legal review."
      />
      <section className="section section-tight">
        <div className="container legal-layout">
          <article className="prose legal-prose">
            <Callout tone="important" title="Production notice">
              <p>
                V1 is a development preview. No public installers are published yet, no paid services are sold on this website, and no service-level
                availability is promised. Operators should obtain legal review before a public production launch.
              </p>
            </Callout>

            <h2 id="acceptance">1. Using this website</h2>
            <p>
              By accessing <code className="inline-code">code.umbaconsulting.com</code>, you agree to use it lawfully and not to interfere with its
              operation, attempt to bypass authentication or access controls, probe the hosting infrastructure without authorisation, or submit malicious
              content through any form.
            </p>

            <h2 id="license">2. Open-source license</h2>
            <p>
              UMBA CODE source code in the public repository is licensed under the MIT License, which governs your rights to use, copy, modify and
              distribute the software. Where these website terms conflict with the MIT License for the source code, the license controls. See{" "}
              <Link to="/legal/licenses">Open-source licenses</Link>.
            </p>

            <h2 id="accounts">3. Accounts and third-party services</h2>
            <ul>
              <li>
                UMBA Account sign-up and sign-in are provided by the deployment's connected BackAI backend. Account availability, data handling and
                termination depend on that deployment's operator.
              </li>
              <li>
                UMBA Account is identity and workspace access only. It does not include third-party AI credits, model quotas, subscriptions or a
                guarantee that any provider is reachable.
              </li>
              <li>
                Third-party AI providers, GitHub, Hostinger and other linked services are governed solely by their own terms and privacy policies. UMBA
                CODE does not control their availability, pricing, quotas or data practices.
              </li>
            </ul>

            <h2 id="no-fees">4. Fees</h2>
            <p>
              This website does not sell subscriptions, AI credits or hosted plans and processes no payment information. Running open-source software
              yourself may incur costs with your own infrastructure and AI providers.
            </p>

            <h2 id="disclaimer">5. No warranty and limitation of liability</h2>
            <p>
              The website and documentation are provided “as is”, without warranties of any kind, express or implied, including accuracy, completeness,
              fitness for a particular purpose or non-infringement. To the maximum extent permitted by law, the maintainers and UMBA Consulting Engineers
              are not liable for indirect, incidental or consequential damages arising from use of the website, the software or third-party services.
              Nothing here overrides rights you may have under the MIT License or applicable law.
            </p>

            <h2 id="content">6. Content and changes</h2>
            <p>
              Documentation, provider summaries and release status are dated editorial content that may change as the repository changes. We may update,
              correct or remove pages at any time. Deployment-specific limits and third-party provider terms are not guaranteed by this website.
            </p>

            <h2 id="law-contact">7. Governing terms and contact</h2>
            <p>
              These terms do not designate a governing jurisdiction; they describe the technical terms of the published project and do not constitute legal
              advice. Questions can be raised through{" "}
              <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
                GitHub Issues
              </a>
              .
            </p>
          </article>
        </div>
      </section>
    </>
  )
}

export function LicensesPage() {
  return (
    <>
      <PageHero
        eyebrow="Open-source licenses"
        title="Licenses & attribution"
        lead="UMBA CODE is an independent distribution built on the open-source OpenCode project and integrated with the BackAI foundation. Upstream copyright notices are preserved."
      />
      <section className="section section-tight">
        <div className="container legal-layout">
          <article className="prose legal-prose">
            <div className="license-summary">
              <div className="license-row">
                <div>
                  <h2>UMBA CODE</h2>
                  <p>Desktop app, engine, CLI/TUI, gateway, console, website and additions.</p>
                </div>
                <Badge tone="green">MIT</Badge>
              </div>
              <div className="license-row">
                <div>
                  <h2>Upstream OpenCode</h2>
                  <p>
                    Source:{" "}
                    <a href={OPENCODE_URL} target="_blank" rel="noopener noreferrer">
                      github.com/anomalyco/opencode
                    </a>
                    . Minimally rebranded; upstream MIT notice preserved.
                  </p>
                </div>
                <Badge tone="green">MIT</Badge>
              </div>
              <div className="license-row">
                <div>
                  <h2>BackAI</h2>
                  <p>
                    Source:{" "}
                    <a href={BACKAI_URL} target="_blank" rel="noopener noreferrer">
                      github.com/Agent-Field/BackAI
                    </a>
                    . Fetched separately at a pinned commit; not vendored into this source tree.
                  </p>
                </div>
                <Badge tone="blue">Apache-2.0</Badge>
              </div>
            </div>

            <h2 id="mit">MIT License</h2>
            <pre className="license-text" tabIndex={0}>
              {MIT_LICENSE}
            </pre>

            <h2 id="notice">Upstream notice</h2>
            <blockquote>
              <p>
                UMBA CODE is an independent distribution maintained by ivonexauce (UMBA CODE). It is built on the open-source OpenCode project and is not
                affiliated with, sponsored by, or endorsed by the OpenCode team or Anomaly Innovations.
              </p>
            </blockquote>
            <p>
              The coding engine (CLI, TUI, server, core, SDK, plugins, desktop) is minimally rebranded. Brand artwork — the UMBA lion mark supplied by
              UMBA Consulting Engineers — is recolored for UMBA CODE using navy #14243A, cream #F7F5F0, gold #B49A63, blue #245B8F and deep gold
              #7D6938.
            </p>

            <h2 id="website-deps">Website dependencies</h2>
            <p>
              This website is built with React and Vite (MIT licensed) and bundles their runtime code. The repository does not include a single
              aggregated third-party license bundle for every package; review the installed package manifests and license files before redistributing a
              build. No third-party fonts, analytics or proprietary scripts are included on this website.
            </p>
            <p>
              The authoritative license and notice files in the repository are{" "}
              <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
                LICENSE
              </a>{" "}
              and{" "}
              <a href={`${REPO_URL}/blob/main/NOTICE`} target="_blank" rel="noopener noreferrer">
                NOTICE
              </a>
              .
            </p>
          </article>
        </div>
      </section>
    </>
  )
}

export function NotFoundPage() {
  return (
    <>
      <PageHero
        eyebrow="Error 404"
        title="Page not found"
        lead="That URL does not exist on this website. Nothing was hidden or faked — use one of the real destinations below."
      />
      <section className="section section-tight">
        <div className="container">
          <div className="cards-3">
            <Link to="/" className="info-card link-card">
              <Icon name="overview" size={22} />
              <h2>Home</h2>
              <p>Product overview, real desktop screenshots and ecosystem map.</p>
            </Link>
            <Link to="/docs" className="info-card link-card">
              <Icon name="docs" size={22} />
              <h2>Documentation</h2>
              <p>Searchable documentation covering implemented behaviour and limitations.</p>
            </Link>
            <Link to="/download" className="info-card link-card">
              <Icon name="download" size={22} />
              <h2>Download Centre</h2>
              <p>Live GitHub Releases status and verified requirements.</p>
            </Link>
          </div>
          <div className="state-panel">
            <h2>Looking for a specific page?</h2>
            <p className="state-copy">Try the primary navigation or the full documentation index.</p>
            <div className="state-actions">
              <Link to="/docs" className="btn btn-primary btn-sm">
                Browse documentation
              </Link>
              <Link to="/models" className="btn btn-secondary btn-sm">
                AI Models Directory
              </Link>
              <Link to="/developers" className="btn btn-secondary btn-sm">
                API Reference
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
