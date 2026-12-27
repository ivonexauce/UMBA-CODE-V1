# Hostinger Rollback Guide — UMBA CODE Website

Target: `https://code.umbaconsulting.com`
Audience: repository owner / Hostinger account holder
Scope: rollback of a website deployment. Does not authorize DNS/nameserver/repository-visibility changes.

## 1. When to roll back

Roll back if any of the following occurs after a deployment and is not a transient CDN/runtime blip:

- `/` returns 5xx or fails to load CSS/JS (missing static asset or stale CSP hash blocking scripts);
- `/download`, `/docs`, `/models`, `/developers`, `/account`, `/console`, or `/pricing` returns 404/500;
- `server.mjs` crashes at startup or restart-loops;
- CSP/XFO/HSTS/COOP headers disappear from responses;
- `/api/*` proxy misbehaves (for example exposes errors or breaks cookies) after setting `UMBA_GATEWAY_ORIGIN`;
- security review finds an unintended content or behavior regression.

## 2. Option A — Hostinger deployment rollback (fastest)

Hostinger Web Apps support rollback to a previous deployment (observed capability: up to 2 rollbacks per app).

1. In hPanel → Websites → `code.umbaconsulting.com` → Web App → Deployments, locate the last known-good deployment (live baseline recorded at commit `2c6adcda8f`, served with CSP hash `sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=` and earlier bundle hash from that deployment).
2. Use **Rollback** on that deployment and confirm in the UI.
3. Wait for the deployment status to become successful, then run §4 smoke checks.
4. Note: rollback count is limited (up to 2); restore the branch/commit at the source rather than relying on repeated UI rollbacks.

## 3. Option B — Git revert + redeploy (durable)

If the bad change is already merged to the deployed branch:

1. Identify the commit(s) to revert (do not force-push or rewrite history).
   ```bash
   git log --oneline -10 -- services/website
   ```
2. Revert the offending commit on a new branch and open a PR, or use GitHub's Revert button on the merge commit after owner approval.
3. If website source changed, rebuild and commit `dist/` in the revert branch:
   ```bash
   cd services/website
   bun run build
   git status --short   # include updated dist/ asset hashes/CSP hash
   ```
4. Merge through normal review/checks (merge gates still apply) and let Hostinger auto-deploy from `main`, or trigger deploy manually.
5. Verify hashed asset names and CSP hash in the deployed HTML match the revert build.

## 4. Post-rollback verification

```bash
curl -sS -I https://code.umbaconsulting.com/
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/download
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/docs/getting-started
curl -sS -o /dev/null -w '%{http_code}\n' https://code.umbaconsulting.com/this-does-not-exist   # 404
curl -sS -i https://code.umbaconsulting.com/api/health                                      # 503 GATEWAY_NOT_CONFIGURED unless gateway configured
```

Checklist:

- [ ] `/` HTTP 200 over HTTPS, valid certificate, HTTP→HTTPS redirect intact.
- [ ] CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS present.
- [ ] HTML references the JS/CSS bundle that exists under `/static/` (200).
- [ ] `/account` and `/console*` return `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
- [ ] Unknown route returns the custom 404 with status 404 and `no-store`.
- [ ] If gateway origin was changed, verify `/api/auth/get-session` and `/api/umba/*` behavior and cookie host-only behavior; if gateway itself is faulty, unset `UMBA_GATEWAY_ORIGIN` and redeploy to restore 503 `GATEWAY_NOT_CONFIGURED` honest state while keeping the public site functional.
- [ ] No secrets appear in HTML, JS, headers, or logs.

## 5. Environment variable rollback

- If a bad `UMBA_GATEWAY_ORIGIN` value was set: remove/restore the previous value in hPanel, restart/redeploy the app, then confirm `/api/health` returns the expected 503 or proxied response.
- `UMBA_DIST_DIR`, `PORT`, `HOST` should normally be left at defaults/Hostinger-provided values. Restore prior values and restart.

## 6. Database/backend note

The website itself has no database and stores no user data in the browser. Rolling back the static site does not roll back the gateway. If a backend/gateway change is also faulty, follow `docs/BACKUP_AND_DISASTER_RECOVERY_PLAN.md` and `docs/PHASE_7_BACKUP_AND_RESTORE_REPORT.md` (stop gateway/quiesce writes, restore verified backup via `umba/gateway/src/backup.ts`, keep `UMBA_PROVIDER_ENCRYPTION_KEY` custody separate, verify `/healthz` and data). Never restore over a live database without owner approval.

## 7. Incident record

Record after rollback:

- time detected / time rolled back / total downtime;
- deployed commit and rolled-back commit (or rollback target);
- symptom and affected routes;
- whether Hostinger UI rollback or Git revert was used;
- smoke-check results and headers observed;
- follow-up fix PR and preventive action.

Do not include secrets in the record. Do not change DNS or nameservers as part of rollback unless the domain itself is broken and the owner explicitly authorizes it.
