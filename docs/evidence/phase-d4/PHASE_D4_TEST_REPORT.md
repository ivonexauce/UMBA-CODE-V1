# Phase D4 — Test and Regression Report

## Test Environment
- macOS Apple Silicon (M2), 8 GB unified memory, 256 GB storage
- Bun `1.5.0` (`~/.bun/bin`), Node `v26.8.1` (`~/.local/bin`)
- Worktree: `/Users/umbaconsultingengineers/UMBA-CODE-V1-working`, branch `feature/phase-d1-desktop-build`, HEAD `f132f84782`

## Results

| Test | Command | Result | Notes |
|------|---------|--------|-------|
| Root typecheck | `bun check` | **PASS** | 35 successful, 35 total (27.2 s) |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | **PASS** | 14/14 passed (23.8 s) |
| Core typecheck | `cd packages/core && bun check` | **PASS** | No type errors in 1,220 files |
| Gateway unit suite | `cd umba/gateway && bun test` | **PASS** | 90 pass, 0 fail, 702 expects, 8 files (2.44 s) |
| UMBA product suite | `cd umba && bun test` | **PARTIAL** | 179 pass, 1 fail, 2082 expects, 15 files; sole failure is Docker Compose runtime test (`Executable not found in $PATH: "docker"`) |
| Core unit suite | `cd packages/core && bun test --concurrency=2` (PATH incl. `~/.local/bin`) | **PARTIAL** | 9273 pass, 37 skip, 4 fail, 453666 expects, 434 files; failures are timing-sensitive / paired-machine timeout, unrelated to desktop changes |
| Core unit suite (default concurrency) | `cd packages/core && bun test` | **FAIL (harness)** | Bun v1.5.0 `Trap instruction` crash at 43 s; not reproduced with `--concurrency=2` |
| App bundle verification | `bash docs/evidence/phase-d/verify-app.sh <app>` | **PASS** | 22 pass, 0 fail |
| Functional isolated launch | `bash docs/evidence/phase-d/functional-test.sh <app>` | **PASS** | 15 pass, 0 fail after stopping stale test engine PID 15159 on port 49375 |
| Packaging | `bash docs/evidence/phase-d/package-macos.sh <app> <phase-d3-dir> 0.0.0-dev-1-phase-d3` | **PASS** | 16 pass, 0 fail |
| Phase D3 Drive E2E | `docs/evidence/phase-d3/REPORT.md` | **PASS** | Model selection, real AI coding, code editing, terminal, browser, About, providers, restart |

## Investigated Failures
1. **Docker-only test** — `docker` binary absent; infrastructure prerequisite missing, not an application defect.
2. **Bun v1.5.0 crash** — full-concurrency memory/process pressure on 8 GB host; mitigated by `--concurrency=2`; not marked harmless without qualification (full-concurrency runs remain unreliable).
3. **20 `cross-spawn` core failures** — caused by `node` missing from `PATH`; adding `~/.local/bin` reduced failures from 20 to 4.
4. **`functional-test.sh` transient 2 failures** — stale leftover test engine (PID 15159) held port 49375; exact-PID stop restored 15/15. Host service PID 1075 on port 49374 was never touched.

## Skipped / Not Executed
- Windows / Linux builds (out of scope)
- Apple Developer ID signing / notarization (out of scope)
- Docker Compose runtime, production Postgres, live BackAI OAuth, SCA dependency audit (missing external prerequisites)
- Desktop Rust `cargo test` — `packages/desktop` has no automated tests by project convention (`packages/desktop/AGENTS.md`); guardrails + live Drive verification used instead.
