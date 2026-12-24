# Phase D5 — Outstanding Blockers & Owner Actions

## Hard Blockers to Public Release / Production Merge
| # | Blocker | Owner Action |
|---|---------|--------------|
| 1 | Six previously reported exposed GitHub PAT secret-scanning alerts remain unresolved | Review GitHub Security → Secret scanning, revoke affected tokens, audit usage, confirm remediation. Values are never retrieved or printed here. |
| 2 | Integration branch not defined (`origin/dev` missing; `AGENTS.md` expects `dev`) | Create `origin/dev` or authorize targeting `main`. |
| 3 | No authorization to push/merge/publish | Approve PR creation, merge, and (separately) draft prerelease tag `v0.0.0-dev-1-rc1`. |
| 4 | Ad-hoc signed build (no Developer ID/notarization) | Accepted as development/rc build by owner decision; do not market as notarized public installer. Gatekeeper will warn on clean macOS installs. |

## Production Prerequisites (Owner-Controlled; Not Executed)
- Hostinger VPS provisioning, DNS for `code.umbaconsulting.com`, TLS/HTTPS, secret manager.
- Production gateway + Postgres (override pinned BackAI dev superuser credentials and loopback trusted origins), `UMBA_PROVIDER_ENCRYPTION_KEY` in secret manager, BackAI production endpoint.
- Publish GitHub Release with Phase D3 DMG/ZIP + SHA-256 so website download centre shows real links; otherwise the site correctly displays "No public installer is published yet".
- Windows / Linux builds if desired in a later phase (no verified builds exist).

## Known Non-Blocking Limitations
- Docker-only `umba` test failure (`docker` absent); Bun v1.5.0 full-concurrency crash on 8 GB host; 4 timing-sensitive core test failures.
- Live production UMBA Account / BackAI OAuth, SCA audit, penetration test: NOT TESTED.
- Disk headroom 3.4 GiB; safe regeneratable cache cleanup documented in `PHASE_D4_PERFORMANCE_REPORT.md` (not executed).

## Requested Next External Action (Approval Required)
Owner approval to (1) resolve the 6 credential alerts, (2) confirm integration base branch, and (3) authorize pushing `feature/phase-d1-desktop-build` and opening the draft PR. No push, merge, release publication, or deployment was performed.
