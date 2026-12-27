# Phase 7 — Website Architecture

Date: 2026-12-22
Target production URL: `https://code.umbaconsulting.com`
Package: `services/website/` (workspace name `@umba/website`)
Live deployment observed: Hostinger Node.js Web App (`platform: hostinger`, `server: hcdn`), HTTP/2 200 with valid HTTPS.

## 1. Purpose and scope

The website is the public product site, documentation portal, download centre, model directory, and UMBA Account / Developer Console front end for UMBA CODE. It is a separate workspace package and does not bundle or modify the desktop binary or gateway runtime.

The original website implementation existed on `website-release-phase2` (`7cad05dc6f`, source base feature commit `484ada153e`, deployed commit reported as `2c6adcda8f`). Phase 7 integrated that branch into the hardened lineage rather than rebuilding it. `Chrome Extension Prompt.txt` was not present on disk or in Git; the assignment text and existing website reports were used as the specification (see `PHASE_7_REPOSITORY_BASELINE.md` §9).

## 2. Technology stack

| Layer | Implementation |
|---|---|
| Build | Vite 7.3.8 (upgraded from 7.3.7 during Phase 7) |
| UI | React 19.3.1 + React DOM 19.3.1, TypeScript 6.0.3 |
| Routing | Lightweight client history router (`src/router.tsx`, `src/App.tsx`) with server prerender |
| Rendering | Vite client build + Vite SSR build + `script/prerender.ts` writes static HTML for every route |
| Styling | Local CSS design system (`src/styles/`) with tokens, layout, page and console styles |
| Tests | Bun test runner (`bun test`) with happy-dom and a real local `server.mjs` / contract fixture gateway; Playwright Core browser script exists for manual evidence |
| Production server | `server.mjs` (plain Node ESM, Node >= 20.19, zero runtime npm dependencies) |
| Fonts/assets | Local only; brand marks and real desktop screenshots under `public/assets/` |
| Analytics / storage | None; no third-party scripts, no `localStorage`/`sessionStorage` persistence |

Root workspace dependencies were added to `bun.lock` in Phase 7 so `bun install --frozen-lockfile` works from a clean checkout.

## 3. Directory layout

```
services/website/
├── package.json              # scripts: dev, build, start, preview, test, test:browser, typecheck
├── server.mjs                # production static server + optional /api/* gateway proxy
├── script/prerender.ts       # writes prerendered HTML, 404, sitemap, robots, CSP hashes, .htaccess
├── hosting/htaccess.template # Apache/LiteSpeed static hosting equivalent headers
├── public/                   # brand assets, screenshots, manifest, favicon, robots
├── src/
│   ├── App.tsx, main.tsx, entry-server.tsx, router.tsx
│   ├── components/           # Layout, Icon, UI primitives
│   ├── data/                 # site metadata, docs articles, models, developer references
│   ├── lib/                  # API client, SEO helpers, releases, docs search, formatting
│   ├── pages/                # Home, Download, Docs, Developers, Models, FreeAI, Account, Console*, Pricing, Info
│   └── styles/
├── test/                     # unit, prerender, server, account/console, content, workspace tests
└── dist/                     # committed prerendered production output (61 tracked files before Phase 7)
```

`dist/` is intentionally tracked because the Hostinger `Other` framework preset exposes no editable build command and publishes the checked-in build. Any source change requires `bun run build` and committing the regenerated `dist/`.

## 4. Routes

Prerender writes **41 HTML routes plus `404.html`**, plus `sitemap.xml`, `robots.txt`, `csp-hashes.json`, and `.htaccess`.

Public, indexable routes:

- `/` — home
- `/download` — download centre (live GitHub Releases API, zero-release state)
- `/docs` and 20 `/docs/:slug` articles
- `/developers` — API/developer reference
- `/models` — model directory
- `/free-ai` — BYOK / free AI guide
- `/pricing` — pricing and non-commercial/status disclosures
- `/about`, `/legal/privacy`, `/legal/terms`, `/legal/licenses`

Private, `noindex, nofollow` routes:

- `/account` — UMBA Account sign-in/sign-up/session/sign-out
- `/console` and 9 console sections: overview, organizations, projects, API keys, AI providers, models, usage, documentation, settings

Unknown paths return `404.html` with status 404 and `no-store`.

## 5. Rendering and build pipeline

`bun run build`:

1. `vite build` builds the client into `dist/` (`assetsDir: "static"`).
2. `vite build --ssr src/entry-server.tsx --outDir .ssr --emptyOutDir` builds the SSR renderer.
3. `bun script/prerender.ts` renders each route to static HTML with route-specific head metadata and JSON-LD, copies public assets, writes `404.html`, `sitemap.xml`, `robots.txt`, `csp-hashes.json`, and `.htaccess`.

If `dist/` is missing at server start, `server.mjs` attempts a one-time build from its own directory. In normal Hostinger deployment the committed `dist/` is present and no build is required on the platform.

## 6. Production server security model (`server.mjs`)

Stack:

- Node built-ins only: `node:http`, `node:child_process`, `node:fs`, `node:path`, `node:url`.
- Serves files only from `UMBA_DIST_DIR` (default `dist/`), with canonical path resolution and path traversal rejection.
- Clean history URL lookup order: exact file → `.html` → `/index.html` in directory → `404.html`.

Headers applied to every response:

- `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'sha256-<prerendered JSON-LD hash>'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://api.github.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS

Caching/indexing:

- HTML: `no-cache`; private routes (`/account`, `/console*`): `private, no-store`; 404: `no-store`
- `/static/*` hashed assets: `public, max-age=31536000, immutable`
- Other static assets: `public, max-age=3600`
- `/account`, `/console*`, 404, and sitemap-internal paths receive appropriate `X-Robots-Tag` (`noindex, nofollow` on private/404)

`hosting/htaccess.template` provides Apache/LiteSpeed equivalents for static-only hosting and denies access to `csp-hashes.json`.

## 7. Optional `/api/*` proxy

When `UMBA_GATEWAY_ORIGIN` is set (HTTPS, or HTTP only for localhost):

- Proxies same-origin `/api/*` requests to the gateway origin over `http`/`https`.
- Forwards `accept`, `authorization`, `content-type`, `cookie`, `user-agent`, `x-forwarded-for`.
- Strips `Domain=` from upstream `Set-Cookie` so cookies stay host-only.
- Forces `Cache-Control: no-store` on proxy responses and remaps same-origin `Location` headers.
- Rejects non-GET requests with a cross-origin `Origin` header with 403.
- Caps request body at 4 MiB (413) and upstream wait at 30 seconds (504).
- Without `UMBA_GATEWAY_ORIGIN`, `/api/*` returns HTTP 503 `GATEWAY_NOT_CONFIGURED` and the UI shows honest unavailability states instead of simulating auth or data.

Frontend API surface (`src/lib/api.ts`):

- Better Auth via same-origin `/api/auth/get-session`, `/api/auth/sign-in/email`, `/api/auth/sign-up/email`, `/api/auth/sign-out`
- Gateway API: `/api/umba/me`, `/api/umba/models`, `/api/umba/health`
- Workspaces/projects: `/api/umba/workspaces`, `/api/umba/workspaces/:id/projects`
- API keys: `/api/umba/keys`, `/api/umba/keys/:id`
- Providers: `/api/umba/workspaces/:id/providers`, `/api/umba/workspaces/:id/providers/:providerId`

No fake authentication, token storage, or placeholder console data is implemented. Where the gateway has no endpoint (organizations/RBAC, usage history, project rename/delete), the UI displays an explicit unavailable state.

## 8. Hosting topology

```
GitHub ivonexauce/UMBA-CODE-V1 (selected branch)
        │  Hostinger GitHub connection (user-managed)
        ▼
Hostinger Node.js Web App at code.umbaconsulting.com
        │  Entry: services/website/server.mjs, committed dist/
        │  Env: PORT/HOST (provided), optional UMBA_DIST_DIR, UMBA_GATEWAY_ORIGIN
        ▼
Browser ── static dist/ + security headers
        └─ same-origin /api/* ──(proxy)──> UMBA Gateway origin (optional)
```

The live check on 2026-12-22 returned HTTP/2 200 with the expected CSP, `x-frame-options: DENY`, HSTS, COOP, cache and robots headers from `server.mjs`; Hostinger's edge adds `content-security-policy: upgrade-insecure-requests` as a second CSP header and serves via `hcdn`.

## 9. Dependency changes in Phase 7

- Added the missing `services/website` workspace entry to `bun.lock`.
- Upgraded `services/website`'s Vite from 7.3.7 to 7.3.8 to address the critical Vite dev-server advisory (`>=7.0.0 <7.3.8`).
- Rebuilt and committed the resulting `dist/` (new JS asset hash; 41 routes + 404).
- Residual `bun audit` findings in other workspaces/dev tooling are recorded in `PHASE_7_TEST_AND_BUILD_EVIDENCE.md`.
