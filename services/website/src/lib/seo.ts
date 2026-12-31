import { docs, docsUpdatedLabel, getDoc } from "../data/docs"
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_UPDATED, SITE_UPDATED_LABEL, SITE_URL, COMPANY_URL, REPO_URL } from "../data/site"

export interface RouteMeta {
  title: string
  description: string
  canonicalPath: string
  noindex: boolean
}

const consoleTitles: Record<string, string> = {
  "/console": "Overview",
  "/console/organizations": "Organizations",
  "/console/projects": "Projects",
  "/console/api-keys": "API Keys",
  "/console/providers": "AI Providers",
  "/console/models": "Models",
  "/console/usage": "Usage",
  "/console/documentation": "Documentation",
  "/console/settings": "Account Settings",
}

const consoleDescriptions: Record<string, string> = {
  "/console": "UMBA CODE Developer Console overview: your UMBA Account session, workspaces, gateway catalog and quick links to API keys, providers and projects.",
  "/console/organizations": "Organizations in the UMBA CODE Developer Console: what the gateway does and does not expose for tenant and organization management.",
  "/console/projects": "Create and list workspaces and projects in the UMBA CODE Developer Console through real gateway workspace and project endpoints.",
  "/console/api-keys": "Create, view and revoke tenant API keys in the UMBA CODE Developer Console. One-time secrets are shown once and never stored in the browser.",
  "/console/providers": "Manage workspace AI providers in the UMBA CODE Developer Console: add provider packages, mask settings, toggle providers and delete configurations.",
  "/console/models": "Inspect the live UMBA gateway model catalog and workspace provider model declarations in the UMBA CODE Developer Console.",
  "/console/usage": "Usage in the UMBA CODE Developer Console: platform usage history is not exposed by the current gateway, and third-party provider usage lives with each provider.",
  "/console/documentation": "In-console quick reference for UMBA CODE Developer Console endpoints, API key handling and provider configuration rules.",
  "/console/settings": "Account settings in the UMBA CODE Developer Console: session details, gateway health and current account limitations.",
}

export const publicRoutes: { path: string; lastmod: string }[] = [
  { path: "/", lastmod: SITE_UPDATED },
  { path: "/download", lastmod: SITE_UPDATED },
  { path: "/docs", lastmod: SITE_UPDATED },
  ...docs.map((doc) => ({ path: `/docs/${doc.slug}`, lastmod: doc.updated })),
  { path: "/developers", lastmod: SITE_UPDATED },
  { path: "/models", lastmod: SITE_UPDATED },
  { path: "/free-ai", lastmod: SITE_UPDATED },
  { path: "/pricing", lastmod: SITE_UPDATED },
  { path: "/about", lastmod: SITE_UPDATED },
  { path: "/legal/privacy", lastmod: SITE_UPDATED },
  { path: "/legal/terms", lastmod: SITE_UPDATED },
  { path: "/legal/licenses", lastmod: SITE_UPDATED },
]

export const consoleRoutes = Object.keys(consoleTitles)

export const prerenderPaths = [
  ...publicRoutes.map((route) => route.path),
  "/account",
  ...consoleRoutes,
  "/404",
]

export function routeTitleSuffix(title: string): string {
  return title === SITE_NAME ? `${SITE_NAME} — ${SITE_TAGLINE}` : `${title} — ${SITE_NAME}`
}

export function getRouteMeta(path: string): RouteMeta {
  const normalized = path === "/" ? "/" : path.replace(/\/+$/, "") || "/"

  if (normalized === "/") {
    return {
      title: `${SITE_NAME} — ${SITE_TAGLINE}`,
      description: SITE_DESCRIPTION,
      canonicalPath: "/",
      noindex: false,
    }
  }
  if (normalized === "/download") {
    return {
      title: routeTitleSuffix("Download Centre"),
      description:
        "Download UMBA CODE installers and archives from GitHub Releases — the single source of truth for public builds. No public releases are published yet; see verified requirements and release status.",
      canonicalPath: "/download",
      noindex: false,
    }
  }
  if (normalized === "/docs") {
    return {
      title: routeTitleSuffix("Documentation"),
      description:
        "UMBA CODE documentation: getting started, desktop app, sessions and agents, workspace providers, API keys, UMBA Account, desktop authentication, gateway API, deployment, security and known limitations.",
      canonicalPath: "/docs",
      noindex: false,
    }
  }
  if (normalized.startsWith("/docs/")) {
    const doc = getDoc(normalized.slice("/docs/".length))
    if (doc) {
      return {
        title: routeTitleSuffix(`${doc.title} — Documentation`),
        description: doc.description,
        canonicalPath: `/docs/${doc.slug}`,
        noindex: false,
      }
    }
    return notFoundMeta(normalized)
  }
  if (normalized === "/developers") {
    return {
      title: routeTitleSuffix("Developers & API Reference"),
      description:
        "Build on UMBA CODE with the self-hosted UMBA Gateway HTTP API, UMBA Account auth endpoints, tenant API keys, desktop PKCE authentication and the BackAI LLM API.",
      canonicalPath: "/developers",
      noindex: false,
    }
  }
  if (normalized === "/models") {
    return {
      title: routeTitleSuffix("AI Models Directory"),
      description:
        "A dated review of free hosted inference, limited free tiers, free trial credits, paid APIs and local open-weight models — with official sources, caveats and last-verified dates.",
      canonicalPath: "/models",
      noindex: false,
    }
  }
  if (normalized === "/free-ai") {
    return {
      title: routeTitleSuffix("Free AI & BYOK Guide"),
      description:
        "UMBA CODE is BYOK-first. Learn how UMBA Account, your deployment catalog and third-party provider quotas differ, and how to evaluate AI access without invented promises.",
      canonicalPath: "/free-ai",
      noindex: false,
    }
  }
  if (normalized === "/pricing") {
    return {
      title: routeTitleSuffix("Pricing"),
      description:
        "UMBA CODE source is MIT licensed and this website sells no subscriptions. Understand what is free, what you host, and how third-party AI providers bill separately.",
      canonicalPath: "/pricing",
      noindex: false,
    }
  }
  if (normalized === "/account") {
    return {
      title: routeTitleSuffix("UMBA Account"),
      description: "Sign in to or create an UMBA Account to access the developer console. UMBA Account is identity and workspace access — not third-party AI credits.",
      canonicalPath: "/account",
      noindex: true,
    }
  }
  if (normalized === "/console" || consoleTitles[normalized]) {
    const section = consoleTitles[normalized] ?? "Overview"
    return {
      title: routeTitleSuffix(`Developer Console — ${section}`),
      description:
        consoleDescriptions[normalized] ?? "UMBA CODE Developer Console for account overview, workspaces and projects, API keys, workspace AI providers, models and settings.",
      canonicalPath: normalized,
      noindex: true,
    }
  }
  if (normalized === "/about") {
    return {
      title: routeTitleSuffix("About"),
      description:
        "About UMBA CODE: an independent open-source distribution by UMBA Consulting Engineers, built on the OpenCode engine and the BackAI foundation.",
      canonicalPath: "/about",
      noindex: false,
    }
  }
  if (normalized === "/legal/privacy") {
    return {
      title: routeTitleSuffix("Privacy Policy"),
      description: "How this UMBA CODE website handles data: no analytics, no tracking scripts, no browser storage for credentials, and same-origin auth only when you sign in.",
      canonicalPath: "/legal/privacy",
      noindex: false,
    }
  }
  if (normalized === "/legal/terms") {
    return {
      title: routeTitleSuffix("Terms of Service"),
      description: "Terms for using the UMBA CODE website and its open-source software: MIT licensed source, no paid website services, and third-party services governed by their own terms.",
      canonicalPath: "/legal/terms",
      noindex: false,
    }
  }
  if (normalized === "/legal/licenses") {
    return {
      title: routeTitleSuffix("Open-source Licenses"),
      description: "UMBA CODE copyright, MIT license text, OpenCode upstream attribution and externally fetched BackAI (Apache-2.0) licensing.",
      canonicalPath: "/legal/licenses",
      noindex: false,
    }
  }
  return notFoundMeta(normalized)
}

function notFoundMeta(path: string): RouteMeta {
  return {
    title: routeTitleSuffix("Page not found"),
    description: "The requested page was not found on code.umbaconsulting.com.",
    canonicalPath: path,
    noindex: true,
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function canonicalUrl(path: string): string {
  return path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`
}

export const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      inLanguage: "en",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "UMBA Consulting Engineers",
      url: COMPANY_URL,
      brand: { "@type": "Brand", name: SITE_NAME },
      sameAs: [REPO_URL],
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#software`,
      name: SITE_NAME,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "macOS, Windows, Linux (CI builds passed; public installers not yet published)",
      description: SITE_DESCRIPTION,
      url: `${SITE_URL}/download`,
      license: "https://opensource.org/license/mit",
      isAccessibleForFree: true,
      softwareVersion: "V1 development preview",
      author: { "@id": `${SITE_URL}/#organization` },
    },
  ],
}

export const structuredDataScript = JSON.stringify(structuredData).replace(/</g, "\\u003c")

export function renderHead(path: string): string {
  const meta = getRouteMeta(path)
  const canonical = canonicalUrl(meta.canonicalPath)
  const image = `${SITE_URL}/assets/brand/mark-512.png`
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta name="robots" content="${meta.noindex ? "noindex, nofollow" : "index, follow"}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:locale" content="en_GB" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<script type="application/ld+json">${structuredDataScript}</script>`,
  ]
  return tags.join("\n    ")
}

export function renderSitemap(): string {
  const urls = publicRoutes
    .map((route) => {
      const loc = canonicalUrl(route.path).replace(/&/g, "&amp;")
      return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${route.lastmod}</lastmod>\n  </url>`
    })
    .join("\n")
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

export function renderRobots(): string {
  return `User-agent: *\nAllow: /\nDisallow: /account\nDisallow: /console\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
}

export const siteUpdatedLabel = SITE_UPDATED_LABEL
export const docsUpdatedDateLabel = docsUpdatedLabel
