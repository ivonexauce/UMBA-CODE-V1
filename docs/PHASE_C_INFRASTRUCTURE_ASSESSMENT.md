# UMBA CODE V1 — Phase C1: Infrastructure Assessment

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** C1 — Infrastructure discovery and assessment  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-c-staging-e2e` @ `d552b0a5c0df57241548f25f6f3c7fe643c29b98`  
**Status:** COMPLETE — staging stack **cannot be provisioned on this host**; no cloud CLI available; no billable resources created

---

## 1. Host discovery

| Attribute | Value |
|-----------|-------|
| Operating system | macOS 26.6.2 (Build 25G83) |
| CPU architecture | Apple M2 (arm64) |
| RAM | 8 GiB (8,589,934,596 bytes) |
| Disk available | 1.5 GiB (root: 89% used; data volume: 100% used) |
| Disk total | 228 GiB |

## 2. Toolchain availability

| Tool | Status | Path | Relevance |
|------|--------|------|-----------|
| `bun` | ✅ | `~/.bun/bin/bun` (v1.4.5, not on default PATH) | Gateway runtime, tests, engine build |
| `cargo` / `rustc` | ✅ | `~/.cargo/bin/` | Desktop Rust crate builds |
| `python3` | ✅ | `/usr/bin/python3` | E2E script helper |
| `openssl` | ✅ | `/usr/bin/openssl` | Key generation |
| `curl` | ✅ | `/usr/bin/curl` | HTTP probing |
| `git` | ✅ | `/usr/bin/git` | Version control |
| `node` | ❌ MISSING | — | BackAI customer-app (Next.js) cannot build |
| `npm` | ❌ MISSING | — | — |
| `go` | ❌ MISSING | — | BackAI runtime (Go) cannot build |
| `docker` | ❌ MISSING | — | Docker Compose staging cannot run |
| `docker-compose` | ❌ MISSING | — | — |
| `postgres` / `psql` | ❌ MISSING | — | BackAI database cannot run |
| `pg_ctl` / `initdb` | ❌ MISSING | — | — |
| `aws` CLI | ❌ MISSING | — | AWS account configured (~/.aws) but not operable |

## 3. Cloud / infrastructure accounts

| Account | Config present | CLI available | Billable resources creatable |
|---------|---------------|---------------|------------------------------|
| AWS | ✅ (`~/.aws/config`, region `ap-southeast-2`; `~/.aws/credentials` `[default]`) | ❌ No `aws` CLI | ⚠️ Requires explicit approval (not created) |
| Azure | ❌ No `~/.azure` | — | — |
| GCP | ❌ No `~/.config/gcloud` | — | — |
| Hostinger | N/A (website hosting only) | — | — |

No cloud credentials or environment variables (`AWS_*`, `AZURE_*`, `GCP_*`, `HOSTINGER_*`) are set in the shell environment. AWS access keys exist in `~/.aws/credentials` but were not inspected (secret material). No `aws` CLI is installed, so no AWS resources can be queried or provisioned from this host.

## 4. Disk space constraint

Only **1.5 GiB** is available across the root and data volumes (both at 89–100% capacity). A minimal BackAI staging stack (Postgres + Go runtime + Next.js customer-app + Bun gateway + container images) requires several gigabytes of disk for images and container layers. **This host cannot run Docker Compose staging.**

## 5. Infrastructure assessment conclusion

| Question | Answer |
|----------|--------|
| Can staging run on this host? | ❌ No — missing Docker, Postgres, Go, Node; insufficient disk |
| Is there an existing staging host? | ❌ None discovered |
| Can AWS resources be provisioned? | ⚠️ AWS account configured but no CLI; requires explicit approval before any billable resource creation |
| Can Docker Compose v2 run? | ❌ No Docker daemon |
| Can BackAI be built locally? | ❌ No Go, no Node |

## 6. Required human actions to unblock Phase C2–C6

| Action | Owner | Why |
|--------|-------|-----|
| Provision a Linux host (x86-64 or arm64) with Docker Compose v2, ≥4 GiB RAM, ≥20 GiB free disk | Infrastructure owner / user approval | Required to run `umba/scripts/deploy.sh` and BackAI stack |
| Install AWS CLI (or provide existing staging host credentials) | User | If AWS is to be used for staging |
| Explicit approval to create billable cloud resources | User | Mandatory before any infrastructure purchase/creation |
| Provide real AI provider API key (e.g. OpenRouter/OpenAI/Anthropic/Google/Groq/Cerebras) | Account owner | Required for real AI inference (Phase C5–C6) |
| Do not modify production DNS | — | Mandatory constraint |

## 7. Credential-independent work that CAN proceed

The following do not require staging infrastructure and are safe to continue on this host:

- Gateway regression tests (bun) — 180 pass / 0 fail baseline
- Engine binary build (darwin-arm64) — verified
- Documentation updates
- Code-level defect fixes

## 8. Git / branch state

| Ref | Value |
|-----|-------|
| Current branch | `feature/phase-c-staging-e2e` |
| HEAD | `d552b0a5c0df57241548f25f6f3c7fe643c29b98` |
| Working tree | clean |
| `main` | `78bd910eb3` (untouched) |
| `upstream-history` | `0d1ffab9ac` (never pushed to origin) |
| Other worktrees | All preserved (Phase 4, production, website) |
| `.umba` | Never staged |

No push, merge, publish, deploy, DNS change, Hostinger modification, or production-credential change has been made.
