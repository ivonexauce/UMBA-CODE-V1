import { useId, useState, type FormEvent } from "react"
import { Link, useRouter } from "../router"
import { Breadcrumbs, Callout, CodeBlock, PageHero, SectionHeading } from "../components/ui"
import { Icon } from "../components/Icon"
import {
  docs,
  docsByCategory,
  docsUpdatedLabel,
  docsVersionLabel,
  docHeadings,
  getAdjacentDocs,
  getDoc,
  slugifyHeading,
  type DocBlock,
  type DocSection,
} from "../data/docs"
import { renderInline } from "../lib/markdown"
import { searchDocs, searchHref, type SearchResult } from "../lib/docs-search"

function SearchResults({ results, onPick }: { results: SearchResult[]; onPick: () => void }) {
  return (
    <ul className="docs-search-results">
      {results.map((result) => (
        <li key={`${result.slug}-${result.headingAnchor ?? "top"}`}>
          <Link to={searchHref(result)} className="search-result" onClick={onPick}>
            <span className="search-result-title">{result.title}</span>
            <span className="search-result-meta">
              {result.category}
              {result.headingLabel ? ` › ${result.headingLabel}` : ""}
            </span>
            <span className="search-result-snippet">{result.snippet}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function DocsSearchBox({ compact = false }: { compact?: boolean }) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const id = useId()
  const results = query.trim() ? searchDocs(query).slice(0, 8) : []

  function submit(event: FormEvent) {
    event.preventDefault()
    const first = results[0]
    if (first) {
      router.navigate(searchHref(first))
      setQuery("")
    }
  }

  return (
    <div className={`docs-search${compact ? " docs-search-compact" : ""}`}>
      <form role="search" onSubmit={submit} className="docs-search-form">
        <label htmlFor={id} className="sr-only">
          Search documentation
        </label>
        <span className="search-input-wrap">
          <Icon name="search" size={17} />
          <input
            id={id}
            type="search"
            className="input search-input"
            placeholder={compact ? "Search documentation…" : "Search the docs — try “providers”, “PKCE” or “usage”"}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
        </span>
        <button type="submit" className="btn btn-primary btn-sm" disabled={results.length === 0}>
          Search
        </button>
      </form>
      <p className="sr-only" role="status" aria-live="polite">
        {query.trim() ? `${results.length} matching documentation sections` : ""}
      </p>
      {query.trim() ? (
        results.length > 0 ? (
          <SearchResults results={results} onPick={() => setQuery("")} />
        ) : (
          <p className="docs-search-empty">No sections match “{query.trim()}”. Try a shorter or different term.</p>
        )
      ) : null}
    </div>
  )
}

function DocsNavigation({ currentSlug }: { currentSlug?: string }) {
  return (
    <nav className="docs-nav" aria-label="Documentation sections">
      {docsByCategory().map((group) => (
        <div className="docs-nav-group" key={group.category}>
          <p className="docs-nav-title">{group.category}</p>
          <ul>
            {group.docs.map((doc) => (
              <li key={doc.slug}>
                <Link to={`/docs/${doc.slug}`} className="docs-nav-link" aria-current={doc.slug === currentSlug ? "page" : undefined}>
                  {doc.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function DocsSidebar({ currentSlug }: { currentSlug?: string }) {
  return (
    <div className="docs-sidebar-inner">
      <DocsSearchBox compact />
      <DocsNavigation currentSlug={currentSlug} />
    </div>
  )
}

export function DocsIndexPage() {
  return (
    <>
      <PageHero
        eyebrow={`Documentation · ${docsVersionLabel} · Updated ${docsUpdatedLabel}`}
        title="UMBA CODE Documentation"
        lead="Twenty sections covering only implemented, verified behaviour — plus explicit limitations wherever the repository stops short. Search across every section or browse by category."
      />

      <section className="section section-tight">
        <div className="container">
          <div className="docs-index-search panel">
            <DocsSearchBox />
            <p className="small-note">
              {docs.length} sections · Version {docsVersionLabel} · Last updated {docsUpdatedLabel}
            </p>
          </div>

          <Callout tone="important" title="Start here if you are looking for an installer">
            <p>
              No public installers or tags are published yet. <Link to="/docs/getting-started">Getting started</Link> explains the supported ways to
              evaluate UMBA CODE from source today, and <Link to="/docs/limitations">Known limitations</Link> lists every open release blocker.
            </p>
          </Callout>

          {docsByCategory().map((group) => (
            <section className="docs-category" key={group.category} aria-labelledby={`category-${slugifyHeading(group.category)}`}>
              <h2 id={`category-${slugifyHeading(group.category)}`}>{group.category}</h2>
              <div className="doc-card-grid">
                {group.docs.map((doc) => (
                  <Link to={`/docs/${doc.slug}`} className="doc-card" key={doc.slug}>
                    <span className="doc-card-title">{doc.title}</span>
                    <span className="doc-card-desc">{doc.description}</span>
                    <span className="doc-card-meta">{doc.readMinutes} min read</span>
                  </Link>
                ))}
              </div>
            </section>
          ))}

          <div className="docs-index-footer">
            <SectionHeading eyebrow="Also useful" title="Beyond the documentation" />
            <div className="cards-3">
              <article className="info-card">
                <Icon name="code" size={22} />
                <h3>API Reference</h3>
                <p>Gateway endpoints, error envelope, authentication models and real request samples.</p>
                <Link to="/developers" className="text-link">
                  Open developers portal <Icon name="arrow-right" size={14} />
                </Link>
              </article>
              <article className="info-card">
                <Icon name="models" size={22} />
                <h3>Models Directory</h3>
                <p>Dated review of free hosted inference, limited free tiers, trials and paid APIs with official sources.</p>
                <Link to="/models" className="text-link">
                  Browse models directory <Icon name="arrow-right" size={14} />
                </Link>
              </article>
              <article className="info-card">
                <Icon name="console" size={22} />
                <h3>Developer Console</h3>
                <p>Use your UMBA Account to manage projects, API keys and workspace providers when a gateway is connected.</p>
                <Link to="/console" className="text-link">
                  Open developer console <Icon name="arrow-right" size={14} />
                </Link>
              </article>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

function DocBlockView({ block }: { block: DocBlock }) {
  switch (block.type) {
    case "paragraph":
      return <p>{renderInline(block.text)}</p>
    case "heading": {
      const id = slugifyHeading(block.text)
      return (
        <h2 id={id}>
          {block.text}
          <a className="heading-anchor" href={`#${id}`} aria-label={`Link to ${block.text}`}>
            #
          </a>
        </h2>
      )
    }
    case "list":
      if (block.ordered) {
        return (
          <ol className="doc-list">
            {block.items.map((item, index) => (
              <li key={index}>{renderInline(item)}</li>
            ))}
          </ol>
        )
      }
      return (
        <ul className="doc-list">
          {block.items.map((item, index) => (
            <li key={index}>{renderInline(item)}</li>
          ))}
        </ul>
      )
    case "code":
      return <CodeBlock code={block.code} language={block.language} label={block.label} />
    case "callout": {
      const tone = block.tone === "important" ? "important" : block.tone === "warning" ? "warning" : "note"
      return (
        <Callout tone={tone} title={block.title}>
          <p>{renderInline(block.text)}</p>
        </Callout>
      )
    }
    case "table":
      return (
        <div className="table-scroll">
          <table className="data-table doc-table">
            <thead>
              <tr>
                {block.head.map((cell) => (
                  <th scope="col" key={cell}>
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{renderInline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case "steps":
      return (
        <ol className="doc-steps">
          {block.items.map((item, index) => (
            <li key={index}>
              <span className="step-number" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <strong>{item.title}</strong>
                <p>{renderInline(item.text)}</p>
              </div>
            </li>
          ))}
        </ol>
      )
  }
}

export function DocPage({ slug }: { slug: string }) {
  const doc: DocSection | undefined = getDoc(slug)
  if (!doc) return null
  const { previous, next } = getAdjacentDocs(doc.slug)
  const headings = docHeadings(doc)

  return (
    <div className="docs-page">
      <div className="container">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Docs", href: "/docs" }, { label: doc.title }]} />
        <details className="docs-mobile-nav">
          <summary>
            <span>Documentation menu</span>
            <Icon name="chevron-down" size={16} />
          </summary>
          <DocsSidebar currentSlug={doc.slug} />
        </details>

        <div className="docs-layout">
          <aside className="docs-sidebar">
            <DocsSidebar currentSlug={doc.slug} />
          </aside>

          <article className="doc-article">
            <header className="doc-header">
              <p className="doc-category">{doc.category}</p>
              <h1>{doc.title}</h1>
              <p className="lead">{doc.description}</p>
              <p className="doc-meta">
                {doc.readMinutes} min read · Updated {docsUpdatedLabel} · {docsVersionLabel}
              </p>
            </header>

            {headings.length > 2 ? (
              <nav className="doc-toc" aria-label="On this page">
                <p className="doc-toc-title">On this page</p>
                <ul>
                  {headings.map((heading) => (
                    <li key={heading.id}>
                      <a href={`#${heading.id}`}>{heading.text}</a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}

            <div className="prose">
              {doc.blocks.map((block, index) => (
                <DocBlockView block={block} key={index} />
              ))}
            </div>

            <nav className="doc-pagination" aria-label="Documentation pagination">
              {previous ? (
                <Link to={`/docs/${previous.slug}`} className="doc-prev">
                  <span className="pagination-label">
                    <Icon name="arrow-left" size={14} /> Previous
                  </span>
                  <span className="pagination-title">{previous.title}</span>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link to={`/docs/${next.slug}`} className="doc-next">
                  <span className="pagination-label">
                    Next <Icon name="arrow-right" size={14} />
                  </span>
                  <span className="pagination-title">{next.title}</span>
                </Link>
              ) : null}
            </nav>
          </article>
        </div>
      </div>
    </div>
  )
}
