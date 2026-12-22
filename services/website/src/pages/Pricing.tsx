import { Link } from "../router"
import { Badge, Callout, PageHero, SectionHeading } from "../components/ui"
import { Icon } from "../components/Icon"

const tiers = [
  {
    name: "Open-source software",
    price: "$0",
    suffix: "MIT licensed source",
    tone: "gold" as const,
    points: [
      "Desktop app, engine, CLI/TUI, gateway and console source code",
      "Fork, evaluate and self-host under the MIT License",
      "You pay only for your own hardware, hosting and third-party AI usage",
    ],
    action: { label: "View source on GitHub", href: "https://github.com/ivonexauce/UMBA-CODE-V1" },
  },
  {
    name: "UMBA Account",
    price: "Free",
    suffix: "No card required",
    tone: "green" as const,
    points: [
      "Identity, session and workspace access for the developer console",
      "Email/password auth through your deployment's BackAI backend",
      "Does NOT include third-party AI credits, quotas or provider keys",
    ],
    action: { label: "Open UMBA Account", href: "/account" },
  },
  {
    name: "Hosted AI models",
    price: "You choose",
    suffix: "BYOK or deployment catalog",
    tone: "blue" as const,
    points: [
      "Third-party AI access comes from your provider key or BackAI catalog",
      "Provider free tiers, trials, limits and bills are set by that provider",
      "This website does not sell tokens, seats or AI credits",
    ],
    action: { label: "Read Free AI guide", href: "/free-ai" },
  },
]

const includedRows: [string, string, string, string][] = [
  ["Source code license", "MIT", "—", "OpenCode upstream notice preserved"],
  ["UMBA Account sign-up", "—", "Free; no card", "Requires a connected same-origin gateway"],
  ["Public installers", "—", "—", "No releases or tags published yet"],
  ["Developer console", "—", "Included", "Requires UMBA Account + gateway; usage API exists, not rendered yet"],
  ["Workspace AI providers (BYOK)", "Your provider terms", "—", "Encrypted at rest on your gateway"],
  ["Model access", "Your deployment", "—", "BackAI catalog, operator extras and workspace providers"],
  ["Subscription billing on this website", "None", "None", "No Stripe checkout or paid plans configured"],
  ["Support SLA", "Community best-effort", "—", "GitHub Issues; no commercial SLA advertised"],
]

export function PricingPage() {
  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="No subscriptions. No payment forms. No invented tiers."
        lead="UMBA CODE is an MIT-licensed open-source project and a V1 development preview. This website does not sell plans, credits or hosted AI access. Here is exactly what is free, what you pay for elsewhere, and what is not offered."
      />

      <section className="section section-tight">
        <div className="container">
          <div className="pricing-grid">
            {tiers.map((tier) => (
              <article className="price-card" key={tier.name}>
                <Badge tone={tier.tone}>{tier.name}</Badge>
                <p className="price-value">{tier.price}</p>
                <p className="price-suffix">{tier.suffix}</p>
                <ul className="check-list">
                  {tier.points.map((point) => (
                    <li key={point}>
                      <Icon name="check" size={15} /> {point}
                    </li>
                  ))}
                </ul>
                {tier.action.href.startsWith("http") ? (
                  <a className="btn btn-secondary" href={tier.action.href} target="_blank" rel="noopener noreferrer">
                    {tier.action.label} <Icon name="external" size={15} />
                  </a>
                ) : (
                  <Link className="btn btn-secondary" to={tier.action.href}>
                    {tier.action.label} <Icon name="arrow-right" size={15} />
                  </Link>
                )}
              </article>
            ))}
          </div>

          <Callout tone="note" title="What “free” does not mean here">
            <p>
              There is no paid plan to upsell on this site — and there is no hidden free AI quota either. An UMBA Account is free, but it grants
              identity and workspace access only. Third-party model usage remains governed by your provider account and your deployment's BackAI
              catalog. See <Link to="/free-ai">Free AI &amp; BYOK</Link>.
            </p>
          </Callout>
        </div>
      </section>

      <section className="section section-alt">
        <div className="container">
          <SectionHeading eyebrow="Comparison" title="What is included — and what is not" lead="No fabricated prices, no invented plan limits. Every row reflects the repository and this website." />
          <div className="table-scroll">
            <table className="data-table pricing-table">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">UMBA CODE source</th>
                  <th scope="col">UMBA Account</th>
                  <th scope="col">Notes</th>
                </tr>
              </thead>
              <tbody>
                {includedRows.map((row) => (
                  <tr key={row[0]}>
                    <th scope="row">{row[0]}</th>
                    <td>{row[1]}</td>
                    <td>{row[2]}</td>
                    <td>{row[3]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small-note">
            Running the software yourself has real costs you control: compute, storage and hosting for the desktop build, gateway and BackAI stack, plus
            any third-party AI provider charges or limits on your own account.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="split">
            <div>
              <SectionHeading eyebrow="Billing status" title="Why there are no paid tiers here yet" />
              <p className="lead">
                V1 is a development preview. The repository has no paid billing, Stripe checkout or subscription-limit infrastructure configured or
                tested. If commercial offerings are launched later, verified terms will appear here — this page will not advertise plans before they exist.
              </p>
              <div className="inline-actions">
                <Link className="btn btn-primary" to="/download">
                  Download Centre <Icon name="download" size={16} />
                </Link>
                <Link className="btn btn-secondary" to="/docs/limitations">
                  Known limitations
                </Link>
              </div>
            </div>
            <div className="faq-list">
              <details className="faq-item">
                <summary>Is UMBA CODE really free to use?</summary>
                <p>
                  The source code is free under the MIT License. Running it is not cost-free: you provide hardware, hosting for any self-hosted services,
                  and any third-party AI provider usage under your own account.
                </p>
              </details>
              <details className="faq-item">
                <summary>Does creating an account give me AI credits?</summary>
                <p>
                  No. UMBA Account provides identity and workspace access only. It does not grant third-party provider access, credits or quotas. Those
                  depend on your deployment's catalog or your own provider keys.
                </p>
              </details>
              <details className="faq-item">
                <summary>Can I buy a hosted UMBA CODE plan from this website?</summary>
                <p>
                  No. This website processes no payments and sells no plans. Paid billing infrastructure is not configured or tested in V1.
                </p>
              </details>
              <details className="faq-item">
                <summary>Where do I see third-party AI costs?</summary>
                <p>
                  In your provider's own dashboard. The gateway exposes <code className="inline-code">GET /api/umba/usage</code> for gateway counters and
                  real BackAI billing meters when available, but this website console does not render it yet and never invents analytics.
                </p>
              </details>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
