# Website Release Comparison — `website-release-phase2` vs Live Deployment

**Date:** 2026-12-21
**Status:** Local-only comparison and acceptance record. **No push, merge, or deployment was
performed.** The live Hostinger deployment remains on commit `b9e9eb7816`.

| Ref | Commit | Where |
| --- | --- | --- |
| Live deployment branch | `feature/umba-code-website` @ `b9e9eb78166192b6b9b839ccde1bce7a3a417756` | Live site deployment input (Hostinger auto-deploy on push) |
| Candidate release branch | `website-release-phase2` @ `7cad05dc6f15dc474958ccdfc3986a45d6c36b94` | Local worktree `/Users/umbaconsultingengineers/UMBA-CODE-V1-website` (clean) |
| Merge base | `b9e9eb78166192b6b9b839ccde1bce7a3a417756` | Candidate is exactly **1 commit ahead** of live |

Source of truth for Hostinger behaviour: `services/website/docs/WEBSITE_HOSTINGER_DEPLOYMENT.md`
and observed live deployment facts (Dec 2026): Hostinger Node.js Web App at
`https://code.umbaconsulting.com`, `Other` preset with build command `None`, so Hostinger
publishes the committed `services/website/dist/` directly; pushing `feature/umba-code-website`
triggers auto-deploy.

## 1. Exact commit difference

`git diff --stat b9e9eb7816..7cad05dc6f` (from `/Users/umbaconsultingengineers/UMBA-CODE-V1-website`):

- **1 commit**: `7cad05dc6f feat(website): refresh release-copy for Phase 2 hardening`
- **111 files changed, 442 insertions(+), 254 deletions(-)**
- File breakdown:
  - 13 source/test/script files (see §2)
  - 44 committed build-output files under `services/website/dist/`:
    - 42 modified HTML files (`404.html` + 41 route pages)
    - JS bundle rename: `dist/static/index-BYgbPM_p.js` added, `dist/static/index-DS5WIhJM.js` deleted
      (old bundle removed; `dist/index.html` references `index-BYgbPM_p.js`)
  - 54 refreshed evidence screenshots under `services/website/docs/evidence/website/` (binary PNGs)
  - No changes to `server.mjs`, `package.json`, `vite.config.ts`, `hosting/htaccess.template`,
    `sitemap.xml`, `robots.txt`, `csp-hashes.json`, or the CSS asset (`index-yDnjUYBQ.css`), and no
    change to `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` (which still references the old JS filename
    and 64 tests — minor documentation drift to fix in a later website doc update).
  - No changes to worker/API code or dependencies; zero merge conflicts with live (fast-forward).

## 2. Source changes (`b9e9eb7816..7cad05dc6f`)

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

## 3. Potential regressions and risk assessment

| Area | Risk | Assessment |
| --- | --- | --- |
| Hashed JS asset rename | Low | Old `index-DS5WIhJM.js` removed and `index.html` points at new hash `index-BYgbPM_p.js`; `/static/*` is served immutable, so a new hash avoids stale-cache mixing. No other HTML/JS references to the old hash were found in `dist/`. |
| Asset sorting in Download Centre | Low | `sortAssetsForDevice` only reorders; all assets for the selected OS remain visible. Unknown OS/arch returns original order. Unit tests cover mac/linux/unknown orderings. No releases exist yet, so live UI shows the existing empty-state copy. |
| Copy claims about gateway endpoint/controls | Low–medium | Copy now describes Phase 2 controls (usage endpoint, encryption, rate limits, audit/metrics). These match the `production-hardening` branch source, but live site's `/api/*` proxy is unconfigured (`UMBA_GATEWAY_ORIGIN` unset, returns `503 GATEWAY_NOT_CONFIGURED`) and no production gateway is deployed; copy avoids claiming a deployed production gateway/pentest. If website deploys before the hardened gateway is deployed anywhere behind `UMBA_GATEWAY_ORIGIN`, text still describes this repository version accurately; verify messaging before enabling the proxy. |
| Console Usage page | Low | Still explicit unavailable; wording changed to "not rendered here" instead of "no endpoint", matching updated tests and browser tests. |
| `dist/` determinism | Verified | Rebuilding on `7cad05dc6f` with `bun run build` reproduced 41 routes + `404.html` (42 HTML files) and left the worktree clean; `csp-hashes.json` hash unchanged (`sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=`). |
| Evidence PNGs | None | 54 refreshed screenshots in `docs/evidence` are non-runtime artifacts; they do not affect Hostinger output. A fresh browser-test run regenerated 12 PNGs with minor byte differences; restored to committed state. |
| Docs/scripts stale references in website doc | Low | `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` still cites old JS filename `index-DS5WIhJM.js` and 64 tests; update separately if desired (not part of this commit). |
| API/backend compatibility | None | No server/gateway/API contract change in website code; no dependency changes; `server.mjs` unchanged. |

No blocking regression identified for static deployment. The primary external dependency remains
the absent `UMBA_GATEWAY_ORIGIN` production gateway.

## 4. Acceptance verification on `7cad05dc6f`

Run from `/Users/umbaconsultingengineers/UMBA-CODE-V1-website/services/website` with
`PATH` containing `bun` and `node` (website tests spawn `node server.mjs`):

| Check | Command | Result |
| --- | --- | --- |
| Unit/integration tests | `bun test` | **66 pass, 0 fail, 2193 `expect()` calls across 6 files** (~5 s) |
| Typecheck | `bun run typecheck` | Clean, 42 files |
| Production build | `bun run build` | 41 routes + `404.html`, `sitemap.xml`, `robots.txt`, `csp-hashes.json`, `.htaccess`; worktree clean |
| Browser verification | `bun run test:browser` | Passed for mobile 375×812, tablet 768×1024, desktop 1280×800 (Playwright Chrome; screenshots refreshed) |
| Worktree state | `git status --short` | Clean at `7cad05dc6f`; no push/merge/deploy |

Note: re-running browser tests modified 12 evidence PNG bytes; those changes were reverted so the
worktree remains exactly at the committed state.

## 5. Deployment impact

- Hostinger deploys from branch `feature/umba-code-website` on push (auto-deploy). The candidate
  commit `7cad05dc6f` is on local branch `website-release-phase2` only; the live branch and site
  remain at `b9e9eb7816`.
- Because Hostinger's `Other` preset has no build command, deploying requires the committed
  `services/website/dist/` from `7cad05dc6f` to be present on `feature/umba-code-website`. Pushing
  the commit (or fast-forwarding/merging the branch) triggers deployment; **no push/merge/deploy
  is authorized by this report**.
- `server.mjs`, security headers/CSP hashes, routes, and environment variable requirements are
  unchanged. `UMBA_GATEWAY_ORIGIN` remains unset, so `/api/*` still returns
  `503 GATEWAY_NOT_CONFIGURED` until a production gateway exists and an operator configures it.
- No DNS, nameserver, repository visibility, or Hostinger setting changes are required.

## 6. Rollback instructions (if deployed and issues appear)

1. Hostinger UI supports up to 2 rollbacks through the GitHub-connected deployment view; select
   the previous successful deployment (`b9e9eb7816`) for immediate rollback.
2. Source-level rollback (only with authorization): revert `7cad05dc6f` on the deployment branch
   (e.g. `git revert 7cad05dc6f` creating a new commit that restores `b9e9eb7816` content including
   `dist/`), rebuild `dist/` with `bun run build` to confirm, commit, and push
   `feature/umba-code-website` if and only if the deploy is approved. Never force-push the live
   branch.
3. Verify after rollback: `https://code.umbaconsulting.com` serves the previous JS bundle
   (`index-DS5WIhJM.js` for `b9e9eb7816`), `/download`, `/docs`, `/console/usage` render expected
   copy, `dist/404.html` and security headers/CSP are intact, and `/api/*` still returns
   `503 GATEWAY_NOT_CONFIGURED` while no gateway is configured.

Rollback has not been executed; no deployment has occurred.
