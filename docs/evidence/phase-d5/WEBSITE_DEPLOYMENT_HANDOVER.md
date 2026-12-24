# Phase D5 — Website Deployment Handover (Owner Action)

**Target**: `https://code.umbaconsulting.com`
**No deployment, DNS or Hostinger change was performed.** All steps below are for the owner.

## Independence
The official UMBA CODE website (`services/website`, `@umba/website`) is a separate React/Vite static prerendered site with a zero-dependency Node ESM server (`server.mjs`). It deploys independently of the desktop `.dmg`/`.zip` and the gateway/backend. Source: production worktree `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` on branch `feature/umba-code-website-production-readiness` (`ca239e07e2`).

## Build Commands (Local, Verified)
```bash
cd /Users/umbaconsultingengineers/UMBA-CODE-V1-production/services/website
bun test                # 66 pass, 0 fail, 2193 expects (6 files)
bun run typecheck       # bun check
bun run typecheck:tsc   # tsc --noEmit
bun run build           # writes dist/ (41 routes + 404.html, sitemap.xml, robots.txt, csp-hashes.json, .htaccess)
```
Commit regenerated `dist/` if source changed — Hostinger's "Other" preset publishes `services/website/dist/` as-is with no editable build command.

## Output Directory
`services/website/dist/`; entry file `services/website/server.mjs` (Node >= 20.19, 22/24 preferred).

## Required Environment Variable Names (No Values)
From `docs/HOSTINGER_ENVIRONMENT_VARIABLES_TEMPLATE.md` (values supplied by owner via Hostinger hPanel/secret manager):
- Website/server: `NODE_ENV`, `PORT`, `HOST`, `UMBA_HOST`, `UMBA_PORT`, `UMBA_DIST_DIR`, `UMBA_PUBLIC_URL`, `UMBA_ENV`
- Gateway proxy (optional, only if a production HTTPS gateway exists): `UMBA_GATEWAY_ORIGIN`, `UMBA_API_RATE_LIMIT_PER_MINUTE`, `UMBA_AUTH_RATE_LIMIT_PER_MINUTE`, `UMBA_TRUST_PROXY`
- Gateway/backend when deployed on VPS: `UMBA_PROVIDER_ENCRYPTION_KEY`, `UMBA_DATA_DIR`, `UMBA_AUDIT_LOG`, `UMBA_METRICS_TOKEN`, `UMBA_DESKTOP_CLIENT_ID`, `UMBA_DESKTOP_REDIRECT_URI`, `UMBA_DEFAULT_MODEL`, `UMBA_EXTRA_MODELS`, `UMBA_MAX_PROMPT_CHARS`, `UMBA_ENGINE_UID_BASE`, `UMBA_LLM_REMOTE_URL`, `UMBA_LLM_REMOTE_TOKEN`

## Domain Mapping
`code.umbaconsulting.com` → Hostinger Web App (Node.js, framework preset `Other`), branch `main` after integration (or `feature/umba-code-website-production-readiness` for preview). TLS terminated by Hostinger. Full backend/gateway requires Hostinger VPS (see `PHASE_D4_HOSTINGER_DEPLOYMENT_PLAN.md`) — shared hosting serves the website only.

## Download Links & Honest States
`src/pages/Download.tsx` fetches published GitHub Releases via `RELEASES_API_URL`. Until the owner publishes a GitHub Release with the Phase D3 DMG/ZIP, the site shows an explicit "No public installer is published yet" state — no fake download links. Platform notes state macOS arm64 only; Windows/Linux are explicitly uncompiled/untested. Free provider quotas are distinguished from paid services.

## Deployment Dependencies
- Separate: desktop artifact hosting (GitHub Releases or static mirror) + SHA-256 checksums.
- Optional: production gateway + Postgres + BackAI identity on VPS with `UMBA_GATEWAY_ORIGIN` proxy.
- UMBA Account / BackAI production availability is **NOT** validated locally; do not advertise as live.

## Rollback
Redeploy the previous known-good `dist/` commit (or switch Hostinger branch back), verify `/`, `/download`, `/docs/getting-started`, `/models` return 200, and set `UMBA_GATEWAY_ORIGIN` to empty if the gateway is unhealthy. No database schema rollback needed for static site.
