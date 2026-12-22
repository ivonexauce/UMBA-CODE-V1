export const SITE_URL = "https://code.umbaconsulting.com"
export const SITE_NAME = "UMBA CODE"
export const SITE_TAGLINE = "Build Anything. Think Beyond Code."
export const SITE_DESCRIPTION =
  "UMBA CODE brings AI-powered development, intelligent agents and modern developer tools into one unified workspace."
export const SITE_UPDATED = "2026-12-20"
export const SITE_UPDATED_LABEL = "20 December 2026"

export const REPO_URL = "https://github.com/ivonexauce/UMBA-CODE-V1"
export const RELEASES_URL = `${REPO_URL}/releases`
export const RELEASES_API_URL = "https://api.github.com/repos/ivonexauce/UMBA-CODE-V1/releases?per_page=30"
export const ISSUES_URL = `${REPO_URL}/issues`
export const COMPANY_URL = "https://umbaconsulting.com"

export const OPENCODE_URL = "https://github.com/anomalyco/opencode"
export const BACKAI_URL = "https://github.com/Agent-Field/BackAI"

export const PROVIDER_VERIFIED_DATE = "2026-12-20"
export const PROVIDER_VERIFIED_LABEL = "20 December 2026"

export interface NavItem {
  label: string
  href: string
}

export const primaryNav: NavItem[] = [
  { label: "Product", href: "/" },
  { label: "Download", href: "/download" },
  { label: "Documentation", href: "/docs" },
  { label: "Models", href: "/models" },
  { label: "Developers", href: "/developers" },
  { label: "Pricing", href: "/pricing" },
]

export interface FooterSection {
  title: string
  links: NavItem[]
  external?: boolean[]
}

export const footerSections: FooterSection[] = [
  {
    title: "Product",
    links: [
      { label: "UMBA CODE", href: "/" },
      { label: "Download", href: "/download" },
      { label: "Documentation", href: "/docs" },
      { label: "Features", href: "/#features" },
      { label: "Models", href: "/models" },
      { label: "Browser Extension", href: "/download#browser-extension" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Developer Portal", href: "/developers" },
      { label: "API Reference", href: "/developers#api-reference" },
      { label: "API Keys", href: "/docs/api-keys" },
      { label: "GitHub", href: REPO_URL },
      { label: "Free AI Guide", href: "/free-ai" },
    ],
    external: [false, false, false, true, false],
  },
  {
    title: "Company",
    links: [
      { label: "UMBA Consulting Engineers", href: COMPANY_URL },
      { label: "About", href: "/about" },
      { label: "Contact", href: "/about#contact" },
    ],
    external: [true, false, false],
  },
  {
    title: "Account",
    links: [
      { label: "UMBA Account", href: "/account" },
      { label: "Developer Console", href: "/console" },
      { label: "Sign in", href: "/account#sign-in" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/legal/privacy" },
      { label: "Terms of Service", href: "/legal/terms" },
      { label: "Open-source licenses", href: "/legal/licenses" },
    ],
  },
]

export const consoleNav = [
  { label: "Overview", href: "/console", icon: "overview" },
  { label: "Organizations", href: "/console/organizations", icon: "organizations" },
  { label: "Projects", href: "/console/projects", icon: "projects" },
  { label: "API Keys", href: "/console/api-keys", icon: "key" },
  { label: "AI Providers", href: "/console/providers", icon: "provider" },
  { label: "Models", href: "/console/models", icon: "models" },
  { label: "Usage", href: "/console/usage", icon: "usage" },
  { label: "Documentation", href: "/console/documentation", icon: "docs" },
  { label: "Account Settings", href: "/console/settings", icon: "settings" },
] as const

export type ConsoleNavItem = (typeof consoleNav)[number]

export function consoleSection(path: string): ConsoleNavItem {
  const normalized = path === "/console/" ? "/console" : path.replace(/\/+$/, "")
  return consoleNav.find((item) => item.href === normalized) ?? consoleNav[0]!
}
