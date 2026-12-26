import { useEffect, useState, type ReactNode } from "react"
import { Link, isExternalHref, useRouter } from "../router"
import { footerSections, primaryNav, SITE_NAME } from "../data/site"
import { Icon } from "./Icon"

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("light")
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (touched) return
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setTheme("dark")
    }
  }, [touched])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function toggle() {
    setTouched(true)
    setTheme((current) => (current === "dark" ? "light" : "dark"))
  }

  const nextLabel = theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
  return (
    <button type="button" className="icon-button" onClick={toggle} aria-label={nextLabel} title={nextLabel}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
    </button>
  )
}

function Header() {
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    setMenuOpen(false)
  }, [router.path])

  useEffect(() => {
    if (!menuOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [menuOpen])

  const isCurrent = (href: string) => {
    if (href === "/") return router.path === "/"
    return router.path === href || router.path.startsWith(`${href}/`)
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link to="/" className="brand" aria-label="UMBA CODE home">
          <img src="/assets/brand/mark-192.png" alt="" width={36} height={36} className="brand-mark" />
          <span className="brand-text">
            <span className="brand-name">{SITE_NAME}</span>
            <span className="brand-sub">by UMBA Consulting Engineers</span>
          </span>
        </Link>

        <nav className="primary-nav" aria-label="Primary">
          {primaryNav.map((item) => (
            <Link key={item.href} to={item.href} className="nav-link" aria-current={isCurrent(item.href) ? "page" : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="header-actions">
          <Link to="/account" className="btn btn-sm btn-ghost header-signin">
            Sign in
          </Link>
          <Link to="/console" className="btn btn-sm btn-primary header-console">
            Developer Console
          </Link>
          <ThemeToggle />
          <button
            type="button"
            className="icon-button menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name={menuOpen ? "close" : "menu"} size={20} />
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div className="mobile-nav" id="mobile-navigation">
          <nav className="container mobile-nav-inner" aria-label="Mobile primary">
            {primaryNav.map((item) => (
              <Link key={item.href} to={item.href} className="mobile-nav-link" aria-current={isCurrent(item.href) ? "page" : undefined}>
                {item.label}
                <Icon name="chevron-right" size={16} />
              </Link>
            ))}
            <div className="mobile-nav-divider" />
            <Link to="/account" className="mobile-nav-link">
              UMBA Account
              <Icon name="chevron-right" size={16} />
            </Link>
            <Link to="/console" className="mobile-nav-link">
              Developer Console
              <Icon name="chevron-right" size={16} />
            </Link>
            <Link to="/download#browser-extension" className="mobile-nav-link">
              Browser Extension status
              <Icon name="chevron-right" size={16} />
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  )
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <div className="footer-brand-head">
            <img src="/assets/brand/mark-192.png" alt="" width={34} height={34} />
            <span className="footer-brand-name">{SITE_NAME}</span>
          </div>
          <p>
            AI-powered development, intelligent agents and modern developer tools in one open-source, desktop-first workspace from UMBA
            Consulting Engineers.
          </p>
          <p className="footer-meta">
            MIT licensed · No analytics · No third-party scripts
          </p>
        </div>

        {footerSections.map((section) => (
          <div className="footer-col" key={section.title}>
            <h2 className="footer-title">{section.title}</h2>
            <ul>
              {section.links.map((link) => {
                const external = isExternalHref(link.href)
                return (
                  <li key={`${section.title}-${link.href}`}>
                    {external ? (
                      <a href={link.href} target="_blank" rel="noopener noreferrer">
                        {link.label}
                      </a>
                    ) : (
                      <Link to={link.href}>{link.label}</Link>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="container footer-bottom">
        <p>© 2026 UMBA Consulting Engineers. UMBA CODE source is released under the MIT License.</p>
        <p>
          Built on the open-source{" "}
          <a href="https://github.com/anomalyco/opencode" target="_blank" rel="noopener noreferrer">
            OpenCode
          </a>{" "}
          engine. Independent distribution — not affiliated with or endorsed by the OpenCode team.
        </p>
      </div>
    </footer>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <Header />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </div>
  )
}
