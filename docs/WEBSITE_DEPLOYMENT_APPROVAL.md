# UMBA CODE Website — Deployment Approval (Candidate vs Live)

**Product:** UMBA CODE public website (`https://code.umbaconsulting.com`)  
**Audit date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-website` on `website-release-phase2` @ `7cad05dc6f` (clean, local only)  
**Live deployment:** `feature/umba-code-website` @ `b9e9eb7816` on Hostinger  
**Status:** **AWAITING HUMAN APPROVAL** — no push, merge, or deployment performed or authorized by this document  

## 1. Purpose

This document records the exact candidate/live commits, the verified diff, regression risk, validation evidence, Hostinger runtime constraints, rollback options, and an explicit human-approval checklist. It is intended to be reviewed and signed off by the website owner before any push to `feature/umba-code-website` (which triggers Hostinger auto-deploy). Nothing here changes Hostinger, DNS, nameservers, repository visibility, or the live deployment.

## 2. Commits and exact diff

| Ref | Branch | Commit | Subject | Where |
| --- | --- | --- | --- | --- |
| Live deployment branch | `feature/umba-code-website` | `b9e9eb78166192b6b9b839ccde1bce7a3a417756` | docs(website): record live Hostinger deployment verification and constraints | Live site deployment input (Hostinger auto-deploy on push) |
| Candidate release branch | `website-release-phase2` | `7cad05dc6f15dc474958ccdfc3986a45d6c36b94` | feat(website): refresh release-copy for Phase 2 hardening | Local worktree only; clean |
| Merge base | — | `b9e9eb78166192b6b9b839ccde1bce7a3a417756` | — | Candidate is exactly **1 commit ahead** of live (fast-forward) |

Exact diff (`git diff --stat b9e9eb7816..7cad05dc6f`, from `/Users/umbaconsultingengineers/UMBA-CODE-V1-website`):

- **1 commit**: `7cad05dc6f feat(website): refresh release-copy for Phase 2 hardening`
- **111 files changed, 442 insertions(+), 254 deletions(-)**
- Breakdown:
  - 13 source/test/script files
  - 44 committed build-output files under `services/website/dist/`:
    - 42 modified HTML files (`404.html` + 41 route pages)
    - JS bundle rename: `dist/static/index-BYgbPM_p.js` added, `dist/static/index-DS5WIhJM.js` deleted (`dist/index.html` references `index-BYgbPM_p.js`)
  - 54 refreshed evidence screenshots under `services/website/docs/evidence/website/` (binary PNGs, non-runtime)
- **No changes to**: `server.mjs`, `package.json`, `vite.config.ts`, `hosting/htaccess.template`, `sitemap.xml`, `robots.txt`, `csp-hashes.json`, CSS asset (`index-yDnjUYBQ.css`), gateway API, or dependencies; no merge conflicts with live (fast-forward).

## 3. Source changes (`b9e9eb7816..7cad05dc6f`)

| File | Change |
| --- | --- |
| `src/lib/releases.ts` | Added architecture detection/normalization (`arm64`/`x64`/`x86`/`arm`/`unknown`) from UA/UA Client Hints, `browserArchitectureHighEntropy`, `architectureLabel`, and `sortAssetsForDevice` which ranks matching OS/architecture assets first without hiding others. |
| `src/pages/Download.tsx` | Detects and displays device OS + architecture, re-sorts release assets by device preference while keeping all architectures visible, and notes when architecture is not exposed by the browser. |
| `src/data/docs.ts` | Refreshed docs to match Phase 2 security/API reality: encrypted-at-rest workspace keys/provider secrets, exact-Origin CSRF enforcement, fixed-window rate limits, audit log/rotation/redaction, `/healthz` `/readyz` `/metrics`, `GET /api/umba/usage`, backup CLI exclusion of key file; explicitly keeps "no independent CSRF/pentest", "no production gateway/TLS/backup/WAF/monitoring" open-risk statements. |
| `src/data/developers.ts` | Added `GET /api/umba/usage` API group; updated desktop-auth rate-limit and `RATE_LIMITED` descriptions. |
| `src/pages/Console.tsx` | Usage console copy now says the gateway endpoint exists but the website console does not render it yet (still explicit unavailable state). Overview copy aligns organizations/RBAC absence. |
| `src/pages/Developers.tsx` | Copy updated for process-local rate limits, exact-Origin enforcement, audit/health/metrics existence, and unchanged absent items (no CORS, no general WAF, no pentest). |
| `src/pages/FreeAI.tsx`, `src/pages/Home.tsx`, `src/pages/Info.tsx`, `src/pages/Pricing.tsx` | Release-copy refresh: Phase 2 risks (encrypted workspace secrets, default shell/external-directory approvals, exact-Origin CSRF, no pentest), note that `GET /api/umba/usage` is not rendered in console, honest "no production-signed installers / no deployed production gateway" statements. |
| `script/browser-test.ts` | `CHROME_PATH` env override/fallbacks (Playwright cache → `/Applications/Google Chrome.app`), updated usage-page assertions to new copy. |
| `test/account-console.test.ts` | Updated expected usage-page strings. |
| `test/unit.test.ts` | Added tests for architecture normalization/detection/labels and device-first asset ordering. |

## 4. Regression risk and risk assessment

| Area | Risk | Assessment |
| --- | --- | --- |
| Hashed JS asset rename | Low | Old `index-DS5WIhJM.js` removed and `index.html` points at new hash `index-BYgbPM_p.js`; `/static/*` is served immutable, so a new hash avoids stale-cache mixing. No other HTML/JS references to the old hash in `dist/`. |
| Asset sorting in Download Centre | Low | `sortAssetsForDevice` only reorders; all assets for the selected OS remain visible. Unknown OS/arch returns original order. Unit tests cover mac/linux/unknown orderings. No releases exist yet, so live UI shows existing empty-state copy. |
| Copy claims about gateway endpoint/controls | Low–medium | Copy describes Phase 2 controls (usage endpoint, encryption, rate limits, audit/metrics). These match the `production-hardening` branch source, but the live site's `/api/*` proxy is unconfigured (`UMBA_GATEWAY_ORIGIN` unset, returns `503 GATEWAY_NOT_CONFIGURED`) and no production gateway is deployed; copy avoids claiming a deployed production gateway/pentest. If website deploys before the hardened gateway is deployed behind `UMBA_GATEWAY_ORIGIN`, text still describes this repository version accurately; verify messaging before enabling the proxy. |
| Console Usage page | Low | Still explicit unavailable; wording changed to "not rendered here" instead of "no endpoint", matching updated tests and browser tests. |
| `dist/` determinism | Verified | Rebuilding on `7cad05dc6f` with `bun run build` reproduced 41 routes + `404.html` (42 HTML files) and left the worktree clean; `csp-hashes.json` hash unchanged (`sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=`). |
| Evidence PNGs | None | 54 refreshed screenshots are non-runtime artifacts; they do not affect Hostinger output. A fresh browser-test run regenerated 12 PNGs with minor byte differences; those were reverted so the worktree remains exactly at the committed state. |
| Docs/scripts stale references | Low | `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` still cites old JS filename `index-DS5WIhJM.js` and 64 tests; update separately if desired (not part of this commit). |
| API/backend compatibility | None | No server/gateway/API contract change in website code; no dependency changes; `server.mjs` unchanged. |

**No blocking regression identified for static deployment.** The primary external dependency remains the absent `UMBA_GATEWAY_ORIGIN` production gateway.

## 5. Acceptance verification on `7cad05dc6f`

Run from `/Users/umbaconsultingengineers/UMBA-CODE-V1-website/services/website` with `PATH` containing `bun` and `node` (website tests spawn `node server.mjs`):

| Check | Command | Result |
| --- | --- | --- |
| Unit/integration tests | `bun test` | **66 pass, 0 fail, 2193 `expect()` calls across 6 files** (~5 s) |
| Typecheck | `bun run typecheck` | Clean, 42 files |
| Production build | `bun run build` | 41 routes + `404.html`, `sitemap.xml`, `robots.txt`, `csp-hashes.json`, `.htaccess`; worktree clean |
| Browser verification | `bun run test:browser` | Passed for mobile 375×812, tablet 768×1024, desktop 1280×800 (Playwright Chrome) |
| Worktree state | `git status --short` | Clean at `7cad05dc6f`; no push/merge/deploy |
| Git safety | `git diff --check` | Clean |
| Local links | All 48 local links in 42 HTML files resolve to existing `dist/` files | No missing links |

Note: re-running browser tests modified 12 evidence PNG bytes; those changes were reverted so the worktree remains exactly at the committed state.

## 6. Hostinger runtime constraints (observed read-only)

Source: `services/website/docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` + live Hostinger hPanel inspection (read-only browser session, no credentials entered or changed):

| Setting | Observed value |
| --- | --- |
| Website | `code.umbaconsulting.com` |
| Connected repository | `UMBA-CODE-V1` (GitHub) |
| Branch | `feature/umba-code-website` |
| Framework preset | Other |
| Build Node version | 22.x |
| Runtime | Bun |
| Root directory | `services/website` |
| Build command | `None` (Hostinger publishes the committed `dist/` directly) |
| Package manager | `bun` |
| Output directory | `dist` |
| Entry file | `server.mjs` |
| Environment variables | None |
| Deployment page | Deployments list shows latest completed/current = `b9e9eb78 docs(website): record live Hostinger deployment verification and constraints` |

Key runtime facts:

- Because the `Other` preset has no build command, deploying requires the committed `services/website/dist/` from `7cad05dc6f` to be present on `feature/umba-code-website`. Pushing (or fast-forwarding/merging) triggers Hostinger auto-deploy.
- `server.mjs`, security headers/CSP hashes, routes, and environment-variable requirements are unchanged.
- `UMBA_GATEWAY_ORIGIN` remains unset, so `/api/*` still returns `503 GATEWAY_NOT_CONFIGURED` until a production gateway exists and an operator configures it.
- Live gateway probe: `GET https://code.umbaconsulting.com/api/umba/health` → HTTP 503 `GATEWAY_NOT_CONFIGURED`.
- No DNS, nameserver, repository-visibility, or Hostinger setting changes are required or proposed.

## 7. Rollback instructions (if deployed and issues appear)

1. **Hostinger UI rollback (preferred, no source change):** Hostinger supports up to 2 rollbacks through the GitHub-connected deployment view; select the previous successful deployment (`b9e9eb7816`) for immediate rollback.
2. **Source-level rollback (only with authorization):** revert `7cad05dc6f` on the deployment branch (e.g. `git revert 7cad05dc6f`, creating a new commit that restores `b9e9eb7816` content including `dist/`), rebuild `dist/` with `bun run build` to confirm, commit, and push `feature/umba-code-website` if and only if the deploy is approved. **Never force-push the live branch.**
3. **Verify after rollback:** `https://code.umbaconsulting.com` serves the previous JS bundle (`index-DS5WIhJM.js` for `b9e9eb7816`), `/download`, `/docs`, `/console/usage` render expected copy, `dist/404.html` and security headers/CSP are intact, and `/api/*` still returns `503 GATEWAY_NOT_CONFIGURED` while no gateway is configured.

Rollback has not been executed; no deployment has occurred.

## 8. Human approval checklist (website owner)

The website owner must confirm each item before any push/merge/deploy:

- [ ] I have reviewed `docs/WEBSITE_RELEASE_COMPARISON.md` and this approval doc.
- [ ] I approve candidate commit `7cad05dc6f` (`feat(website): refresh release-copy for Phase 2 hardening`) for deployment to `https://code.umbaconsulting.com`.
- [ ] I understand pushing/merging `7cad05dc6f` onto `feature/umba-code-website` triggers Hostinger auto-deploy (no build command; committed `dist/` is published).
- [ ] I understand `UMBA_GATEWAY_ORIGIN` is currently unset, so `/api/*` on the live site returns `503 GATEWAY_NOT_CONFIGURED` until a production gateway exists and is configured; this deploy does not change that.
- [ ] I understand the rollback options (§7) and will use Hostinger UI rollback (≤2 rollbacks) or a source revert if issues appear.
- [ ] I understand no DNS, nameserver, repository-visibility, or Hostinger setting changes are part of this deploy.
- [ ] Approver name / date / signature: __________________________

No deployment is performed by this document. Approval is required separately, in writing, before any push to `feature/umba-code-website`.

## 9. Related evidence

- `docs/WEBSITE_RELEASE_COMPARISON.md` — full candidate vs live comparison (1 commit, 111 files, +442/−254), acceptance evidence, risk assessment, rollback §6.
- `services/website/docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` — Hostinger plan capabilities, observed live behaviour, deploy/redeploy steps (read-only reference; still cites old JS filename + 64 tests — minor drift, out of scope).
- `services/website/docs/WEBSITE_ACCEPTANCE_REPORT.md` — website acceptance report.
- `docs/evidence/working-product/website-live-probes.log` — live probes (2026-12-21): `HEAD /` HTTP 200 with CSP/HSTS/security headers; `GET /api/umba/health` HTTP 503; static bundle probes (old JS 200, new JS 404 on live, robots 200).
- `docs/PRODUCTION_READINESS_REPORT.md` — production signing/deployment context (NO-GO for public release; unsigned dev artifacts; no protected release environment).
