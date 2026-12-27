import { Fragment, type ReactNode } from "react"
import { Link } from "../router"

const TOKEN_PATTERN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
const LINK_PATTERN = /^\[([^\]]+)\]\(([^)]+)\)$/

function safeHref(href: string): boolean {
  return href.startsWith("/") || href.startsWith("https://") || href.startsWith("http://") || href.startsWith("mailto:")
}

export function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const parts = text.split(TOKEN_PATTERN)
  let key = 0
  for (const part of parts) {
    if (!part) continue
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      nodes.push(<strong key={key}>{part.slice(2, -2)}</strong>)
      key += 1
      continue
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      nodes.push(
        <code className="inline-code" key={key}>
          {part.slice(1, -1)}
        </code>,
      )
      key += 1
      continue
    }
    const link = LINK_PATTERN.exec(part)
    if (link) {
      const label = link[1]!
      const href = link[2]!
      if (safeHref(href)) {
        nodes.push(
          href.startsWith("/") ? (
            <Link key={key} to={href}>
              {label}
            </Link>
          ) : (
            <a key={key} href={href} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ),
        )
      } else {
        nodes.push(<Fragment key={key}>{label}</Fragment>)
      }
      key += 1
      continue
    }
    nodes.push(<Fragment key={key}>{part}</Fragment>)
    key += 1
  }
  return nodes
}

export function renderPlainParagraphs(text: string): ReactNode[] {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph, index) => <p key={index}>{renderInline(paragraph)}</p>)
}
