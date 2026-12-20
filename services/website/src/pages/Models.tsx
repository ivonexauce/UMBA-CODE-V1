import { useState } from "react"
import { Link } from "../router"
import { Badge, Callout, PageHero } from "../components/ui"
import { Icon } from "../components/Icon"
import {
  categoryById,
  directoryEntries,
  directoryVerifiedLabel,
  modelCategories,
  retiredServices,
  searchDirectory,
  type DirectoryEntry,
  type ModelCategory,
} from "../data/models"

function categoryTone(category: ModelCategory): "blue" | "green" | "gold" | "neutral" {
  switch (category) {
    case "open-source":
      return "blue"
    case "free-hosted":
      return "green"
    case "limited-free-tier":
      return "blue"
    case "free-trial":
      return "gold"
    default:
      return "neutral"
  }
}

function countFor(category: ModelCategory): number {
  return directoryEntries.filter((entry) => entry.category === category).length
}

function ModelEntryCard({ entry }: { entry: DirectoryEntry }) {
  return (
    <article className="model-card" id={entry.id}>
      <header className="model-card-head">
        <div>
          <h3>{entry.provider}</h3>
          <p className="model-access">{entry.accessLabel}</p>
        </div>
        <Badge tone={categoryTone(entry.category)}>{categoryById(entry.category).label}</Badge>
      </header>
      <p className="model-summary">{entry.summary}</p>

      <div className="model-block">
        <h4>What the official documentation says</h4>
        <ul className="dot-list">
          {entry.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </div>

      <div className="model-block model-caveats">
        <h4>Caveats &amp; unverified areas</h4>
        <ul className="dot-list">
          {entry.caveats.map((caveat) => (
            <li key={caveat}>{caveat}</li>
          ))}
        </ul>
      </div>

      <footer className="model-card-footer">
        <span className="verified-date">Verified {directoryVerifiedLabel}</span>
        <ul className="source-links" aria-label={`${entry.provider} official sources`}>
          {entry.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noopener noreferrer">
                {source.label} <Icon name="external" size={13} />
              </a>
            </li>
          ))}
        </ul>
      </footer>
    </article>
  )
}

export function ModelsPage() {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<ModelCategory | "all">("all")
  const results = searchDirectory(directoryEntries, query, category)
  const filtering = query.trim().length > 0 || category !== "all"

  function reset() {
    setQuery("")
    setCategory("all")
  }

  return (
    <>
      <PageHero
        eyebrow={`AI Models Directory · Verified ${directoryVerifiedLabel}`}
        title="Know what is free before you commit"
        lead="A dated, source-linked review of AI access options: open-weight local runtimes, free hosted inference, limited free tiers, one-off trial credits and paid APIs. UMBA CODE does not bundle or invent any of these quotas."
      >
        <Link className="btn btn-primary" to="/free-ai">
          Read the Free AI &amp; BYOK guide <Icon name="arrow-right" size={16} />
        </Link>
        <Link className="btn btn-secondary" to="/docs/providers-byok">
          Configure workspace providers
        </Link>
      </PageHero>

      <section className="section section-tight">
        <div className="container">
          <Callout tone="note" title="How to read this directory">
            <p>
              Every entry was checked against official provider documentation on <strong>{directoryVerifiedLabel}</strong> (sources linked on each card).
              Providers change terms, regions and quotas without notice — confirm on the official page before relying on any free allowance. Categories
              are deliberately strict: a trial credit is never called an ongoing free tier, and a plan that excludes API usage is marked paid.
            </p>
          </Callout>

          <div className="legend-grid">
            {modelCategories.map((definition) => (
              <article className="legend-card" key={definition.id}>
                <div className="legend-head">
                  <Badge tone={categoryTone(definition.id)}>{definition.shortLabel}</Badge>
                  <span className="legend-count">{countFor(definition.id)}</span>
                </div>
                <h2>{definition.label}</h2>
                <p>{definition.description}</p>
              </article>
            ))}
          </div>

          <div className="filter-panel panel">
            <div className="search-field">
              <label htmlFor="model-search" className="field-label">
                Search providers, access types and caveats
              </label>
              <span className="search-input-wrap">
                <Icon name="search" size={17} />
                <input
                  id="model-search"
                  type="search"
                  className="input search-input"
                  placeholder="e.g. free tier, rate limit, self-host, trial"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  autoComplete="off"
                />
              </span>
            </div>
            <div className="filter-group" role="group" aria-label="Filter by access category">
              <button type="button" className={`filter-chip${category === "all" ? " is-active" : ""}`} aria-pressed={category === "all"} onClick={() => setCategory("all")}>
                All ({directoryEntries.length})
              </button>
              {modelCategories.map((definition) => (
                <button
                  key={definition.id}
                  type="button"
                  className={`filter-chip${category === definition.id ? " is-active" : ""}`}
                  aria-pressed={category === definition.id}
                  onClick={() => setCategory(definition.id)}
                >
                  {definition.shortLabel} ({countFor(definition.id)})
                </button>
              ))}
            </div>
            <div className="filter-footer">
              <p role="status" aria-live="polite" className="result-count">
                Showing {results.length} of {directoryEntries.length} access options
                {category !== "all" ? ` in ${categoryById(category).label}` : ""}
                {query.trim() ? ` matching “${query.trim()}”` : ""}.
              </p>
              {filtering ? (
                <button type="button" className="btn btn-sm btn-ghost" onClick={reset}>
                  Reset filters
                </button>
              ) : null}
            </div>
          </div>

          {results.length === 0 ? (
            <div className="state-panel" role="status">
              <span className="state-icon state-icon-neutral">
                <Icon name="search" size={20} />
              </span>
              <h2>No access options match those filters</h2>
              <p className="state-copy">Try a broader search term or reset the category filter. Nothing is hidden from the count above.</p>
              <div className="state-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>
                  Reset filters
                </button>
              </div>
            </div>
          ) : (
            <div className="model-grid">
              {results.map((entry) => (
                <ModelEntryCard entry={entry} key={entry.id} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section section-alt">
        <div className="container">
          <div className="split">
            <div>
              <h2>Retired &amp; no longer available</h2>
              <p className="lead">
                Services change. GitHub Models was retired on 30 July 2026 — older guides still listing free GitHub Models rate limits are out of date.
              </p>
              {retiredServices.map((service) => (
                <article className="retired-card" key={service.provider}>
                  <div className="retired-head">
                    <h3>{service.provider}</h3>
                    <Badge tone="red">{service.status}</Badge>
                  </div>
                  <p>{service.detail}</p>
                  <a href={service.source.url} target="_blank" rel="noopener noreferrer" className="text-link">
                    {service.source.label} <Icon name="external" size={14} />
                  </a>
                </article>
              ))}
            </div>
            <aside className="panel directory-boundary">
              <h3>Directory vs your deployment catalog</h3>
              <p>
                This directory is an editorial reference, not the list of models your workspace can call. The gateway's actual catalog comes from your
                connected BackAI backend plus operator <code className="inline-code">UMBA_EXTRA_MODELS</code> and active workspace providers.
              </p>
              <ul className="check-list">
                <li>
                  <Icon name="check" size={15} /> See your live catalog in <Link to="/console/models">Console › Models</Link>.
                </li>
                <li>
                  <Icon name="check" size={15} /> Add your own provider keys in <Link to="/console/providers">Console › AI Providers</Link>.
                </li>
                <li>
                  <Icon name="check" size={15} /> Provider compatibility still depends on package, base URL and model IDs.
                </li>
              </ul>
            </aside>
          </div>
        </div>
      </section>
    </>
  )
}
