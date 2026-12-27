# UMBA CODE Website — Acceptance Report

Target: `https://code.umbaconsulting.com`
Branch: `feature/umba-code-website`
Worktree: `/Users/umbaconsultingengineers/UMBA-CODE-V1-website`
Commit base: `f9ce7de3cc` (Phase 3 closeout)
Status: Deployed live and verified at `https://code.umbaconsulting.com` (deployment commit `2c6adcda8f`)

This report covers the complete website implementation: architecture, pages, assets, test results, build status, Hostinger deployment guidance, branch/commit status, and known blockers.

---

## 1. Architecture

| Layer | Technology |
|---|---|
| Build tool | Vite 7.3.7 |
| UI framework | React 19.3.1 + TypeScript |
| Router | Lightweight custom history router (`src/router.tsx`) |
| Rendering | Client-side hydration + server-side prerender (`script/prerender.ts`) |
| Styling | Custom CSS design system (`src/styles/{tokens,layout,pages-*,console}.css`) |
| Production server | `server.mjs` (plain ESM, Node 20+) |
| Fonts | Local only (no Google Fonts or external fonts) |
| Analytics | None (no third-party scripts) |
| Storage | No `localStorage`/`sessionStorage` usage anywhere (theme and auth are in-memory) |
| Cookies | None set by the website itself (only backend session cookies via proxy) |

Build output (verified):
- `dist/static/index-DS5WIhJM.js` — 533.32 kB / gzip 153.12 kB
- `dist/static/index-yDnjUYBQ.css` — 65.97 kB / gzip 12.44 kB
- CSP script hash: `sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=`

Build warnings (reviewed, non-fatal):
- JS chunk >500 kB — reviewed, acceptable
- Missing `@tsconfig/bun/tsconfig.json` base config — harmless

Dependency direction (preserved): Schema → Core → Protocol → Server. Client depends on Schema and Protocol only.

---

## 2. Pages and routes (42 prerendered: 41 + 404)

### Public routes (31 in sitemap)

| Route | Title | Indexing |
|---|---|---|
| `/` | Home — Build Anything. Think Beyond Code. | index |
| `/download` | Download Centre | index |
| `/docs` | Documentation index (20 sections) | index |
| `/docs/:slug` | 20 doc articles | index |
| `/models` | Models directory | index |
| `/developers` | Developers / API reference | index |
| `/free-ai` | Free AI / BYOK strategy | index |
| `/pricing` | Pricing | index |
| `/about` | About | index |
| `/legal/privacy` | Privacy | index |
| `/legal/terms` | Terms | index |
| `/legal/licenses` | Licenses | index |

### No-index routes (`/account`, `/console*`)

| Route | Indexing |
|---|---|
| `/account` | noindex, nofollow |
| `/console` (Overview) | noindex, nofollow |
| `/console/organizations` | noindex, nofollow |
| `/console/projects` | noindex, nofollow |
| `/console/api-keys` | noindex, nofollow |
| `/console/providers` | noindex, nofollow |
| `/console/models` | noindex, nofollow |
| `/console/usage` | noindex, nofollow |
| `/console/documentation` | noindex, nofollow |
| `/console/settings` | noindex, nofollow |

### SEO
- Per-route title, description, canonical URL, robots, Open Graph, Twitter card
- Site-wide JSON-LD `@graph` (WebSite, Organization, SoftwareApplication) with `<` escaped as `\u003c`
- OG/Twitter image: `/assets/brand/mark-512.png`
- `sitemap.xml` lists 31 public URLs
- `robots.txt` disallows `/account` and `/console`
- All 42 routes have unique titles and descriptions
- CSP hash validated against JSON-LD and `.htaccess`

---

## 3. Page-by-page status

### Home (`/`)
- Hero headline: `Build Anything. Think Beyond Code.` (exact)
- Supporting text: `UMBA CODE brings AI-powered development, intelligent agents and modern developer tools into one unified workspace.` (exact)
- CTAs: Download UMBA CODE, Explore Documentation, Get Started Free
- Product UI showcase, real desktop screenshots, extension preview (honest: unavailable)
- AI/agent capabilities, supported models, ecosystem, security/privacy, open source, community/GitHub

### Download Centre (`/download`)
- GitHub Releases is source of truth; fetches `api.github.com/repos/ivonexauce/UMBA-CODE-V1/releases?per_page=30` from browser
- Zero releases state: `zero releases and zero tags`, platform cards `Coming soon`
- `View all releases on GitHub` link to real URL
- Rate-limit error state with direct GitHub link
- Platform filter: Auto / macOS / Windows / Linux
- OS auto-detection + manual choice
- Asset table: artifact, platform, architecture, type, format, size, download link
- Checksum and signature verification links
- Release notes, pre-release badges, published dates
- Requirements: Bun 1.4.4 pinned, Rust toolchain, Docker Compose, Node.js 20.19+
- Extension section: no Chrome extension / Browser Bridge package (honest)
- All links verified real; no invented links

### Documentation (`/docs`, 20 sections)
- Searchable index with live results, no-results state
- Sidebar navigation, breadcrumbs (Home → Docs → Article), prev/next pagination
- Code examples with copy buttons, mobile nav
- Version/date info (`SITE_UPDATED = 2026-12-20`)
- Documents only implemented/verified behavior with explicit limitations
- Includes `important("An account is not an AI allowance")` callout in `/docs/umba-account`

### Models Directory (`/models`)
- Searchable and filterable by category
- 11 directory entries across 5 categories: open-source, free-hosted, free-trial, limited-free-tier, paid
- Category counts, dated sources, caveats
- Retired services listed separately (GitHub Models)
- Provider eligibility/quotas/regions verified from official docs with last-verified dates
- No invented figures; limited quotas not called unlimited
- External source links with `target="_blank"` and `rel="noopener noreferrer"`

### Free AI (`/free-ai`)
- BYOK-first strategy
- UMBA Account does NOT grant third-party provider access or quotas
- Platform vs third-party limits explained

### UMBA Account (`/account`)
- Reuses existing BackAI / Better Auth gateway flow (`/api/auth/*`)
- Sign in / sign up with email + password
- Session details, sign out
- No new identity system or endpoints
- No untested flows claimed

### Developer Console (`/console`, 9 sections)
- Overview, Organizations, Projects, API Keys, AI Providers, Models, Usage, Documentation, Account Settings
- Session cookie gate via `/api/auth/get-session` + `/api/umba/me` gate with explicit 401 sign-in-required state
- No organisations/RBAC/member API — explicit unavailable state
- No usage-history API — explicit unavailable state
- No project deletion/rename/share — read-only states

#### API Keys (`/console/api-keys`)
- Create with name (1–80 chars), project/workspace, permissions, expiry
- One-time secret shown once at creation (`value`/`api_key`/`key` extraction)
- Copy-once button, masked display (`prefix…`), dismiss clears secret
- Revoke with confirmation dialog
- List shows metadata: id, prefix, name, scopes, created_at, last_used_at, expires_at, revoked_at
- No secret keys retained after creation; no localStorage storage
- Warnings when gateway omits one-time secret

#### AI Providers (`/console/providers`)
- List: provider_id, name, package, settings (masked `***last4`), models, is_active
- Create: provider_id (regex `^[a-z0-9][a-z0-9-]{0,63}$`, not reserved backai/ollama/opencode), package (regex `^@opencode/ai/providers/[a-z0-9-]+$`), optional name, settings, models
- Edit: masked secrets preserved when untouched, validate JSON settings and models
- Toggle active/inactive
- Delete with confirmation
- Mutations stop workspace engine
- Secrets AES-256-GCM at rest (gateway property)

#### Models (`/console/models`)
- Live catalog from `/api/umba/models` with id, display_name, provider, pricing
- Workspace-declared models listed separately
- `MODELS_UNAVAILABLE` (502) explicit error state, no placeholder models

#### Usage (`/console/usage`)
- Explicit unavailable state: `Usage history is not available in this gateway build`
- Distinguishes platform vs third-party usage
- No fabricated analytics

---

## 4. Assets

### Brand assets (`public/assets/brand/`)
- `mark-192.png`, `mark-512.png`, `mark-512-light.png`, `favicon-96.png`
- `apple-touch-icon.png`
- `site.webmanifest`

### Screenshots (`public/assets/screenshots/`)
Real desktop evidence: account-signin, console-signin, desktop-account, desktop-home, desktop-session, desktop-settings, desktop-streaming

All assets are local; no external image hotlinking.

---

## 5. Test results

### Unit / DOM tests (64 tests, 6 files, all passing)

| File | Tests |
|---|---|
| `test/unit.test.ts` | 21 — release parsing, OS detection, format helpers, API normalizers, docs, models, SEO |
| `test/prerender.test.ts` | 9 — all 42 routes, SEO metadata, CSP, sitemap, robots |
| `test/server.test.ts` | 13 — static server, proxy, security headers |
| `test/account-console.test.ts` | 11 — account flow, console gate, API keys |
| `test/content-pages.test.ts` | 6 — Docs search/copy, Models filter, Download states |
| `test/console-workspace.test.ts` | 4 — projects, providers (CRUD + masked secrets), models catalog, unavailable state |

Total: 64 pass, 0 fail, 2176 expect() calls.

No component or API module is mocked. Tests use:
- Real `node server.mjs` instance
- Local contract fixture gateway (labelled non-production, fictional data)
- Shared happy-dom `Window` environment
- Real fetch client with cookie-aware wrapper

### Browser verification (Playwright Core, Chromium)

All 3 viewports passed: mobile (375×812), tablet (768×1024), desktop (1280×800)

Verified: home hero, download zero-release state, docs search, models directory, account sign-in, console overview, organisations unavailable, usage unavailable, API key create/secret/copy/dismiss/revoke, provider create/edit (masked secrets preserved)/toggle/delete, models catalog, ARIA attributes, mobile nav, no console errors.

90 screenshots saved to `docs/evidence/website/` (30 per viewport).

### Type checks
- `bun run typecheck` (bun check): clean, 42 files
- `bun run typecheck:tsc` (tsc 6.0.3): clean

### Build
- `bun run build`: succeeds (prerendered 41 routes + 404, sitemap, robots, CSP hashes, .htaccess)

---

## 6. Hostinger deployment

See `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` for the full deployment guide.

Summary:
- Hostinger Node.js Web App on Web/Cloud/Agency plan
- Node 18/20/22/24, GitHub OAuth, auto-deploy, PR previews, 2 rollbacks
- Build: `bun run build` from `services/website/`
- Output: `dist/`, entry: `server.mjs`
- Env: `PORT`, `HOST`, `UMBA_DIST_DIR`, `UMBA_GATEWAY_ORIGIN`
- Custom domain: `code.umbaconsulting.com` as its own site, DNS + free SSL
- `.htaccess` template provided (conservative, no rewrite/forced HTTPS)

### Live deployment (verified 2026-12-20)
- Hostinger Node.js Web App for `code.umbaconsulting.com`: repo `ivonexauce/UMBA-CODE-V1`, branch `feature/umba-code-website`, root `services/website`, framework `Other`, Node `22.x`, runtime `Bun`, package manager `bun`, output `dist`, entry `server.mjs`
- Hostinger's Build command selector for the `Other` preset offers only `None` (it is not free-text), so the prerendered `dist/` is committed to the branch and published as-is. `server.mjs` falls back to `bun run build` if `dist/` is ever missing at startup
- DNS/SSL: `code.umbaconsulting.com` resolves to Hostinger (`91.108.106.34`, `88.222.243.213`); valid Let's Encrypt certificate; HTTP→HTTPS 301
- Live routes return 200 with real prerendered HTML: `/`, `/download/`, `/docs/`, `/models/`, `/developers/`, `/free-ai/`, `/account/`, `/console/`, `/robots.txt`, `/sitemap.xml`; unknown paths return the real `404.html` with status 404
- Security headers verified live: CSP (including JSON-LD script hash), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS
- Live browser checks (Playwright) at 375×812, 768×1024, 1280×800: correct titles/headings, CSS/JS assets 200, no console errors, no horizontal overflow, mobile navigation opens with all links; screenshots in `docs/evidence/website/live/`
- `UMBA_GATEWAY_ORIGIN` is unset: `/api/*` returns 503 `GATEWAY_NOT_CONFIGURED`, and Account/Console show honest unavailability

---

## 7. Branch and commit status

- Branch: `feature/umba-code-website` (from `f9ce7de3cc`)
- Commits: `484ada153e` (website implementation, docs, evidence), `db3f6bd17e` (production start script), `b427ac465c` / `6a48d76b9d` / `ba737a4f8a` / `4ae1ae0df4` (runtime build fallback iterations), `2c6adcda8f` (commit prerendered `dist/` so Hostinger's no-build-command preset publishes a working app, plus corrected fallback and docs)
- Branch pushed to `origin/feature/umba-code-website`; Hostinger auto-deploys each push. Latest deployment `2c6adcda8f` completed and is current
- `main` untouched at `78bd910eb3`; no PRs opened or merged; no repository visibility changes
- No DNS, nameserver, MX/SPF/DKIM/DMARC, or SSL changes made

Commits include:
- `services/website/` — all source, tests, scripts, config, assets, hosting template, and the committed prerendered `dist/`
- `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md`
- `docs/WEBSITE_ACCEPTANCE_REPORT.md`
- Browser verification screenshots under `services/website/docs/evidence/website/` (fixture gateway runs) and `services/website/docs/evidence/website/live/` (live domain runs)

Excluded (gitignored): `node_modules`, `.ssr`

---

## 8. Known limitations and blockers

### Honest limitations documented on the site
- Zero public releases/tags; Download Centre shows `Coming soon` for all platforms
- No Chrome extension / Browser Bridge package in this branch
- No organisations, teams, members, or RBAC endpoints
- No usage-history, token-count, or billing aggregation endpoint
- No project deletion, rename, or sharing
- API key secrets shown once at creation, never listed again
- No profile editing, password change, or account deletion
- No third-party AI provider access or quotas from an UMBA Account (BYOK only)

### External dependency blockers
- `UMBA_GATEWAY_ORIGIN` is not configured in the live deployment (no deployed UMBA Gateway), so `/api/*` returns 503 `GATEWAY_NOT_CONFIGURED`
- No real provider API keys or production BackAI credentials for live end-to-end checks
- Tests use a clearly labelled local contract fixture gateway (fictional data)
- Live GitHub Releases API verified separately as returning zero releases

### Existing repo release blockers (unrelated to website, not addressed here)
- No signed installers / updater feed / trust root
- BackAI Beta / pre-alpha readiness
- Full Compose / TLS / backup / billing / email flows

---

## 9. What was NOT done

- No `UMBA_GATEWAY_ORIGIN` configured and no production BackAI credentials
- No DNS/nameserver/MX/SPF/DKIM/DMARC changes
- No merge to `main`, no PR merge, no force-push, no repository visibility change
- No `.changeset` files (repo does not use Changesets)
- No changes to `services/site` (upstream site left untouched)
- No Phase 4 Chrome extension / Browser Bridge work mixed into this commit
