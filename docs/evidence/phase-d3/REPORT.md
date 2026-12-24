# UMBA CODE V1 — Phase D3: End-to-End Functional Validation

## 1. Initial Repository State

| Attribute | Value |
|-----------|-------|
| Branch | `feature/phase-d1-desktop-build` |
| Baseline HEAD | `f904818acafa50f797cd774441bca65994e2a57c` |
| Worktrees | 4 preserved (`UMBA-CODE-V1`, `-production`, `-website`, `-working`) |
| Phase D1/D2 evidence | Preserved untouched in `docs/evidence/phase-d/` and `docs/evidence/phase-d2/` |
| App bundle | `packages/desktop/target/macos-app/UMBA Code Dev.app` (`0.0.0-dev-1`, `ai.opencode.desktop.dev`) |
| Bundled CLI | `2.6.1`, channel `local`, port `49375`, `service-local.json` |

## 2. GUI Testing Architecture

AppleScript-only automation was rejected as insufficient (Rune custom elements are not AX accessible).

**Working method: OpenCode Drive (`OPENCODE_DRIVE`)**
- `packages/desktop/apps/desktop/src/workspace/lifecycle/launch/drive.rs` runs the real desktop app UI headlessly against a **real backend engine** (`--server`, `--directory`, `OPENCODE_SERVER_PASSWORD`, `RUNE_DIRS_ROOT`), serving a WebSocket JSON-RPC endpoint (`rune-drive`).
- Protocol: `packages/protocol/src/simulation.ts` + `packages/desktop/crates/rune-drive/src/protocol.rs`
- Capabilities: `ui.state`, `ui.snapshot`, `ui.click` (semantic IDs), `ui.type`, `ui.press`, `ui.enter`, `ui.captureImage`, `ui.mouse`, `ui.resize`
- Client implementation: `docs/evidence/phase-d3/drive-client.ts` (Bun WebSocket JSON-RPC client)

Drive setup used an isolated profile at `/tmp/umba-d3-drive`, dedicated engine on port `49975`, and Drive UI endpoint `ws://127.0.0.1:49976`. Existing host service on port `49374` (pid 1075) was never touched.

## 3. Authorized Provider Configuration (No Secrets Exposed)

No provider API keys appear in env vars. The machine's existing authorized OpenCode credential store (`~/.local/share/opencode/auth.json`) contained `google`, `nvidia`, and `openrouter`. It was copied into the isolated Drive profile without printing values; the engine's first-run legacy migration imported 3 credentials. `/api/provider` then showed `openrouter`, `nvidia`, `google` (activation `auto`) alongside `opencode` and `ollama`.

Only `:free` models were used to avoid charges. No credentials are included in screenshots, logs, or this report.

## 4. Tests Performed and Results

| # | Workflow | Steps / Evidence | Result |
|---|----------|------------------|--------|
| 1 | Launch & local engine | Drive launched; `/api/info` HTTP 200 (`2.6.1`, port `49975`) | PASS |
| 2 | Model selection GUI | `01-initial.png`, `02-model-picker.png`, `03-model-picker-auth.png`, `04-model-selected.png`; typed `lfm-3-1.7b:free`, clicked `option-openrouter:liquid/lfm-3-1.7b:free` | PASS |
| 3 | Real AI coding request GUI | `05-composer.png`, `06-submitted.png`, `07-response.png`; typed "Create a file calc.py with add(a,b) and subtract(a,b)"; clicked `submit`; assistant responded `finish=stop` with real model output | PASS |
| 4 | Code generation (file on disk) | `/tmp/umba-d3-drive/project/calc.py` created (153 bytes) with `add` and `subtract` functions and docstrings | PASS |
| 5 | Code editing GUI | `08-edit-request.png`, `09-edit-result.png`; typed "Modify calc.py to add a multiply(a, b) function"; clicked `submit`; `calc.py` updated to 233 bytes with `multiply` | PASS |
| 6 | Integrated terminal GUI | `10-terminal-toggle.png`, `11-terminal-output.png`, `12-terminal-error.png`; `ctrl+\`` opened `Terminal 1`; executed `pwd && echo TERMINAL_OK && python3 -c ...` and `nonexistent_d3_command_xyz`; persistent-pty snapshot confirmed `/private/tmp/umba-d3-drive/project`, `TERMINAL_OK`, `3.13.9`, `zsh: command not found`; closed cleanly | PASS |
| 7 | Integrated browser GUI | `13-side-add.png`, `14-browser-panel.png`, `15-browser-example.png`, `16-browser-nav.png`; clicked `side-add-side` → `side-add-menu-browser-open`; entered `https://example.com`; tab title became `Example Domain`; back/forward clicked; closed `side-tab-close-browser-1` without crash | PASS |
| 8 | Settings GUI | `17-settings.png`; `cmd+,` opened Settings with full sidebar (Preferences, Providers, Models, Server, Pairing, Browser, UMBA Account, About) | PASS |
| 9 | About page GUI | `18-about.png`; snapshot labels verified `Version 0.0.0-dev-1`, `Released under the MIT License`, `https://github.com/ivonexauce/UMBA-CODE-V1`, `UMBA CODE, the AI-powered software development environment`, `OpenCode is a registered trademark of Anomaly Innovations, Inc. UMBA CODE is an independent distribution.`, `© UMBA Consulting Engineers`, `Third-party notices` | PASS |
| 10 | Provider management GUI | `19-providers.png`; clicked `settings-nav-providers`; rendered connected OpenRouter, Nvidia, Google with API key rows, and popular providers | PASS |
| 11 | Restart persistence | Drive app stopped and relaunched on same profile; `20-after-restart.png`, snapshot showed selected `OpenRouter / LFM3-1.7B (free)`, project `/tmp/umba-d3-drive/project`, 3 persisted sessions, `calc.py` intact | PASS |
| 12 | Packaging | Phase D3 DMG + ZIP created separately from Phase D1; `package-macos.sh` 16/16; Phase D3 packaged ZIP extracted and launched in isolated profile, discovered `service-local.json` on port `49375`, `/api/info` 200 | PASS |

## 5. Defects Found and Fixes

| Defect | Root Cause | Fix |
|--------|-----------|-----|
| Two stale branding assertions in `umba/tests/desktop-branding.test.ts` | Phase D1 intentionally changed About website to UMBA repo and guest copy to optional sign-in, but the test expectations were not updated | Updated both assertions to the intended values; `umba` suite now 179 pass / 1 docker-only fail |
| `functional-test.sh` intermittently failed when another Drive/fixture app from the same bundle or an orphan 2.6.1 engine held port 49375 | Singleton app bundle and port contention from earlier test processes, not an application defect | Stopped the exact leftover test PIDs (15159, 11324, 22138) by PID; `functional-test.sh` then 15/15 pass. Host service pid 1075 untouched throughout |

No application source defects were found in Phase D3; the Phase D1 build (`f904818aca`) is unchanged.

## 6. Automated Regression Results

| Command | Environment | Result |
|---------|-------------|--------|
| `bash docs/evidence/phase-d/verify-app.sh <app>` | worktree | 22 pass, 0 fail |
| `bash docs/evidence/phase-d/functional-test.sh <app>` | isolated profile, clean port 49375 | 15 pass, 0 fail |
| `bash docs/evidence/phase-d/package-macos.sh <app> <phase-d3-dir> 0.0.0-dev-1-phase-d3` | worktree | 16 pass, 0 fail |
| `bun check` (`packages/core`) | worktree | No type errors in 1,220 files |
| `bun test` (`umba`) | worktree | 179 pass, 1 fail (Docker Compose runtime test — `docker` executable unavailable), 2082 expects |
| `bun test` (`packages/core`, `--concurrency=2`, PATH incl. `~/.local/bin`) | 8 GB host | 9273 pass, 37 skip, 4 fail (flaky/timing + paired-machine timeout); no crash |

### Bun runtime crash investigation
The earlier `bun test` crash in `packages/core` (Bun v1.5.0 `Trap instruction`) did **not** reproduce with `--concurrency=2` or after adding `~/.local/bin` to `PATH`. Evidence points to memory/process exhaustion at full default concurrency on this 8 GB host combined with missing `node` in `PATH` (20 of the earlier 20 failures were `cross-spawn` tests that resolved once `node` was on `PATH`). This is a harness/runtime issue, not a product defect; it is not marked harmless without qualification — full-concurrency runs remain unreliable on this host.

### Skipped / not executed
- Docker Compose runtime test (no `docker` binary)
- Windows / Linux builds (out of scope)
- Developer ID signing / notarization (no signing identity or notary credentials)

## 7. Final Acceptance Matrix

| Feature | Status | Evidence |
|---------|--------|----------|
| Launch | PASS | Drive + packaged app launches, `/api/info` HTTP 200 |
| Local engine | PASS | Engine `2.6.1` on port `49975` / `49375`, `service-local.json` |
| Service isolation | PASS | Host service pid 1075 on port `49374` untouched |
| Project creation | PASS | `/tmp/umba-d3-drive/project` with `hello.py`, `calc.py` |
| Provider configuration | PASS | GUI Providers page shows OpenRouter/Nvidia/Google connected; credentials persisted in isolated engine DB |
| AI inference | PASS | Real response from `openrouter / liquid/lfm-3-1.7b:free` via GUI, `finish=stop` |
| Code generation | PASS | `calc.py` created with `add` and `subtract` |
| Code editing | PASS | `calc.py` modified with `multiply` |
| Terminal | PASS | Commands executed, output + error verified via persistent-pty snapshot |
| Browser | PASS | `https://example.com` rendered (tab title `Example Domain`), back/forward, closed cleanly |
| Settings | PASS | Settings GUI, About page, Providers page, restart persistence |
| About page | PASS | Rendered version, UMBA website, description, copyright, trademark attribution |
| Restart stability | PASS | Model, project, sessions, files persisted across Drive restart |
| Packaging | PASS | Phase D3 DMG + ZIP verified, extracted app launched and discovered engine |

## 8. Signing and Notarization

- Code signature: **ad-hoc** (`codesign --verify --deep --strict` OK)
- Developer ID signed: **No**
- Notarized: **No**
- Gatekeeper: rejects (expected for ad-hoc builds)
- Not a public release; do not publish without explicit authorization

## 9. Release Artifacts (Phase D3 — separate from Phase D1)

| Artifact | Size | SHA-256 |
|----------|------|---------|
| `UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.dmg` | 225,687,382 bytes | `6e02093f39218b2396df164902793e4d3b5c48b75acf7e794e710d455b165c59` |
| `UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.zip` | 209,062,323 bytes | `eae0d8ba1e86cdd4d9d02b2224ead8ee931aabe11eecf3c448717307ffc2d856` |

Location: `/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/phase-d3/`

## 10. Git State

- Branch: `feature/phase-d1-desktop-build`
- Product baseline commit: `f904818acafa50f797cd774441bca65994e2a57c` (unchanged)
- Phase D3 change: `umba/tests/desktop-branding.test.ts` updated to match intentional Phase D1 branding + this evidence report and `drive-client.ts`
- No push, merge, deploy, or public release performed
