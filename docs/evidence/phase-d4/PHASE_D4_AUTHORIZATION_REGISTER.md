# Phase D4 — Authorization Register

All external actions below require explicit owner authorization and were **NOT** performed in Phase D4.

| # | Action | Status | Reason / Owner Requirement |
|---|--------|--------|----------------------------|
| 1 | Revoke/rotate six exposed GitHub PATs | **BLOCKED** | Owner must identify alert IDs/types in GitHub Security → Secret scanning and revoke tokens; no rotation performed |
| 2 | Enable GitHub secret scanning / push protection / branch protection | **BLOCKED** | GitHub settings modification requires owner approval |
| 3 | Create `origin/dev` branch or approve targeting `main` | **BLOCKED** | `AGENTS.md` expects `dev`, but no local/origin `dev` exists; owner decision required |
| 4 | Push `feature/phase-d1-desktop-build` | **BLOCKED** | No push without authorization |
| 5 | Open/update GitHub PR | **BLOCKED** | No PR creation without authorization |
| 6 | Merge into `dev` or `main` | **BLOCKED** | No merge without authorization; credential alerts must be resolved first |
| 7 | Create GitHub Release / publish artifacts | **BLOCKED** | Explicitly forbidden in this phase |
| 8 | Apple Developer ID signing / notarization | **OUT OF SCOPE** | Owner has no Apple Developer account; ad-hoc dev builds explicitly accepted for this phase |
| 9 | Provision Hostinger VPS / DNS for `code.umbaconsulting.com` | **BLOCKED** | No DNS or deployment without explicit approval |
| 10 | Provision production secrets / BackAI endpoint / TLS | **BLOCKED** | Owner must supply via secret manager; no credentials handled here |
| 11 | Override pinned BackAI dev Postgres superuser credentials | **BLOCKED** | Production deployment action; must occur before first production DB initialization |
| 12 | Windows / Linux builds or packaging | **OUT OF SCOPE** | macOS only for Phase D4 |
| 13 | Delete worktrees / reset branches / force-push / rewrite history | **FORBIDDEN** | Strict restriction |
| 14 | Delete regeneratable build caches (`packages/desktop/target`, `node_modules`) | **NOT EXECUTED** | 3.4 GiB disk free; requires owner approval and prior artifact copy-out |

## Performed (Local, Authorized by Mission)
- Read-only audits of branches, worktrees, reports, source, Git history (no credential values printed), database, gateway, desktop, performance, site, CI configs.
- Local commits on `feature/phase-d1-desktop-build` from prior phases preserved; Phase D4 adds documentation evidence only.
- Local automated tests and Drive GUI verification (no external side effects).
