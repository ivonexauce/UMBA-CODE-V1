# Phase D5 — Validation Results

Environment: macOS Apple Silicon M2, 8 GB unified memory, Bun 1.5.0, Node v26.8.1; worktree `UMBA-CODE-V1-working`, branch `feature/phase-d1-desktop-build`, HEAD `8fa60c98e6`.

| Check | Command | Result | Notes |
|-------|---------|--------|-------|
| Baseline & branch audit | `git status`, `git worktree list`, `git for-each-ref` | PASS | 4 worktrees + Phase D1–D4 evidence preserved; host service pid 1075 on 49374 running |
| Checksum verification | `shasum -a 256 -c UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.sha256` | PASS | DMG and ZIP both OK |
| Artifact metadata / signature | `codesign -dv`, `plistlib`, `lipo -archs`, `cat opencode-cli.version` | PASS | `ai.opencode.desktop.dev`, `0.0.0-dev-1`, arm64, `Signature=adhoc`, CLI `2.6.1` |
| Website unit suite (production worktree) | `cd UMBA-CODE-V1-production/services/website && bun test` | PASS | 66 pass, 0 fail, 2193 expects, 6 files |
| Website build output presence | `ls services/website/dist` | PASS | Prerendered routes, `404.html`, `sitemap.xml`, `robots.txt`, `csp-hashes.json`, `.htaccess` |
| App verification (Phase D3 artifact) | `bash docs/evidence/phase-d/verify-app.sh <app>` | PASS | 22 pass, 0 fail |
| Functional isolated launch | `bash docs/evidence/phase-d/functional-test.sh <app>` | PASS | 15 pass, 0 fail (host 49374 untouched) |
| Packaging | `bash docs/evidence/phase-d/package-macos.sh ...` | PASS | 16 pass, 0 fail |
| Root typecheck | `bun check` | PASS | 35/35 |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | PASS | 14/14 |
| Gateway tests | `cd umba/gateway && bun test` | PASS | 90 pass, 0 fail, 702 expects |
| UMBA product tests | `cd umba && bun test` | PARTIAL | 179 pass, 1 fail (Docker Compose runtime — `docker` absent) |
| Core tests | `cd packages/core && bun test --concurrency=2` | PARTIAL | 9273 pass, 37 skip, 4 fail (timing/paired-machine) |
| Core tests (default concurrency) | `cd packages/core && bun test` | FAIL (harness) | Bun v1.5.0 crash (`Trap instruction`); not reproduced with `--concurrency=2` |
| Drive E2E (Phase D3) | `docs/evidence/phase-d3/REPORT.md` | PASS | All GUI workflows, real free-model AI coding, terminal, browser, About, restart |

## Skipped / Not Executed
- No new desktop rebuild (limited free disk; no product source changes since Phase D3 artifacts).
- Windows / Linux builds (out of scope).
- Apple Developer ID signing / notarization (out of scope per owner).
- GitHub PR/API checks (`gh` unavailable/unauthenticated).
- Hostinger deployment, DNS, TLS, VPS provisioning (owner action).
- Security testing or credential remediation (out of scope for Phase D5).
- Production BackAI OAuth / live account flow (not available).
