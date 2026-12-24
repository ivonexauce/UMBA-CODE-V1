# Phase D4 — Desktop Reliability Audit

## Method
Phase D3 OpenCode Drive (`OPENCODE_DRIVE`) with real backend engine plus packaged-app isolated launch. All Phase D3 evidence is in `docs/evidence/phase-d3/` (20 PNGs, `drive-client.ts`, `REPORT.md`).

## Workflow Re-verification Summary (Phase D3)
| Workflow | Status | Evidence |
|----------|--------|----------|
| First-launch welcome / guest mode | PASS | `welcome-screenshot.png` (D1), Drive + functional-test.sh fresh state |
| Local-first startup / no mandatory pairing | PASS | `connect_screen/mod.rs` empty registry = local mode; stale `disableLocalServer` auto-undone |
| Optional UMBA Account login | PASS (GUI list + guest copy) / NOT TESTED (live production BackAI OAuth) | Settings sidebar shows UMBA Account; guest copy |
| Provider configuration & model switching | PASS | `04-model-selected.png`, `19-providers.png`; OpenRouter/Nvidia/Google connected |
| Real AI coding session & code generation | PASS | `07-response.png`, `calc.py` created with `add`, `subtract` |
| File editing | PASS | `09-edit-result.png`, `calc.py` updated with `multiply` |
| Integrated terminal | PASS | `10`–`12` PNGs + persistent-pty snapshot (`TERMINAL_OK`, `3.13.9`, error output) |
| Browser panel | PASS | `13`–`16` PNGs (`Example Domain`, back/forward, clean close) |
| Settings / About page / branding | PASS | `17`–`19` PNGs; About website, version, copyright, OpenCode trademark attribution |
| Restart recovery & persistence | PASS | `20-after-restart.png`, 3 persisted sessions, model + project + files retained |
| Shutdown / process cleanup | PASS | `functional-test.sh`: clean SIGTERM exit, no app children, no isolated orphans |

## Desktop Guardrails
`cd packages/desktop && bash scripts/guardrails.sh` → **14/14 passed in 23.8s** (arch-check, file-size, folder-shape, dialog-size, tables-check, plugin-props, external-open, engine-revision, office-engine-revision, text-clip, private-strings, motion-check, net-trust, cursor-allow).

## Known Stability Notes
- Build profile must be `release-thin` (fat LTO + 1 CGU OOM-killed on 8 GB host).
- Full-concurrency `bun test` in `packages/core` can trigger a Bun v1.5.0 crash on this 8 GB host; use `--concurrency=2`.
- Apple Developer ID signing / notarization: explicitly out of scope; ad-hoc signed dev builds only.

## Conclusion
Desktop reliability: **PASS** for all macOS development-build workflows verified via real Drive GUI + packaged-app launch. No reproducible application defect remained open at end of Phase D3; no product source change was required in Phase D4.
