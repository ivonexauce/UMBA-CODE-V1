# Phase 7 — Website Implementation Report

Date: 2026-12-22
Branch: `feature/umba-code-website-production-readiness`
Package: `services/website/`

## 1. What existed before Phase 7

`website-release-phase2` (`7cad05dc6f`, 9 commits after common ancestor `f9ce7de3cc`) contained a complete website implementation under `services/website/`:

- Vite + React + TypeScript source
- 41 prerendered routes + 404
- 20 documentation articles, model directory, download centre, pricing, legal pages
- UMBA Account and 9-section Developer Console front ends
- Production `server.mjs` with security headers, CSP, and optional same-path `/api/*` proxy
- 66 tests across 6 files in its final branch state (the historical `WEBSITE_ACCEPTANCE_REPORT.md` recorded 64 tests at an earlier commit)
- Committed `dist/` for Hostinger's `Other` preset

The branch was missing the 12 hardening commits on `production-hardening` and was based on `main`, so Phase 7 created a new integration branch from `production-hardening` and merged `website-release-phase2` into it (`411559d87a`). The merge was clean; there were no overlapping changed files between the two sides.

## 2. What Phase 7 changed

| Change | Purpose |
|---|---|
| Merged `website-release-phase2` into `feature/umba-code-website-production-readiness` | Integrate the official website with the hardened gateway/desktop/release lineage without dropping either history |
| Added `services/website` workspace to `bun.lock` | Fix frozen-lockfile install failure; make CI and clean installs deterministic |
| Upgraded website Vite `7.3.7` → `7.3.8` | Address the critical Vite development-server advisory affecting versions `>=7.0.0 <7.3.8` |
| Regenerated and committed `services/website/dist/` | Keep Hostinger's no-build-command deployment in sync; JS bundle hash changed from `index-BYgbPM_p.js` to `index-B6VM-QRW.js` |
| Added Phase 7 website reports | Architecture, implementation, acceptance, Hostinger guides |

No website source pages, routes, API contracts, CSP policy, or server behavior were altered. No new website was built from scratch because the existing implementation already met the observed target-site behavior and the assignment's site scope.

## 3. Verification performed

| Check | Command | Result |
|---|---|---|
| Website tests | `cd services/website && bun test` | 66 pass, 0 fail, 2193 expect() calls, 6 files, ~4.6s |
| Bun typecheck | `cd services/website && bun run typecheck` | clean, 42 files |
| TypeScript check | `cd services/website && bun run typecheck:tsc` | exit 0 |
| Production build | `cd services/website && bun run build` | exit 0; 41 routes + 404, sitemap, robots, CSP hash, .htaccess |
| Dist determinism | rebuild and `git status --porcelain services/website` | only expected source/`package.json`/generated `dist` changes; no new untracked artifacts beyond new hashed bundle |
| Frozen lockfile | `bun install --frozen-lockfile --lockfile-only` | exit 0 |
| Local server crawl | start `node server.mjs` on `127.0.0.1:4391`, request 16 routes | 200 for 14 valid routes, 404 for unknown route, 503 JSON for `/api/health`; CSP, XFO, cache, robots headers present |
| Internal link check | scan all `dist/**/*.html` `href="/..."` links | 2217 internal links checked, 0 missing |
| Live read-only check | `curl -sS -I https://code.umbaconsulting.com/` | HTTP/2 200, Hostinger/CDN headers, CSP/HSTS/COOP/XFO/cache/robots headers present |
| Placeholder/secrets review | source grep for TODO/placeholder/secrets | only legitimate UI placeholders/example URLs; no credentials found |

Browser-level Playwright evidence (90 screenshots under `docs/evidence/website/`) was produced in the earlier website phase and remains in the repository; it was not re-run in Phase 7. Unit/DOM/server tests were re-run on the merged branch.

## 4. Security review

- No third-party scripts, fonts, analytics, or external assets besides the documented GitHub Releases API (`connect-src https://api.github.com`).
- No `localStorage`/`sessionStorage` use; no tokens persisted by the site.
- API keys are shown once on creation and never stored; provider secrets are masked and preserved only when untouched.
- Console pages gate on `/api/auth/get-session` plus `/api/umba/me`; no mock auth.
- Explicit unavailable states for unimplemented backend features (organizations/RBAC, usage history, project rename/delete, browser extension download).
- `server.mjs` validates proxy origins, enforces same-origin `Origin` on non-GET, bounds body size and timeout, strips upstream cookie `Domain`, prevents path traversal.
- Website itself sets no cookies; backend session cookies pass only through the optional proxy.

## 5. Deployment status

- Live site currently serves `https://code.umbaconsulting.com` from Hostinger.
- Phase 7 **did not** deploy, modify DNS, change nameservers, or change Hostinger settings (explicitly out of scope).
- The new branch includes the regenerated `dist/` so the user can point Hostinger at the merged `main` branch (or deploy the PR head for preview) using the steps in `docs/HOSTINGER_DEPLOYMENT_GUIDE.md`.
- `/api/*` on the deployed site returns 503 `GATEWAY_NOT_CONFIGURED` until `UMBA_GATEWAY_ORIGIN` is configured and a production gateway is reachable. Account/Console features therefore show honest unavailable states live.

## 6. Remaining website limitations

1. No Chrome extension/Browser Bridge package exists in the repository; the site states this explicitly rather than offering a placeholder download.
2. GitHub Releases count is zero; the Download Centre displays a truthful zero-release state.
3. Hostinger `Other` preset publishes committed `dist/` without running a build; content changes need local rebuild + commit.
4. `UMBA_GATEWAY_ORIGIN` is unset on the live site; Account/Console require a production gateway and env configuration.
5. `Chrome Extension Prompt.txt` input file was absent; no requirements beyond the assignment/existing docs were invented.
6. Residual `bun audit` advisories in other workspaces (including other Vite versions in non-website packages) are documented but not all upgraded in Phase 7; see test evidence.
