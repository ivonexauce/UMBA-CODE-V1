# UMBA CODE Website — Hostinger Deployment Guide

Target: `https://code.umbaconsulting.com`
Source: `services/website/` in the `ivonexauce/UMBA-CODE-V1` repository
Branch: `feature/umba-code-website`

This document describes how to deploy the UMBA CODE public website to Hostinger via GitHub-connected deployment. It records verified Hostinger plan capabilities, unresolved items, and the steps required before production deployment.

**No production deployment, DNS change, or repository visibility change may be made without explicit approval.**

---

## 1. What is being deployed

The website is a standalone static React app built with Vite 7 + React 19 + TypeScript, located in `services/website/`. It is auto-included by the root `services/*` workspace but is otherwise independent of the desktop app, CLI, and gateway.

Build outputs:
- `dist/` — client static build (`assetsDir: "static"`), prerendered HTML for all 41 public routes + `404.html`
- `.ssr/` — SSR build exporting `entry-server.js`, consumed by `script/prerender.ts`

Production server: `server.mjs` (plain ESM, Node 20+). Serves `dist/` with clean history URLs, strict security headers/CSP, and an optional same-origin `/api/*` gateway proxy.

Key facts (verified from source):
- Zero public releases/tags exist in `ivonexauce/UMBA-CODE-V1`; the Download Centre honestly reports this state.
- No Chrome extension / Browser Bridge package exists in this branch; the page states this explicitly.
- No organisations/RBAC, usage-history, or project-deletion backend endpoints exist; console pages show explicit unavailable states.
- No third-party provider keys, quotas, or usage are provisioned by an UMBA Account; BYOK is the model.

---

## 2. Hostinger plan capabilities (verified from official documentation, Dec 2026)

Hostinger Node.js Web Apps are available on Web, Cloud, and Agency hosting plans:

| Capability | Detail |
|---|---|
| Node.js versions | 18, 20, 22, 24 |
| Bun/Node detection | Automatic based on lockfile / package manager |
| GitHub deployment | GitHub OAuth connection, branch selection, build root, build command, output directory, entry file |
| Auto-deploy | On push to the selected branch |
| PR previews | Available for pull requests |
| Rollbacks | Up to 2 rollbacks |
| `.htaccess` | Supported on Web/Cloud/Agency plans |
| Process limit | One process per app |
| Request timeout | 120 seconds |
| Inbound WebSockets | Not supported |
| Custom domain | Subdomain (e.g. `code`) can be its own site |
| SSL | Free SSL included |
| CDN static caching | Requires Hostinger nameservers |

Unverified items (must be confirmed against the actual Hostinger plan):
- SPA history fallback / custom 404 handling in the Vite Web App container
- Whether `.htaccess` directives affect the Node.js application
- Hosted `/api/*` proxy behaviour (must be implemented in app code, `server.mjs`)
- Exact CNAME target for the subdomain
- Whether the build command is editable in the Hostinger UI

## 3. Deployment architecture

```
GitHub (ivonexauce/UMBA-CODE-V1, branch: feature/umba-code-website)
        |
        v (GitHub OAuth connect)
Hostinger Node.js Web App (code.umbaconsulting.com)
        |
        +-- Build: bun install && bun run build
        +-- Output: dist/
        +-- Entry: server.mjs (PORT/HOST from Hostinger env)
        |
        +-- DNS: A/CNAME record for code.umbaconsulting.com
        +-- SSL: free certificate (auto-provisioned)
        +-- /api/* proxy: server.mjs forwards to UMBA Gateway (UMBA_GATEWAY_ORIGIN)
```

The website deployment is separate from desktop releases. GitHub Releases (desktop artifacts) are not part of this deployment.

## 4. Build command and output

From `services/website/package.json`:

```
build: vite build && vite build --ssr src/entry-server.tsx --outDir .ssr --emptyOutDir && bun script/prerender.ts
```

- `vite build` → `dist/` with `assetsDir: "static"`
- `vite build --ssr` → `.ssr/entry-server.js`
- `script/prerender.ts` → prerenders all 42 routes (41 + 404), writes `sitemap.xml`, `robots.txt`, `csp-hashes.json`, `.htaccess`

Build output (verified):
- `dist/static/index-CL_50eJA.js` — 531.89 kB / gzip 152.88 kB
- `dist/static/index-yDnjUYBQ.css` — 65.97 kB / gzip 12.44 kB
- CSP script hash: `sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=`

Build warnings (reviewed, non-fatal):
- JS chunk >500 kB — reviewed, acceptable for a single-page static app
- Missing `@tsconfig/bun/tsconfig.json` parent config — harmless Vite warning

## 5. Environment variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Node HTTP listen port (Hostinger sets this) |
| `HOST` | No | Bind address (Hostinger sets this) |
| `UMBA_DIST_DIR` | No | Path to `dist/` (defaults to `dist` next to `server.mjs`) |
| `UMBA_GATEWAY_ORIGIN` | No | HTTPS origin of the UMBA Gateway for `/api/*` proxy. HTTP only allowed for localhost |

The `/api/*` proxy is only active when `UMBA_GATEWAY_ORIGIN` is set. Without it, Account and Console features return 503 `GATEWAY_NOT_CONFIGURED`.

## 6. DNS and custom domain

- Subdomain `code` should be its own Hostinger site
- DNS: A record or CNAME pointing to Hostinger (exact target unverified — confirm with Hostinger)
- Free SSL certificate provisioned automatically
- CDN static caching requires Hostinger nameservers

## 7. Security headers and CSP

`server.mjs` applies:
- `default-src 'self'`
- `script-src 'self' 'sha256-<JSON-LD hash>'` (hash from `dist/csp-hashes.json`)
- `style-src 'self'`
- `img-src 'self' data:`
- `connect-src 'self' https://api.github.com` (live Download Centre)
- `object-src 'none'`
- `frame-ancestors 'none'`
- `base-uri 'self'`
- `form-action 'self'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- HSTS (HTTPS only)
- COOP: `same-origin`
- `/account` and `/console*` routes: `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`
- 404 HTML: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`
- Immutable `/static/*` assets

The `.htaccess` template (`hosting/htaccess.template`) provides Apache-level equivalents for DirectoryIndex, ErrorDocument 404, MIME types, security headers, HTML cache control, and csp-hashes access denial. It is conservative — no Options, rewrite, forced HTTPS, or `<If>` expressions.

## 8. API proxy behaviour

When `UMBA_GATEWAY_ORIGIN` is set, `server.mjs` proxies same-origin `/api/*` requests to the gateway:
- Forwards `accept`, `authorization`, `content-type`, `cookie`, `user-agent`, `x-forwarded-for` headers
- Strips `Domain=` from upstream `Set-Cookie`
- Forces `no-store` on responses
- Maps same-origin `Location` headers
- Rejects non-GET cross-origin `Origin` with 403
- Caps request body at 4 MiB (413)
- 30s upstream timeout (504 `GATEWAY_TIMEOUT`)
- Unavailable gateway → 503 `GATEWAY_NOT_CONFIGURED` or `GATEWAY_UNREACHABLE`

## 9. Pre-deployment checklist

- [ ] Confirm Hostinger plan supports Node.js Web Apps and `.htaccess`
- [ ] Confirm build command is editable (`bun run build` from `services/website/`)
- [ ] Confirm `UMBA_DIST_DIR` and `UMBA_GATEWAY_ORIGIN` can be set as env vars
- [ ] Confirm exact CNAME/A record target for `code.umbaconsulting.com`
- [ ] Confirm `.htaccess` is honored for the Node.js app (or rely on `server.mjs` headers)
- [ ] Confirm SPA history fallback works (prerendered HTML covers all routes; `404.html` for unknown)
- [ ] Build locally: `cd services/website && bun run build` — verify `dist/` and `.ssr/` output
- [ ] Run tests: `bun test` — all 64 tests pass
- [ ] Run typecheck: `bun run typecheck` and `bun run typecheck:tsc` — clean
- [ ] Review `git status` — only intended files staged, no `node_modules`/`dist`/`.ssr`

## 10. Rollback

Hostinger supports up to 2 rollbacks via the GitHub-connected deployment UI. Roll back to the previous successful deployment if the new build fails health checks.

## 11. Blockers

- No Hostinger account/plan access or DNS credentials — actual plan capability check requires explicit approval
- No production deployment or DNS change without explicit approval
- `UMBA_GATEWAY_ORIGIN` requires a deployed UMBA Gateway; without it, Account/Console return 503
- No real provider API keys or production BackAI credentials for end-to-end verification

## 12. What is NOT deployed with this website

- Desktop installers (GitHub Releases is the source of truth; zero releases exist)
- Chrome extension / Browser Bridge (absent in this branch)
- BackAI gateway / SaaS backend
- Organisations, RBAC, usage-history, or billing features (no backend endpoints)
