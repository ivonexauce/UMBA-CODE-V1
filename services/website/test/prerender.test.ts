import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { projectRoot } from "./helpers"
import { docs } from "../src/data/docs"
import { consoleRoutes, prerenderPaths, publicRoutes, renderHead } from "../src/lib/seo"
import { SITE_URL } from "../src/data/site"

const dist = join(projectRoot, "dist")
const read = (path: string) => readFileSync(join(dist, path), "utf8")

function routeHtml(path: string): string {
  if (path === "/404") return read("404.html")
  if (path === "/") return read("index.html")
  return read(join(path.slice(1), "index.html"))
}

function jsonLdFrom(html: string): { raw: string; parsed: Record<string, unknown> } {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  expect(match).not.toBeNull()
  return { raw: match![1]!, parsed: JSON.parse(match![1]!) as Record<string, unknown> }
}

function scriptTags(html: string): string[] {
  return Array.from(html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/g)).map((match) => match[0])
}

describe("prerendered build output", () => {
  test("writes every expected route and exactly the declared route set", () => {
    expect(existsSync(dist)).toBe(true)
    const written = prerenderRouteFiles()
    const expected = prerenderPaths.filter((path) => path !== "/404").sort()
    expect(written).toEqual(expected)
    expect(written).toHaveLength(41)
    for (const path of prerenderPaths) {
      expect(existsSync(join(dist, routeHtmlPath(path)))).toBe(true)
    }
    expect(readdirSync(join(dist, "docs")).filter((entry) => entry !== "index.html").sort()).toEqual(docs.map((doc) => doc.slug).sort())
  })

  test("each page has a complete, unique head and no un-injected template marker", () => {
    const titles = new Set<string>()
    const descriptions = new Set<string>()
    for (const path of prerenderPaths) {
      const html = routeHtml(path)
      expect(html).not.toContain("<!--app-head-->")
      expect(html).not.toContain("__CSP__")
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
      expect(title, path).toBeTruthy()
      titles.add(title!)
      const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1]
      expect(description, path).toBeTruthy()
      descriptions.add(description!)
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
      const expectedCanonical = path === "/404" ? `${SITE_URL}/404` : path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`
      expect(canonical, path).toBe(expectedCanonical)
      expect(html, path).toContain('<meta property="og:title"')
      expect(html, path).toContain('<meta property="og:description"')
      expect(html, path).toContain('<meta property="og:url"')
      expect(html, path).toContain('<meta property="og:image" content="https://code.umbaconsulting.com/assets/brand/mark-512.png" />')
      expect(html, path).toContain('<meta name="twitter:card" content="summary" />')
      expect(html, path).toContain('<meta name="twitter:title"')
      expect(html, path).toContain('<meta name="twitter:description"')
      expect(html, path).toContain('<meta name="twitter:image"')
      expect(html, path).toContain('<meta name="viewport" content="width=device-width, initial-scale=1" />')
      expect(html, path).toContain('<html lang="en">')
      const root = html.match(/<div id="root">([\s\S]*?)<\/div>\s*<noscript>/)
      expect(root, path).not.toBeNull()
      expect(root![1]!.trim().length, path).toBeGreaterThan(500)
      const head = renderHead(path)
      expect(html, path).toContain(head)
    }
    expect(titles.size).toBe(prerenderPaths.length)
    expect(descriptions.size).toBe(prerenderPaths.length)
  })

  test("indexes public pages and noindexes private, console and 404 pages", () => {
    for (const route of publicRoutes) {
      const html = routeHtml(route.path)
      expect(html, route.path).toContain('<meta name="robots" content="index, follow" />')
    }
    for (const path of ["/account", "/console", "/console/api-keys", "/console/usage", "/console/providers", "/console/settings", "/404"]) {
      expect(routeHtml(path), path).toContain('<meta name="robots" content="noindex, nofollow" />')
    }
    const publicDescriptions = new Set(publicRoutes.map((route) => getMetaDescription(routeHtml(route.path))))
    expect(publicDescriptions.size).toBe(publicRoutes.length)
  })

  test("CSP hash matches the JSON-LD script on every page and the deployment configs", () => {
    const cspFile = JSON.parse(read("csp-hashes.json")) as { csp: string; scriptHashes: string[] }
    expect(cspFile.scriptHashes).toHaveLength(1)
    const [scriptHash] = cspFile.scriptHashes
    expect(scriptHash).toMatch(/^sha256-[A-Za-z0-9+/]+=*$/)
    expect(cspFile.csp).toContain(`script-src 'self' '${scriptHash}'`)
    expect(cspFile.csp).not.toContain("unsafe-inline")
    expect(cspFile.csp).not.toContain("unsafe-eval")
    expect(cspFile.csp).toContain("object-src 'none'")
    expect(cspFile.csp).toContain("frame-ancestors 'none'")
    expect(cspFile.csp).toContain("base-uri 'self'")
    expect(cspFile.csp).toContain("form-action 'self'")
    expect(cspFile.csp).toContain("connect-src 'self' https://api.github.com")

    for (const path of prerenderPaths) {
      const html = routeHtml(path)
      const { raw } = jsonLdFrom(html)
      const digest = createHash("sha256").update(raw, "utf8").digest("base64")
      expect(`sha256-${digest}`, path).toBe(scriptHash!)
      const scripts = scriptTags(html)
      const jsonLd = scripts.filter((tag) => tag.startsWith('<script type="application/ld+json">'))
      expect(jsonLd, path).toHaveLength(1)
      const executable = scripts.filter((tag) => !tag.startsWith('<script type="application/ld+json">'))
      for (const tag of executable) {
        expect(tag, path).toMatch(/^<script type="module" crossorigin src="\/static\/index-[A-Za-z0-9_-]+\.js"><\/script>$/)
      }
      expect(html, path).not.toMatch(/<script[^>]+src="https?:/)
    }

    const htaccess = read(".htaccess")
    expect(htaccess).toContain(`script-src 'self' '${scriptHash}'`)
    expect(htaccess).not.toContain("__CSP__")
    expect(htaccess).toContain("ErrorDocument 404 /404.html")
    expect(htaccess).toContain("<IfModule mod_headers.c>")
    expect(htaccess).toContain("X-Content-Type-Options")
    expect(htaccess).toContain("Strict-Transport-Security")
    const cspBlocked = htaccess.match(/<Files "csp-hashes\.json">([\s\S]*?)<\/Files>/)
    expect(cspBlocked).not.toBeNull()
    expect(cspBlocked![1]).toContain("Require all denied")
  })

  test("serves the exact hero copy and honest status content on the home page", () => {
    const home = routeHtml("/")
    expect(home).toContain("<h1>Build Anything. Think Beyond Code.</h1>")
    expect(home).toContain("UMBA CODE brings AI-powered development, intelligent agents and modern developer tools into one unified workspace.")
    expect(home).toContain("Download UMBA CODE")
    expect(home).toContain("Explore Documentation")
    expect(home).toContain("Get Started Free")
    for (const link of ['href="/download"', 'href="/docs"', 'href="/models"', 'href="/developers"', 'href="/pricing"', 'href="/account"', 'href="/console"']) {
      expect(home).toContain(link)
    }
    expect(home).toContain("No Chrome extension package in this repository branch")
    expect(home).toContain("No public releases or tags yet")
    expect(home).toContain("OpenCode")
    expect(home).toContain("GitHub")
  })

  test("includes all pages and documentation structure in static HTML", () => {
    const download = routeHtml("/download")
    expect(download).toContain("zero releases and zero tags")
    expect(download).toContain("Coming soon")
    expect(download).toContain("View all releases on GitHub")
    expect(download).toContain('rel="noopener noreferrer"')
    expect(download).not.toContain("placeholder-download.exe")

    const docsIndex = routeHtml("/docs")
    for (const doc of docs) {
      expect(docsIndex).toContain(`href="/docs/${doc.slug}"`)
      expect(docsIndex).toContain(doc.title)
    }
    expect(docsIndex).toContain("Search documentation")

    const intro = routeHtml("/docs/introduction")
    expect(intro).toContain('aria-label="Breadcrumb"')
    expect(intro).toContain('href="/docs/getting-started"')
    expect(intro).toContain("doc-next")
    expect(intro).not.toContain("doc-prev")
    const faq = routeHtml("/docs/faq")
    expect(faq).toContain('href="/docs/troubleshooting"')
    expect(faq).not.toContain("doc-next")
    const gettingStarted = routeHtml("/docs/getting-started")
    const codeBlocks = gettingStarted.match(/class="copy-button/g)?.length ?? 0
    expect(codeBlocks).toBeGreaterThan(0)
    const apiKeys = routeHtml("/docs/api-keys")
    expect(apiKeys).toContain("llm:read")
    expect(apiKeys).toContain("one-time")

    const models = routeHtml("/models")
    expect(models).toContain("OpenRouter")
    expect(models).toContain("Verified 20 December 2026")
    expect(models).toContain("GitHub Models")
    expect(stripComments(models)).toContain("Showing 11 of 11 access options")
    expect(models).toContain("Free trial credits")
    expect(models).toContain("Paid API")

    const freeAi = routeHtml("/free-ai")
    expect(freeAi).toContain("UMBA Account does not include third-party AI access or credits")
    expect(freeAi).toContain("bring your own")
    expect(freeAi.toLowerCase()).toContain("byok")

    const account = routeHtml("/account")
    expect(account).toContain("Checking for an active UMBA Account session")
    expect(account).toContain("/api/auth/get-session")
    expect(account).toContain("not third-party AI credits")

    for (const path of consoleRoutes) {
      expect(routeHtml(path), path).toContain("Checking your UMBA Account session")
    }
    const consoleOverview = routeHtml("/console")
    expect(consoleOverview).toContain("Developer Console")
    expect(consoleOverview).toContain("GET /api/auth/get-session")

    const developers = routeHtml("/developers")
    expect(developers).toContain("/api/umba/me")
    expect(developers).toContain("/api/umba/keys")
    expect(developers).toContain("llm:read")

    const report = routeHtml("/legal/licenses")
    expect(report).toContain("MIT")
    expect(report).toContain("OpenCode")
    expect(report).toContain("BackAI")
  })

  test("never ships client code that writes browser storage, cookies or analytics", () => {
    const staticFiles = readdirSync(join(dist, "static"))
    const jsFiles = staticFiles.filter((file) => file.endsWith(".js"))
    const cssFiles = staticFiles.filter((file) => file.endsWith(".css"))
    expect(jsFiles).toHaveLength(1)
    expect(cssFiles).toHaveLength(1)
    const js = readFileSync(join(dist, "static", jsFiles[0]!), "utf8")
    expect(js.length).toBeGreaterThan(100_000)
    expect(js).not.toMatch(/\.(?:localStorage|sessionStorage)\b/)
    expect(js).not.toMatch(/document\.cookie\s*=/)
    expect(js).not.toMatch(/indexedDB/)
    expect(js).not.toMatch(/gtag\(|googletagmanager|google-analytics|plausible\.io|posthog|segment\.(?:com|io)|mixpanel|hotjar|clarity\.ms/i)
    expect(js).toContain("/api/auth/get-session")
    expect(js).toContain("/api/auth/sign-in/email")
    expect(js).toContain("/api/umba/keys")
    expect(js).toContain("https://api.github.com/repos/ivonexauce/UMBA-CODE-V1/releases")
  })

  test("writes sitemap.xml, robots.txt, manifest and all referenced assets", () => {
    const sitemap = read("sitemap.xml")
    expect(sitemap).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(sitemap.match(/<url>/g)).toHaveLength(31)
    expect(sitemap).toContain("<loc>https://code.umbaconsulting.com/</loc>")
    expect(sitemap).toContain("<lastmod>2026-12-20</lastmod>")
    expect(sitemap).not.toContain("<loc>https://code.umbaconsulting.com/account")
    expect(sitemap).not.toContain("<loc>https://code.umbaconsulting.com/console")
    expect(sitemap).not.toContain("404")

    const robots = read("robots.txt")
    expect(robots).toContain("User-agent: *")
    expect(robots).toContain("Disallow: /account")
    expect(robots).toContain("Disallow: /console")
    expect(robots).toContain("Sitemap: https://code.umbaconsulting.com/sitemap.xml")

    const manifest = JSON.parse(read("site.webmanifest")) as { icons: { src: string }[]; start_url: string }
    expect(manifest.start_url).toBe("/")
    for (const icon of manifest.icons) {
      const file = join(dist, icon.src.replace(/^\//, ""))
      expect(existsSync(file)).toBe(true)
      expect(statSync(file).size).toBeGreaterThan(100)
    }

    const home = routeHtml("/")
    const assetRefs = new Set(Array.from(home.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)).map((match) => match[1]!))
    expect(assetRefs.size).toBeGreaterThan(2)
    for (const asset of assetRefs) {
      const file = join(dist, asset)
      expect(existsSync(file), asset).toBe(true)
      expect(statSync(file).size, asset).toBeGreaterThan(100)
    }
    const screenshots = readdirSync(join(dist, "assets/screenshots")).filter((file) => file.endsWith(".webp"))
    expect(screenshots).toHaveLength(7)
    expect(existsSync(join(dist, "apple-touch-icon.png"))).toBe(true)
    for (const forbidden of [".htaccess", "csp-hashes.json"]) {
      expect(home).not.toContain(forbidden)
    }
  })

  test("404.html is a real not-found page with navigation back to the site", () => {
    const notFound = read("404.html")
    expect(notFound).toContain("<title>Page not found — UMBA CODE</title>")
    expect(notFound).toContain('content="noindex, nofollow"')
    expect(notFound).toContain("The requested page was not found")
    expect(notFound).toContain('href="/"')
    expect(notFound).toContain('href="/docs"')
  })
})

function routeHtmlPath(path: string): string {
  if (path === "/404") return "404.html"
  if (path === "/") return "index.html"
  return join(path.slice(1), "index.html")
}

function stripComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "")
}

function getMetaDescription(html: string): string {
  const match = html.match(/<meta name="description" content="([^"]+)"/)
  return match?.[1] ?? ""
}

function prerenderRouteFiles(): string[] {
  const routes: string[] = []
  function walk(dir: string, prefix: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name === "index.html") {
        routes.push(prefix === "" ? "/" : prefix)
      } else if (entry.isDirectory() && !["assets", "static", "brand", "screenshots"].includes(entry.name)) {
        walk(join(dir, entry.name), `${prefix}/${entry.name}`)
      }
    }
  }
  walk(dist, "")
  return routes.sort()
}
