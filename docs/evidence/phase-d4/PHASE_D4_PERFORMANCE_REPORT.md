# Phase D4 — Performance Report (MacBook Air M2, 8 GB / 256 GB)

## Measured Host State (2026-12-24 17:xx IST)
| Metric | Measured |
|--------|----------|
| Load average | 4.55, 4.58, 5.16 |
| CPU usage | 16.4% user, 23.49% sys, 60.45% idle |
| Physical memory | 7540M used (1408M wired, 2917M compressor), 74M unused |
| Data volume | 228Gi total, 198Gi used, **3.4Gi available (99%)** |

## Disk Consumption in Phase D4 Worktree
| Path | Size | Regeneratable? |
|------|------|----------------|
| `packages/desktop/target` | 3.4 GB | Yes (Cargo build cache + staged app) |
| `node_modules` | 9.6 GB | Yes (`bun install`) |
| `packages/cli/dist` | 272 MB | Yes (`bun run script/build.ts --skip-web-ui`) |
| `docs/evidence` | 29 MB | No — evidence, preserve |

## CPU / Memory Bottlenecks Observed
1. **Rust release linking** (`rustc --crate-name opencode_desktop`, `-C lto=thin -C codegen-units=4`) is the dominant build cost (~20 min on this host, ~0.9 GB RSS); fat LTO (`release`) OOM-killed — documented blocker requiring `OPENCODE_RUNE_PROFILE=release-thin`.
2. **CLI Bun compile** (`script/build.ts --skip-web-ui`) took ~2 min after dependencies were cached; first dependency install took ~24 min (`338 packages installed [1442.01s]`).
3. **`bun test` full concurrency** in `packages/core` (434 files) crashed Bun v1.5.0 (`Trap instruction`); with `--concurrency=2` it completed in ~162–202 s without crash.
4. **Desktop guardrails** 14/14 in 23.8 s; root `bun check` 35 tasks in 27.2 s; `umba` tests 2.0 s; gateway tests 2.44 s.

## Safe Cleanup Procedures (NOT executed here — requires owner approval)
- Only remove regeneratable build caches after verifying artifacts are copied outside `target/`:
  - `packages/desktop/target/` (3.4 GB) — recreates via `build-app.sh`; preserve `target/macos-app/UMBA Code Dev.app` by copying it to the release artifacts directory first.
  - `packages/cli/dist/` (272 MB) — recreates via CLI build.
- Do **not** delete `docs/evidence/`, worktrees, user data, or `.umba`/configuration.
- Avoid parallel Rust + Bun builds on this 8 GB host; build sequentially.
- Consider pruning Bun's global install cache only after confirming offline rebuild is not needed.

## Startup Time Observations
- Desktop app process alive and UI rendered within ~5–10 s of `open -n`.
- Local CLI engine registers `service-local.json` and answers `/api/info` within ~5–10 s of app launch.
- Drive UI endpoint serves within ~6 s.

## Conclusion
Performance is **adequate for local development builds** with `release-thin` and `--concurrency=2`, but disk headroom (3.4 GiB) and full-concurrency test instability are active constraints. No destructive cleanup performed.
