import { Link } from "../router"
import { Badge, Callout, CodeBlock, PageHero, SectionHeading } from "../components/ui"
import { Icon, type IconName } from "../components/Icon"
import { directoryEntries, directoryVerifiedLabel, modelCategories, retiredServices } from "../data/models"

const layers: { icon: IconName; title: string; owner: string; body: string; note: string }[] = [
  {
    icon: "shield",
    title: "UMBA Account",
    owner: "Connected BackAI account backend",
    body: "Identity, tenant, session and workspace access. Signing up or signing in is free and does not create third-party model access.",
    note: "Grants no third-party AI credits or provider quotas.",
  },
  {
    icon: "models",
    title: "Deployment catalog",
    owner: "Operator of your BackAI deployment",
    body: "Determines which hosted models are authorized in your tenant and what plan entitlements exist. Entitlements are read from the backend.",
    note: "No paid billing, Stripe checkout or plan-limit infrastructure is configured in V1.",
  },
  {
    icon: "provider",
    title: "Third-party provider",
    owner: "You and the provider you choose",
    body: "Free tiers, trial credits, rate limits, regional rules and billing are governed only by that provider's terms and your own API key.",
    note: "UMBA CODE does not enforce or guarantee third-party quotas.",
  },
]

const categoriesForGuide = modelCategories.map((category) => ({
  ...category,
  examples: directoryEntries.filter((entry) => entry.category === category.id),
}))

export function FreeAIPage() {
  return (
    <>
      <PageHero
        eyebrow="Free AI &amp; bring your own key"
        title="Free AI, honestly explained"
        lead="UMBA CODE is BYOK-first. There is no hidden model allowance attached to your UMBA Account — and this site will not invent one. Here is exactly which layer controls access and cost."
      >
        <Link className="btn btn-primary" to="/models">
          Browse verified access options <Icon name="arrow-right" size={16} />
        </Link>
        <Link className="btn btn-secondary" to="/docs/free-ai">
          Technical guide in docs
        </Link>
      </PageHero>

      <section className="section section-tight">
        <div className="container">
          <Callout tone="important" title="UMBA Account does not include third-party AI access or credits">
            <p>
              An UMBA Account gives you identity, session and workspace access. It does not grant OpenAI, Anthropic, Google, OpenRouter or any other
              provider's models, free credits or unlimited usage. Model access comes from your deployment's BackAI catalog and entitlements — or from
              provider API keys that you add per workspace.
            </p>
          </Callout>

          <div className="layer-grid">
            {layers.map((layer) => (
              <article className="layer-card" key={layer.title}>
                <div className="feature-head">
                  <span className="feature-icon">
                    <Icon name={layer.icon} size={22} />
                  </span>
                </div>
                <h2>{layer.title}</h2>
                <p className="layer-owner">{layer.owner}</p>
                <p>{layer.body}</p>
                <p className="layer-note">{layer.note}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-alt" id="byok">
        <div className="container">
          <SectionHeading
            eyebrow="BYOK workflow"
            title="How to bring your own provider key"
            lead="This is the supported path for third-party models. The gateway encrypts secret settings at rest and masks them in API responses; it does not persist them in your browser."
          />
          <ol className="flow-steps">
            <li>
              <span className="step-number" aria-hidden="true">
                1
              </span>
              <div>
                <h3>Choose a provider and verify terms</h3>
                <p>
                  Compare the <Link to="/models">Models Directory</Link> and confirm current quotas, regions and data-use terms on the provider's official
                  pages.
                </p>
              </div>
            </li>
            <li>
              <span className="step-number" aria-hidden="true">
                2
              </span>
              <div>
                <h3>Create the key in the provider's console</h3>
                <p>Keep it in a secret manager. Never paste provider keys into this website, public issues or chat messages.</p>
              </div>
            </li>
            <li>
              <span className="step-number" aria-hidden="true">
                3
              </span>
              <div>
                <h3>Register a workspace provider</h3>
                <p>
                  Sign in with UMBA Account and open <Link to="/console/providers">Console › AI Providers</Link>. Use a package matching{" "}
                  <code className="inline-code">@opencode/ai/providers/&lt;name&gt;</code>, for example{" "}
                  <code className="inline-code">@opencode/ai/providers/openai-compatible</code>.
                </p>
              </div>
            </li>
            <li>
              <span className="step-number" aria-hidden="true">
                4
              </span>
              <div>
                <h3>Declare the models you intend to use</h3>
                <p>
                  Add model IDs (up to 500 per provider). Mutations stop the workspace engine so its configuration rebuilds with active providers on the
                  next request.
                </p>
              </div>
            </li>
            <li>
              <span className="step-number" aria-hidden="true">
                5
              </span>
              <div>
                <h3>Check your provider dashboard for usage</h3>
                <p>
                  The gateway does not enforce third-party free-tier quotas for you. It exposes <code className="inline-code">GET /api/umba/usage</code>{" "}
                  with gateway counters and BackAI billing meters when available, but this website console does not render it yet. Your provider account
                  remains the source of truth for usage and cost.
                </p>
              </div>
            </li>
          </ol>

          <div className="code-split">
            <div>
              <h3>Create a tenant API key for direct API clients</h3>
              <p>
                Tenant API keys are created in <Link to="/console/api-keys">Console › API Keys</Link> or over the gateway API. They authenticate direct
                BackAI API usage such as <code className="inline-code">/api/v1/llm/*</code> — not the gateway's <code className="inline-code">/api/umba/*</code>{" "}
                routes. The secret is returned once and never stored by this website.
              </p>
              <Link to="/docs/api-keys" className="text-link">
                API key documentation <Icon name="arrow-right" size={14} />
              </Link>
            </div>
            <CodeBlock
              language="bash"
              label="Tenant API key request (browser session cookie)"
              code={"curl -sS -X POST \"https://code.umbaconsulting.com/api/umba/keys\" \\\n  -H 'Content-Type: application/json' \\\n  --cookie \"$UMBA_SESSION_COOKIE\" \\\n  -d '{\"name\":\"ci-smoke-test\"}'"}
            />
          </div>

          <Callout tone="warning" title="Keep provider access rules intact">
            <p>
              Adding a personal provider does not bypass your deployment's BackAI catalog or billing for BackAI-owned models. Free-tier rules are
              third-party terms and can change at any time. The gateway does not guarantee that a provider will keep offering free access.
            </p>
          </Callout>
        </div>
      </section>

      <section className="section" id="verified-options">
        <div className="container">
          <SectionHeading
            eyebrow={`Verified ${directoryVerifiedLabel}`}
            title="What the directory found for each kind of “free”"
            lead="Short summaries only — every figure, caveat and official source lives in the Models Directory. Quotas and eligibility vary by account and region; verify before relying on them."
          />
          <div className="option-grid">
            {categoriesForGuide.map((category) => (
              <article className="option-card" key={category.id}>
                <div className="option-head">
                  <h3>{category.label}</h3>
                  <Badge tone={category.id === "paid" ? "neutral" : category.id === "free-trial" ? "gold" : category.id === "free-hosted" ? "green" : "blue"}>
                    {category.examples.length} {category.examples.length === 1 ? "entry" : "entries"}
                  </Badge>
                </div>
                <p>{category.description}</p>
                <ul className="check-list">
                  {category.examples.map((entry) => (
                    <li key={entry.id}>
                      <strong>{entry.provider}</strong> — {entry.accessLabel}
                    </li>
                  ))}
                </ul>
                <Link to="/models" className="text-link">
                  See sources and caveats <Icon name="arrow-right" size={14} />
                </Link>
              </article>
            ))}
          </div>
          <p className="small-note">
            Retired: {retiredServices.map((service) => `${service.provider} (${service.status})`).join(", ")}. It is not listed as a free option.
          </p>
        </div>
      </section>

      <section className="section section-alt" id="local">
        <div className="container">
          <div className="split split-center">
            <div>
              <SectionHeading
                eyebrow="Local &amp; self-hosted"
                title="Your hardware, your models, your licences"
                lead="Running open-weight models locally avoids hosted per-token bills, but uses your own compute and remains subject to each model's licence. The Ollama runtime is MIT licensed and local inference needs no account or API key; Ollama Cloud is a separate hosted, plan-based product whose free allowance was not verified."
              />
              <div className="inline-actions">
                <Link className="btn btn-secondary" to="/docs/models-catalog">
                  How the catalog works <Icon name="arrow-right" size={16} />
                </Link>
                <Link className="btn btn-ghost" to="/docs/free-ai">
                  Read the technical guide
                </Link>
              </div>
            </div>
            <aside className="panel">
              <h3>What we will not claim</h3>
              <ul className="check-list">
                <li>
                  <Icon name="check" size={15} /> No free-tier quota is invented or bundled by UMBA CODE.
                </li>
                <li>
                  <Icon name="check" size={15} /> Trial credits are not described as ongoing free tiers.
                </li>
                <li>
                  <Icon name="check" size={15} /> The guide never promises that a provider is compatible with your workspace configuration — confirm
                  packages, base URLs and model IDs.
                </li>
                <li>
                  <Icon name="check" size={15} /> Unverified areas (such as some provider free-plan details and regional eligibility) are marked as
                  unverified in the directory.
                </li>
              </ul>
            </aside>
          </div>
        </div>
      </section>
    </>
  )
}
