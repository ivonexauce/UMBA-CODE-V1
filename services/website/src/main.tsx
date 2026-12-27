import { useEffect, useState } from "react"
import { hydrateRoot } from "react-dom/client"
import { App } from "./App"
import { RouterContext, isExternalHref, type RouterValue } from "./router"
import { normalizePath, splitHash } from "./lib/format"
import { canonicalUrl, getRouteMeta } from "./lib/seo"
import "./styles.css"

function upsertMeta(attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
  if (!element) {
    element = document.createElement("meta")
    element.setAttribute(attribute, key)
    document.head.appendChild(element)
  }
  element.setAttribute("content", content)
}

function upsertCanonical(href: string) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!element) {
    element = document.createElement("link")
    element.setAttribute("rel", "canonical")
    document.head.appendChild(element)
  }
  element.setAttribute("href", href)
}

function applyDocumentHead(path: string) {
  const meta = getRouteMeta(path)
  const canonical = canonicalUrl(meta.canonicalPath)
  document.title = meta.title
  upsertMeta("name", "description", meta.description)
  upsertMeta("name", "robots", meta.noindex ? "noindex, nofollow" : "index, follow")
  upsertMeta("property", "og:title", meta.title)
  upsertMeta("property", "og:description", meta.description)
  upsertMeta("property", "og:url", canonical)
  upsertMeta("name", "twitter:title", meta.title)
  upsertMeta("name", "twitter:description", meta.description)
  upsertCanonical(canonical)
}

function safeDecodeHash(hash: string): string {
  try {
    return decodeURIComponent(hash)
  } catch {
    return hash
  }
}

interface AppLocation {
  path: string
  hash: string
  key: number
}

function currentLocation(key: number): AppLocation {
  const { path, hash } = splitHash(`${window.location.pathname}${window.location.hash}`)
  return { path, hash, key }
}

function Root() {
  const [location, setLocation] = useState<AppLocation>(() => currentLocation(0))

  useEffect(() => {
    function onPopState() {
      setLocation((previous) => currentLocation(previous.key + 1))
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  useEffect(() => {
    applyDocumentHead(location.path)
    const targetHash = location.hash || window.location.hash.slice(1)
    const targetId = targetHash ? safeDecodeHash(targetHash) : ""
    const frame = requestAnimationFrame(() => {
      if (targetId) {
        const element = document.getElementById(targetId)
        if (element) {
          element.scrollIntoView({ block: "start" })
          return
        }
      }
      window.scrollTo(0, 0)
    })
    return () => cancelAnimationFrame(frame)
  }, [location])

  function navigate(to: string, options?: { replace?: boolean }) {
    if (isExternalHref(to)) {
      window.location.assign(to)
      return
    }
    const { path, hash } = splitHash(to)
    const url = `${path}${hash ? `#${hash}` : ""}`
    if (options?.replace) window.history.replaceState(null, "", url)
    else window.history.pushState(null, "", url)
    setLocation((previous) => ({ path, hash, key: previous.key + 1 }))
  }

  const router: RouterValue = { path: location.path, navigate }

  return (
    <RouterContext.Provider value={router}>
      <App path={location.path} />
    </RouterContext.Provider>
  )
}

const rootElement = document.getElementById("root")
if (rootElement) {
  hydrateRoot(rootElement, <Root />)
}
