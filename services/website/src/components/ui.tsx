import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link, isExternalHref } from "../router"
import { Icon, type IconName } from "./Icon"

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "gold" | "green" | "red" | "blue" | "outline"; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function Callout({ tone = "note", title, children }: { tone?: "note" | "warning" | "important" | "success"; title: string; children: ReactNode }) {
  const role = tone === "warning" || tone === "important" ? "note" : undefined
  const icon: IconName = tone === "warning" || tone === "important" ? "alert" : tone === "success" ? "check" : "info"
  return (
    <div className={`callout callout-${tone}`} role={role}>
      <span className="callout-icon">
        <Icon name={icon} size={18} />
      </span>
      <div className="callout-body">
        <p className="callout-title">{title}</p>
        <div className="callout-text">{children}</div>
      </div>
    </div>
  )
}

export function CopyButton({ text, label = "Copy", compact = false }: { text: string; label?: string; compact?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  async function copy() {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") throw new Error("clipboard unavailable")
      await navigator.clipboard.writeText(text)
      setState("copied")
    } catch {
      setState("failed")
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setState("idle"), 2200)
  }

  return (
    <button
      type="button"
      className={`copy-button${compact ? " copy-button-compact" : ""}${state === "copied" ? " is-copied" : ""}`}
      onClick={copy}
      aria-label={state === "copied" ? "Copied to clipboard" : state === "failed" ? "Copy failed — select text manually" : `${label}`}
    >
      <Icon name={state === "copied" ? "check" : "copy"} size={14} />
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label}</span>
    </button>
  )
}

export function CodeBlock({ code, language, label }: { code: string; language?: string; label?: string }) {
  return (
    <figure className="code-block">
      <figcaption className="code-block-head">
        <span className="code-block-label">{label ?? language ?? "Code"}</span>
        <span className="code-block-actions">
          {language ? <span className="code-lang">{language}</span> : null}
          <CopyButton text={code} label="Copy code" compact />
        </span>
      </figcaption>
      <pre tabIndex={0} aria-label={label ? `${label} code sample` : "Code sample"}>
        <code>{code}</code>
      </pre>
    </figure>
  )
}

export function PageHero({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow?: string
  title: string
  lead?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className="page-hero">
      <div className="container page-hero-inner">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {lead ? <p className="lead">{lead}</p> : null}
        {children ? <div className="page-hero-actions">{children}</div> : null}
      </div>
    </section>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  lead,
  id,
}: {
  eyebrow?: string
  title: string
  lead?: ReactNode
  id?: string
}) {
  return (
    <div className="section-heading">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h2 id={id}>{title}</h2>
      {lead ? <p className="section-lead">{lead}</p> : null}
    </div>
  )
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            {item.href ? <Link to={item.href}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
            {index < items.length - 1 ? <Icon name="chevron-right" size={14} /> : null}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function ArrowLink({ to, children, className = "text-link" }: { to: string; children: ReactNode; className?: string }) {
  const external = isExternalHref(to)
  if (external) {
    return (
      <a className={className} href={to} target="_blank" rel="noopener noreferrer">
        {children} <Icon name="external" size={14} />
      </a>
    )
  }
  return (
    <Link className={className} to={to}>
      {children} <Icon name="arrow-right" size={14} />
    </Link>
  )
}

export function LoadingPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="state-panel" role="status" aria-live="polite">
      <span className="state-icon state-icon-loading">
        <Icon name="refresh" size={20} />
      </span>
      <h2>{title}</h2>
      <div className="state-copy">{children}</div>
    </div>
  )
}

export function StatePanel({
  tone = "neutral",
  icon = "info",
  title,
  children,
  actions,
}: {
  tone?: "neutral" | "warning" | "error" | "success"
  icon?: IconName
  title: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className={`state-panel state-panel-${tone}`} role={tone === "error" || tone === "warning" ? "alert" : undefined}>
      <span className={`state-icon state-icon-${tone}`}>
        <Icon name={icon} size={20} />
      </span>
      <h2>{title}</h2>
      {children ? <div className="state-copy">{children}</div> : null}
      {actions ? <div className="state-actions">{actions}</div> : null}
    </div>
  )
}
