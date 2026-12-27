import { Layout } from "./components/Layout"
import { consoleNav } from "./data/site"
import { getDoc } from "./data/docs"
import { normalizePath } from "./lib/format"
import { AccountPage } from "./pages/Account"
import { ConsolePage } from "./pages/Console"
import { DevelopersPage } from "./pages/Developers"
import { DocPage, DocsIndexPage } from "./pages/Docs"
import { DownloadPage } from "./pages/Download"
import { FreeAIPage } from "./pages/FreeAI"
import { HomePage } from "./pages/Home"
import { AboutPage, LicensesPage, NotFoundPage, PrivacyPage, TermsPage } from "./pages/Info"
import { ModelsPage } from "./pages/Models"
import { PricingPage } from "./pages/Pricing"

function renderRoute(path: string) {
  if (path === "/") return <HomePage />
  if (path === "/download") return <DownloadPage />
  if (path === "/docs") return <DocsIndexPage />
  if (path.startsWith("/docs/")) {
    const slug = path.slice("/docs/".length)
    if (slug && getDoc(slug)) return <DocPage slug={slug} />
    return <NotFoundPage />
  }
  if (path === "/developers") return <DevelopersPage />
  if (path === "/models") return <ModelsPage />
  if (path === "/free-ai") return <FreeAIPage />
  if (path === "/pricing") return <PricingPage />
  if (path === "/account") return <AccountPage />
  if (path === "/console" || consoleNav.some((item) => item.href === path)) return <ConsolePage path={path} />
  if (path === "/about") return <AboutPage />
  if (path === "/legal/privacy") return <PrivacyPage />
  if (path === "/legal/terms") return <TermsPage />
  if (path === "/legal/licenses") return <LicensesPage />
  return <NotFoundPage />
}

export function App({ path }: { path: string }) {
  return <Layout>{renderRoute(normalizePath(path))}</Layout>
}
