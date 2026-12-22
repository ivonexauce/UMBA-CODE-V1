# Hostinger Pre-Deployment Checklist — UMBA CODE Website

Target: `https://code.umbaconsulting.com`
Use this checklist before every production deployment from Hostinger. Every box must be checked or explicitly waived by the repository owner with a recorded reason.

## 1. Repository and merge gates

- [ ] Phase 7 PR has passed review; mandatory gates checked in `docs/PHASE_7_FINAL_RELEASE_READINESS_REPORT.md`.
- [ ] All six secret-scanning alerts are resolved with owner evidence of revocation/rotation, or the owner has explicitly accepted the risk in writing. **Do not deploy/merge while this remains a mandatory gate.**
- [ ] Required status checks on `main` passed (no bypass).
- [ ] Branch protection/repository settings applied by administrator per `docs/PHASE_7_BRANCH_PROTECTION_SPECIFICATION.md` (if required by release policy).
- [ ] No open credential/certificate issue in the diff; `git diff --check` clean.
- [ ] Deployment branch and commit SHA recorded: `________________`.

## 2. Website build and committed artifacts

- [ ] Working tree clean except intended changes; on the expected branch/commit.
- [ ] `cd services/website && bun test` → 66 pass, 0 fail.
- [ ] `cd services/website && bun run typecheck` → clean (42 files).
- [ ] `cd services/website && bun run typecheck:tsc` → exit 0.
- [ ] `cd services/website && bun run build` → exit 0; log shows `vite v7.3.8` and `[prerender] wrote 41 routes + 404.html, sitemap.xml, robots.txt, csp-hashes.json and .htaccess`.
- [ ] Current CSP hash recorded and matches `dist/csp-hashes.json`: `sha256-________________`.
- [ ] `git status --short services/website` shows all regenerated `dist/` files (new hashed JS asset, modified HTML) staged/committed; no `services/website/node_modules`, `.ssr`, or `.env` staged.
- [ ] `git diff --cached --name-only` contains no secrets, keys, credentials, or unrelated files.

## 3. Content and product truth

- [ ] Download page reflects actual GitHub Releases state (currently 0 releases; no fake installer links).
- [ ] Browser extension/Browser Bridge is still absent and shown as unavailable (unless separately implemented and merged).
- [ ] Pricing/legal pages unchanged or approved; contact/legal text accurate.
- [ ] No placeholder `TODO`, `lorem ipsum`, `example.com` support addresses, or test credentials added to user-visible pages.
- [ ] Documentation links and internal links resolve (local prerender link scan: 2,217 links / 0 missing at last check; rerun if content changed).
- [ ] No third-party scripts/fonts/analytics added; `connect-src` remains limited to `'self' https://api.github.com`.

## 4. Security headers and server behavior

- [ ] `services/website/server.mjs` unchanged in security-critical areas (headers, path canonicalization, proxy origin validation, body cap, timeout, cookie Domain stripping, no-store on API/private).
- [ ] Local server smoke check passed (`node server.mjs` on temp port): 200 on valid routes, 404 on unknown, 503 `GATEWAY_NOT_CONFIGURED` on `/api/health` without gateway.
- [ ] `/account` and `/console*` return `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
- [ ] No secrets or gateway encryption keys referenced by website code/env.

## 5. Hostinger environment and platform

- [ ] Hostinger Web App exists for `code.umbaconsulting.com`, framework preset `Other`, entry `services/website/server.mjs`.
- [ ] Node version >= 20.19 (20/22/24) selected.
- [ ] `PORT`/`HOST` left to Hostinger defaults unless platform docs require overrides.
- [ ] `UMBA_DIST_DIR` unset (defaults to committed `dist/` beside `server.mjs`).
- [ ] `UMBA_GATEWAY_ORIGIN` decision recorded:
  - [ ] Unset — no production gateway; `/api/*` intentionally returns 503 `GATEWAY_NOT_CONFIGURED`.
  - [ ] Set to HTTPS origin `https://________________` — gateway deployed, `UMBA_PUBLIC_URL` aligned, TLS valid, smoke-tested.
- [ ] No secret values stored in website environment variables.
- [ ] No DNS/nameserver changes required or performed without explicit owner approval.

## 6. Backup and rollback readiness

- [ ] Rollback path confirmed (`docs/HOSTINGER_ROLLBACK_GUIDE.md`): previous Hostinger deployment available and/or revert commit path known.
- [ ] Previous good commit SHA recorded: `________________` (baseline live deployment reported at `2c6adcda8f`).
- [ ] If gateway will be changed/deployed with this release: verified gateway backup exists and restore procedure reviewed (`PHASE_7_BACKUP_AND_RESTORE_REPORT.md`); encryption key availability confirmed via secret manager without printing it.
- [ ] Incident contact and rollback decision maker identified.

## 7. Deployment and post-deploy verification

- [ ] Deploy triggered in Hostinger for the recorded commit; deployment log clean (`[umba-website] ...` startup message).
- [ ] `curl -sS -I https://code.umbaconsulting.com/` → HTTP/2 200; CSP with current hash, XFO DENY, nosniff, referrer, permissions, COOP, HSTS, `Cache-Control: no-cache`, `X-Robots-Tag: index, follow`.
- [ ] Routes return expected status: `/download`, `/docs`, `/docs/getting-started`, `/models`, `/free-ai`, `/developers`, `/pricing`, `/about`, `/legal/privacy`, `/legal/terms`, `/legal/licenses`, `/account`, `/console`, `/console/api-keys` → 200; unknown route → 404.
- [ ] Deployed HTML references the new hashed bundle and that asset URL returns 200.
- [ ] `/api/health` returns expected 503 (no gateway) or proxied response (gateway configured).
- [ ] `/account` / `/console` headers show `private, no-store` and `noindex, nofollow`.
- [ ] If gateway configured: sign-in/sign-up/session/sign-out and console workspace/API key flows smoke-tested with a dedicated test account (no production credentials in logs, no real secrets printed).
- [ ] No new console errors/5xx in Hostinger logs during smoke window.
- [ ] Deployment record completed with commit SHA, CSP hash, asset hash, operator, timestamp, results.

## 8. If any item fails

Do not proceed or roll back per `docs/HOSTINGER_ROLLBACK_GUIDE.md`. Record the failure and owner decision; do not change DNS, force-push, bypass required checks, or mark credential alerts resolved without evidence.
