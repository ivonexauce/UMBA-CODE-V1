# Hostinger Deployment Guide — UMBA CODE Website

Target: `https://code.umbaconsulting.com`
Repository: `ivonexauce/UMBA-CODE-V1`
Package: `services/website/`
Audience: repository owner / Hostinger account holder
Status: procedure for the user to run. Phase 7 did **not** deploy, change DNS, or modify Hostinger settings.

This complements the earlier `docs/WEBSITE_HOSTINGER_DEPLOYMENT.md` (which records the existing live deployment and Hostinger capability findings). Follow this guide after the Phase 7 PR is merged (or point Hostinger at the PR branch for a preview deployment).

---

## 1. What Hostinger publishes

- Hostinger Web App (Node.js) with framework preset **Other**.
- The **Other** preset exposes no editable build command (`None`), so Hostinger publishes the committed `services/website/dist/` directory as-is.
- Entry file: `services/website/server.mjs` (plain Node ESM, >= 20.19; zero runtime npm dependencies).
- Build root: repository root (Hostinger runs dependency install) or `services/website/` if configured with that working directory; the app entry is `services/website/server.mjs`.
- Output/static directory: `services/website/dist` (the app serves it using `UMBA_DIST_DIR` or the path relative to `server.mjs`).

Because no build runs on Hostinger, **any website source change must be built locally and the regenerated `dist/` committed** before deployment.

## 2. Pre-merge / pre-deploy local build (required if source changed)

```bash
cd services/website
bun install --frozen-lockfile --lockfile-only   # or from repo root: bun install --frozen-lockfile
bun test             # expect 66 pass, 0 fail
bun run typecheck    # bun check
bun run typecheck:tsc
bun run build        # expect 41 routes + 404.html, sitemap.xml, robots.txt, csp-hashes.json, .htaccess
git status --short   # ensure dist/ has no untracked .ssr/ or node_modules; commit dist/ changes
```

On the current branch the build produces CSP hash `sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=` and a new bundle `dist/static/index-B6VM-QRW.js` (replacing `index-BYgbPM_p.js`). Rebuilds after future content changes may change the hashed bundle name and CSP hash; always commit the freshly generated `dist/`.

## 3. Hostinger deployment steps (owner action)

1. Confirm the Phase 7 PR has been merged to `main` and the merge commit contains the regenerated `services/website/dist/` (or choose the PR branch temporarily for preview).
2. In Hostinger hPanel → Websites → `code.umbaconsulting.com` → Web App / GitHub deployment:
   - Confirm GitHub is connected to `ivonexauce/UMBA-CODE-V1` and the repository is authorized for the selected branch.
   - Branch: `main` for production (or `feature/umba-code-website-production-readiness` only for preview; switch back to `main` after merge).
   - Framework preset: `Other` (leave build command as `None`).
   - Entry file: `services/website/server.mjs`.
   - Node version: 20, 22, or 24 (>= 20.19; 22/24 preferred).
   - Root/working directory: repository root; if Hostinger asks for an app root, use `services/website` only if `server.mjs` and `dist/` resolve relative to it (the server defaults `DIST_DIR` to `dist` next to `server.mjs`, so both root and package-root work as long as `services/website/server.mjs` is the entry).
3. Configure environment variables in hPanel per `docs/HOSTINGER_ENVIRONMENT_VARIABLES_TEMPLATE.md`. At minimum leave `PORT`/`HOST` to Hostinger's runtime defaults. Set `UMBA_GATEWAY_ORIGIN` only if a production HTTPS gateway is deployed and reachable.
4. Trigger deployment (push to the selected branch or use the hPanel deploy button).
5. Watch deployment logs for startup line `[umba-website] /api/* proxy: disabled ...` (or `enabled -> <origin>`). Failure to find `dist/` triggers a one-time `bun run build` fallback that may fail on Hostinger's runtime; the committed `dist/` must be present.

## 4. Post-deploy smoke verification

Run read-only checks (from any machine):

```bash
curl -sS -I https://code.umbaconsulting.com/
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/download
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/docs/getting-started
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/models
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/developers
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/account
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/console
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/this-does-not-exist   # expect 404
curl -sS -i https://code.umbaconsulting.com/api/health                                      # expect 503 GATEWAY_NOT_CONFIGURED unless origin set
curl -sS -I https://code.umbaconsulting.com/account | grep -iE 'cache-control|x-robots-tag' # expect private, no-store / noindex, nofollow
```

Expected headers on `/` (set by `server.mjs`, plus Hostinger CDN additions):

- `Content-Security-Policy` containing `default-src 'self'`, `script-src 'self' 'sha256-<current hash>'`, `frame-ancestors 'none'`, `object-src 'none'`
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`
- `Strict-Transport-Security` on HTTPS, `Cache-Control: no-cache` for public HTML
- Hostinger may add a second `Content-Security-Policy: upgrade-insecure-requests`; browsers intersect both, so the site must not load HTTP subresources (it does not).

Confirm the downloaded HTML references the new hashed bundle (`/static/index-B6VM-QRW.js`) and that `https://code.umbaconsulting.com/static/index-B6VM-QRW.js` returns 200.

## 5. Optional gateway proxy

Account and Console features require a reachable UMBA Gateway:

1. Deploy the gateway using `deploy/` and `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` (owner infrastructure action; not part of Phase 7).
2. Ensure the gateway public origin is HTTPS and its `UMBA_PUBLIC_URL` matches the public URL used by browser cookies.
3. Set `UMBA_GATEWAY_ORIGIN=https://<gateway-origin>` in Hostinger env vars and redeploy/restart the app.
4. Verify `/api/auth/get-session` and `/api/umba/health` through `https://code.umbaconsulting.com` and confirm cookies are host-only (`Domain` stripped by proxy).
5. If no gateway is ready, leave `UMBA_GATEWAY_ORIGIN` unset: `/api/*` returns 503 `GATEWAY_NOT_CONFIGURED` and the UI shows honest unavailable states. Do not configure a fake origin.

## 6. Troubleshooting

| Symptom | Likely cause | Action |
|---|---|---|
| Site shows old build/hash | `dist/` not rebuilt/committed or Hostinger still on old commit | Rebuild, commit `dist/`, push, redeploy |
| 404 on all routes or startup crash | Wrong entry file or missing `dist` | Verify entry `services/website/server.mjs`, Node >= 20.19, committed `dist/` |
| CSP blocks JSON-LD | CSP hash stale after rebuild | Ensure committed `dist/csp-hashes.json` and `server.mjs` come from same build; redeploy full commit |
| `/api/*` returns 503 `GATEWAY_NOT_CONFIGURED` | `UMBA_GATEWAY_ORIGIN` unset | Expected unless gateway deployed; set env var and restart |
| `/api/*` returns 503 `GATEWAY_UNREACHABLE` | Origin set but unreachable/timeout/HTTP disallowed | Verify HTTPS origin, network reachability, gateway health, TLS certificate |
| Login fails after gateway setup | Cookie/origin mismatch or proxy header | Check `UMBA_PUBLIC_URL`, `Origin` handling, `Set-Cookie` host-only, HTTPS |
| Account/console pages show unavailable for orgs/usage | Backend endpoints not implemented | Expected design; not a deploy fault |

## 7. Security rules

- Never commit `.env` files, gateway encryption keys, OAuth secrets, or API keys to the website repo.
- Only `UMBA_GATEWAY_ORIGIN` (a scheme+host+optional port, no path/userinfo) is needed by the website process.
- Do not change DNS, nameservers, repository visibility, or Hostinger settings as part of a retry without owner approval.
- Keep `dist/` in sync with source in the same commit.

## 8. Rollback

See `docs/HOSTINGER_ROLLBACK_GUIDE.md`.
