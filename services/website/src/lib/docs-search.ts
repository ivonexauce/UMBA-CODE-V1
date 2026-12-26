import { docs, slugifyHeading, type DocSection } from "../data/docs"

export interface SearchResult {
  slug: string
  title: string
  category: string
  headingAnchor: string | null
  headingLabel: string | null
  snippet: string
  score: number
}

interface IndexedBlock {
  anchor: string | null
  heading: string | null
  text: string
}

interface IndexedDoc {
  doc: DocSection
  title: string
  description: string
  blocks: IndexedBlock[]
}

function toIndex(): IndexedDoc[] {
  return docs.map((doc) => {
    const blocks: IndexedBlock[] = []
    let currentAnchor: string | null = null
    let currentHeading: string | null = null
    for (const block of doc.blocks) {
      if (block.type === "heading") {
        currentAnchor = slugifyHeading(block.text)
        currentHeading = block.text
        blocks.push({ anchor: currentAnchor, heading: currentHeading, text: block.text })
        continue
      }
      let text = ""
      if (block.type === "paragraph" || block.type === "callout") {
        text = block.type === "callout" ? `${block.title}. ${block.text}` : block.text
      } else if (block.type === "list") {
        text = block.items.join(" ")
      } else if (block.type === "code") {
        text = block.label ? `${block.label} ${block.code}` : block.code
      } else if (block.type === "table") {
        text = [block.head.join(" "), ...block.rows.map((row) => row.join(" "))].join(" ")
      } else if (block.type === "steps") {
        text = block.items.map((item) => `${item.title}. ${item.text}`).join(" ")
      }
      blocks.push({ anchor: currentAnchor, heading: currentHeading, text })
    }
    return { doc, title: doc.title, description: doc.description, blocks }
  })
}

const index = toIndex()

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ")
}

function tokenize(query: string): string[] {
  return normalize(query)
    .split(/[^a-z0-9:_-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let index = 0
  while (index < haystack.length) {
    const found = haystack.indexOf(needle, index)
    if (found === -1) break
    count += 1
    index = found + needle.length
    if (count >= 8) break
  }
  return count
}

function makeSnippet(text: string, tokens: string[], maxLength = 180): string {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= maxLength) return clean
  const lower = clean.toLowerCase()
  let hit = -1
  for (const token of tokens) {
    const position = lower.indexOf(token)
    if (position !== -1 && (hit === -1 || position < hit)) hit = position
  }
  if (hit === -1) return `${clean.slice(0, maxLength - 1).trimEnd()}…`
  const start = Math.max(0, hit - 56)
  const end = Math.min(clean.length, start + maxLength)
  const prefix = start > 0 ? "…" : ""
  const suffix = end < clean.length ? "…" : ""
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`
}

export function searchDocs(query: string): SearchResult[] {
  const tokens = tokenize(query)
  if (tokens.length === 0) return []
  const results: SearchResult[] = []

  for (const entry of index) {
    const title = normalize(entry.title)
    const description = normalize(entry.description)
    const category = normalize(entry.doc.category)
    const blockTexts = entry.blocks.map((block) => normalize(block.text))
    const bodyText = blockTexts.join(" ")

    const allMatch = tokens.every(
      (token) => title.includes(token) || description.includes(token) || category.includes(token) || bodyText.includes(token),
    )
    if (!allMatch) continue

    let score = 0
    let bestAnchor: string | null = null
    let bestHeadingLabel: string | null = null
    let bestAnchorScore = 0
    let snippetSource = entry.doc.description

    for (const token of tokens) {
      score += countOccurrences(title, token) * 14
      score += countOccurrences(description, token) * 6
      score += countOccurrences(category, token) * 2
      let foundInBlock = false
      for (let i = 0; i < entry.blocks.length; i += 1) {
        const block = entry.blocks[i]!
        const normalized = blockTexts[i]!
        if (!normalized.includes(token)) continue
        foundInBlock = true
        const occurrences = countOccurrences(normalized, token)
        const headingBoost = block.heading ? 5 : 1
        score += occurrences * headingBoost
        if (block.heading && block.anchor) {
          const anchorScore = occurrences * 5
          if (anchorScore > bestAnchorScore) {
            bestAnchorScore = anchorScore
            bestAnchor = block.anchor
            bestHeadingLabel = block.heading
            snippetSource = block.text
          }
        }
        if (snippetSource === entry.doc.description) snippetSource = block.text
      }
      if (!foundInBlock && (title.includes(token) || description.includes(token))) {
        score += 1
      }
    }

    results.push({
      slug: entry.doc.slug,
      title: entry.doc.title,
      category: entry.doc.category,
      headingAnchor: bestAnchor,
      headingLabel: bestHeadingLabel,
      snippet: makeSnippet(snippetSource, tokens),
      score,
    })
  }

  return results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
}

export function searchHref(result: SearchResult): string {
  return result.headingAnchor ? `/docs/${result.slug}#${result.headingAnchor}` : `/docs/${result.slug}`
}

export function totalDocWords(doc: DocSection): number {
  const text = [doc.description, ...doc.blocks.flatMap((block) => (block.type === "list" ? block.items : block.type === "paragraph" ? [block.text] : []))].join(" ")
  return text.split(/\s+/).filter(Boolean).length
}
