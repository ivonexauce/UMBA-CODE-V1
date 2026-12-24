# Phase D4 — Hostinger Deployment Preparation Plan

**Target domain**: `code.umbaconsulting.com`
**Authorization**: NOT DEPLOYED — plan only. No DNS, hosting, or secret changes performed.

## 1. Distinguish the Five Deployment Surfaces

| Surface | Current Architecture | Hostinger Fit |
|---------|----------------------|---------------|
| **1. Static website** | `services/site` is SolidStart + Nitro (`@solidjs/start`, `nitro`), currently built with `bun script/build.ts` and deployed via Cloudflare (`cf deploy`). Static assets can be exported/hosted anywhere. | Hostinger Shared / Business: static export only. If SSR/Nitro API routes are needed, use VPS. |
| **2. API / gateway** | `umba/gateway` is a persistent Node/Bun HTTP server with `/healthz`, `/readyz`, `/metrics`, `/api/desktop-auth/*`, `/api/umba/*` and SQLite/Postgres backing; requires `UMBA_PROVIDER_ENCRYPTION_KEY`, trusted-proxy config and outbound BackAI connectivity. | **Requires Hostinger VPS or Kubernetes-grade host** (persistent process + Docker Compose). Shared hosting cannot run it. |
| **3. Database** | SQLite for local dev; Postgres required for production (BackAI stack + gateway with RLS and restricted role). | Hostinger VPS with managed Postgres or self-hosted Postgres on persistent volume; shared MySQL is incompatible. |
| **4. Desktop distribution** | macOS ARM64 `.dmg`/`.zip`, ad-hoc signed dev builds (Phase D1/D3). | Host as downloadable static artifacts behind HTTPS (object storage or Hostinger VPS static dir); not a hosting runtime. Record SHA-256; clearly label "ad-hoc signed development build". |
| **5. UMBA Account authentication** | Desktop PKCE S256 broker (`umba/gateway/src/desktop-auth.ts`) ↔ BackAI identity endpoints; HTTPS callback origin required. | Requires valid public HTTPS origin (`code.umbaconsulting.com`), TLS termination, and BackAI endpoint configuration. |

## 2. Recommended Hosting Tier
**Hostinger VPS (Docker-capable, >= 4 GB RAM / 2 vCPU minimum; 8 GB recommended)** — or a managed container host — for gateway + Postgres + reverse proxy. Hostinger shared hosting is suitable only for a static marketing/download mirror, not the full product.

## 3. Configuration Templates (No Secrets)
Environment keys required (values from owner secret manager only):
- `UMBA_ENV=production`
- `UMBA_PROVIDER_ENCRYPTION_KEY` (base64 32-byte key)
- `UMBA_TRUST_PROXY` / trusted proxy CIDRs
- `UMBA_METRICS_TOKEN` (>= 16 chars; block `/metrics` at reverse proxy)
- `DATABASE_URL` / `AF_STACK_APP_DB_PASSWORD` (override dev `afstack`)
- `BACKAI_URL` / BackAI session/API credentials
- `UMBA_ALLOWED_ORIGINS` = `https://code.umbaconsulting.com`
- `UMBA_AUDIT_LOG` on persistent volume (`0600`)

See `deploy/.env.example`, `deploy/compose.yaml`, `deploy/compose.prod.yaml`, `deploy/Dockerfile.gateway`, and `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`.

## 4. Reverse Proxy, TLS, Routing
- Caddy or nginx terminating TLS for `code.umbaconsulting.com` (Hostinger DNS pointed by owner only after approval).
- Route `/` to static site / download mirror; `/api/*`, `/healthz`, `/readyz`, `/api/desktop-auth/*` to gateway upstream on loopback.
- Deny `/metrics` publicly; allow only loopback or `UMBA_METRICS_TOKEN`.
- HSTS, CSP, secure cookie flags; no plaintext HTTP to gateway.

## 5. Health Checks, Logging, Monitoring, Backup
- Liveness `/healthz`, readiness `/readyz`, gateway `/api/umba/health`.
- Append-only audit log `0600` with rotation at 10 MiB; redacted; query strings stripped.
- Prometheus `/metrics` scraped internally with `UMBA_METRICS_TOKEN`.
- Backups: Postgres dump + persistent volume + audit log; **exclude `.encryption-key`** (store key separately in secret manager); periodic restore drill on isolated staging host.

## 6. Deployment & Rollback Procedure (Owner-Approval Gated)
1. Provision Hostinger VPS + DNS + TLS (owner approval).
2. Generate/load secrets in secret manager; override dev Postgres superuser and loopback trusted origins.
3. Pull pinned commit; build gateway container; `docker compose -f deploy/compose.yaml -f deploy/compose.prod.yaml up -d`.
4. Run migrations on fresh DB, verify `/readyz`, `/healthz`, rate limits, audit log, encrypted credential round-trip, backup + restore drill.
5. Smoke test desktop PKCE flow against real BackAI endpoint.
6. Rollback: retain previous image tag + DB snapshot; stop new stack, restore snapshot, start previous tag; never roll back schema without reviewing migration reversibility.

## 7. Blockers Before Deployment
- **BLOCKED**: Six GitHub exposed-PAT alerts unresolved (see `PHASE_D4_SECURITY_AUDIT.md`).
- **BLOCKED**: No production secrets, BackAI endpoint, TLS certificate, or Hostinger host provisioned.
- **BLOCKED**: No Docker daemon on this development host for full Compose validation.
- **BLOCKED**: Owner approval required for DNS/deploy.
