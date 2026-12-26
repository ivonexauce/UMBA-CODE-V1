# Phase 7 — Website Acceptance Report

Date: 2026-12-22
Target: `https://code.umbaconsulting.com`
Package: `services/website/` on `feature/umba-code-website-production-readiness`
Input gap: `Chrome Extension Prompt.txt` not found on disk or in Git; acceptance against assignment text + existing website documentation/implementation.

## 1. Acceptance decision

**Website implementation: ACCEPTED for PR/review and pre-deployment handoff.**
**Hostinger production deployment of the new branch: NOT PERFORMED (user action required).**

The existing site is live, integrated with the hardened lineage, tested, built, and documented. The production deployment of this branch is intentionally left to the user.

## 2. Requirement verification matrix

| Requirement area | Evidence | Result |
|---|---|---|
| Official target and branding | `src/data/site.ts`, brand assets, live site HTTP 200; Home headline "Build Anything. Think Beyond Code." | Pass |
| Home page content | Hero exact text, CTAs, product UI showcase, capabilities, models, security, open source, community | Pass |
| Download centre | Live GitHub Releases API, zero-release truthful state, platform filters/OS detection, asset table, checksum/signature guidance, extension unavailable notice | Pass |
| Documentation | 20 docs articles, search, sidebar, breadcrumbs, prev/next, copy buttons, mobile nav, limitations documented | Pass |
| Models directory | 11 entries across 5 categories, search/filter, dates, caveats, retired services, external sources | Pass |
| Free AI / BYOK | BYOK-first strategy, account does not grant third-party quotas, provider limits separated | Pass |
| UMBA Account | Real Better Auth gateway endpoints, sign-in/up/session/sign-out, honest unavailability when no gateway; no fake auth | Pass |
| Developer Console | 9 sections; session + `/api/umba/me` gate; API key create/one-time secret/revoke; provider CRUD with masked secrets; live models catalog; explicit unavailable states for unsupported APIs | Pass |
| Pricing / legal / about | Pricing discloses no paid plans; privacy, terms, licenses, about pages present | Pass |
| SEO | Per-route titles/descriptions/canonical/OG/Twitter/JSON-LD; sitemap 31 public URLs; robots disallows private routes; noindex on account/console/404 | Pass |
| Security headers/CSP | `server.mjs` sets CSP, XFO, nosniff, referrer, permissions, COOP, HSTS; `.htaccess` template equivalent | Pass |
| Prerender coverage | Build writes 41 routes + 404 + sitemap + robots + CSP hashes + .htaccess | Pass |
| Route serving | Local crawl: 16 routes checked; valid routes 200, unknown 404, `/api/health` 503 without gateway | Pass |
| Internal links | 2217 `href="/..."` links scanned across compiled HTML; 0 missing | Pass |
| Private-route headers | `/account`, `/console*` return `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow` | Pass |
| Tests | `bun test`: 66 pass, 0 fail, 2193 expect() calls, 6 files | Pass |
| Typechecks | `bun run typecheck` clean (42 files); `bun run typecheck:tsc` exit 0 | Pass |
| Production build | `bun run build` exit 0; deterministic regeneration | Pass |
| Frozen install | `bun install --frozen-lockfile --lockfile-only` exit 0 | Pass |
| Security review | No third-party scripts/fonts/analytics, no web storage, no secrets in source, origin/body/timeout/path protections, cookie Domain stripped | Pass |
| Live site availability (read-only) | `curl -I https://code.umbaconsulting.com/` → HTTP/2 200; Hostinger CDN; CSP/HSTS/XFO/COOP headers present | Pass (observation only) |
| Browser Playwright re-run | Existing 90 screenshots/evidence from earlier website phase retained; not re-run in Phase 7 | Not re-run |
| Hostinger deployment | Out of scope; user performs via Hostinger UI using guides | Pending user |
| `/api/*` gateway proxy live | Not configured live; 503 `GATEWAY_NOT_CONFIGURED` until `UMBA_GATEWAY_ORIGIN` set and gateway reachable | Known limitation |

## 3. Local route crawl details (2026-12-22)

Server started as `PORT=4391 HOST=127.0.0.1 node server.mjs` from `services/website/`.

| Route | Status | Bytes | CSP present | X-Frame-Options | Cache-Control | X-Robots-Tag |
|---|---|---|---|---|---|---|
| `/` | 200 | 39520 | yes | DENY | no-cache | index, follow |
| `/download` | 200 | 17930 | yes | DENY | no-cache | index, follow |
| `/docs` | 200 | 18852 | yes | DENY | no-cache | index, follow |
| `/docs/getting-started` | 200 | 22692 | yes | DENY | no-cache | index, follow |
| `/developers` | 200 | 58558 | yes | DENY | no-cache | index, follow |
| `/models` | 200 | 37560 | yes | DENY | no-cache | index, follow |
| `/free-ai` | 200 | 23334 | yes | DENY | no-cache | index, follow |
| `/account` | 200 | 11854 | yes | DENY | private, no-store | noindex, nofollow |
| `/console` | 200 | 8594 | yes | DENY | private, no-store | noindex, nofollow |
| `/console/api-keys` | 200 | 8597 | yes | DENY | private, no-store | noindex, nofollow |
| `/pricing` | 200 | 17619 | yes | DENY | no-cache | index, follow |
| `/about` | 200 | 16290 | yes | DENY | no-cache | index, follow |
| `/legal/privacy` | 200 | 14007 | yes | DENY | no-cache | index, follow |
| `/legal/terms` | 200 | 11896 | yes | DENY | no-cache | index, follow |
| `/legal/licenses` | 200 | 11514 | yes | DENY | no-cache | index, follow |
| `/this-does-not-exist` | 404 | 9630 | yes | DENY | no-store | noindex, nofollow |
| `/api/health` | 503 | 162 | yes | DENY | no-store | — |

## 4. Live observation

`curl -sS -I https://code.umbaconsulting.com/` on 2026-12-22 returned HTTP/2 200 with `content-type: text/html; charset=utf-8`, CSP including JSON-LD script hash, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy`, `permissions-policy`, `cross-origin-opener-policy: same-origin`, HSTS, `cache-control: no-cache`, `x-robots-tag: index, follow`, Hostinger `platform`/`panel` headers and `x-hcdn-cache-status: DYNAMIC`. Hostinger's CDN also adds a second `content-security-policy: upgrade-insecure-requests` header. No DNS, TLS, or Hostinger settings were changed.

## 5. Acceptance conditions before production deployment

1. Merge PR only after all mandatory repository gates pass (currently blocked by open credential alerts and unprotected `main` — see final report).
2. Decide whether to connect Hostinger to `main` after merge, or deploy the PR branch for preview.
3. If Account/Console are required live, deploy the gateway and set `UMBA_GATEWAY_ORIGIN` to its HTTPS origin; otherwise keep it unset and the site truthfully reports unavailable backend.
4. Run the Hostinger pre-deployment checklist (`docs/HOSTINGER_PREDEPLOYMENT_CHECKLIST.md`) and post-deploy smoke checks.
5. Keep `dist/` regenerated and committed for every future `services/website` change because Hostinger's `Other` preset runs no build command.
