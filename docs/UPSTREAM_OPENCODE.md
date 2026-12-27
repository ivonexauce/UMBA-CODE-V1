# Upstream OpenCode

## Source and history

- Upstream repository: `https://github.com/anomalyco/opencode` (default branch `dev`)
- License: MIT (root `LICENSE` adds `Copyright (c) 2026 ivonexauce (UMBA CODE)` and preserves the upstream `Copyright (c) 2025 opencode` notice; see also `NOTICE`)
- Upstream commit used as HEAD at import: `e5d6b2769452a1043975da2828190c829e465f56` (`chore(desktop): bump rune pin to 6c45abd088 (#72280)`)
- Upstream base commit recorded during provenance checks: `297acbc9a6fc51a54fa0cf38cca8b8b9f32c52ba`
- Published `main` on `origin` (`https://github.com/ivonexauce/UMBA-CODE-V1`) is a clean, single-root history containing only the focused, incremental UMBA CODE commits authored by `ivonexauce`, starting from the upstream `dev` source tree at the pinned commit above. Upstream commit objects are not part of the published history.
- The full upstream commit history (30,000+ commits) is retained locally on the `upstream-history` branch and through the `upstream` remote for provenance, audit, and future syncs; it is not pushed to `origin`. `LICENSE` and `NOTICE` continue to credit OpenCode contributors.

Remotes:

```
origin    https://github.com/ivonexauce/UMBA-CODE-V1.git
upstream  https://github.com/anomalyco/opencode.git
```

The default branch of `origin` is `main`.

## What UMBA changes on top of upstream

- **Branding only** inside upstream code: product name/title strings, logo/favicon/app icons, desktop/mobile/web manifest metadata, welcome/loading/About/error copy references, TUI logo/theme additions (`packages/tui/src/theme/assets/v2/umba.json` and theme defaults), CLI command/help text, root `README.md`, and `NOTICE`. The complete list is in `BRANDING_CHANGES.md`.
- **Additive UMBA code**: `umba/` (gateway, console, mock LLM, scripts), `deploy/` (compose overlay, gateway Dockerfile, env example), and `docs/`. These live outside upstream package source trees, except the branding edits above.
- **Repository hygiene**: `.gitignore` adds `.umba/`; `.dockerignore` re-includes Linux engine binaries under `packages/cli/dist/cli-linux-{x64,arm64}/bin/opencode` so the gateway image build can copy them.

There is no fork of the engine algorithm, no removed OpenCode feature, and no added agent orchestration layer. OpenCode behaviours (sessions, providers, model selection, agents, tools, terminal, file editing, projects, git, history, context, permissions, MCP, integrations, config, API/SDK, desktop/web) remain upstream.

## Upstream sync procedure

`main` and `upstream/dev` have no common ancestor because published `main` is a clean single-root history. Sync by applying an upstream snapshot as a single commit so `main` stays linear and authored by `ivonexauce`:

```bash
git fetch upstream
git checkout main
git merge --allow-unrelated-histories --squash upstream/dev
# Resolve conflicts: keep UMBA-only files (umba/, deploy/, docs/, NOTICE) and re-apply UMBA branding where upstream changed the same files.
git commit -m "chore(upstream): sync OpenCode snapshot <new-pinned-commit>"
```

After committing:

1. Resolve conflicts in branding-touched files. The intended UMBA values are listed in `docs/BRANDING_CHANGES.md`. Prefer re-applying the UMBA string/asset changes over accepting upstream branding.
2. Rebuild the engine and check CLI branding:
   ```bash
   cd packages/cli
   bun install
   bun run build --single --skip-web-ui     # or --skip-web-ui for cross targets
   ./dist/cli-<os>-<arch>/bin/opencode --version
   ./dist/cli-<os>-<arch>/bin/opencode --help | head -5
   ```
   The `--help` header should read "UMBA CODE command line interface".
3. Run checks from the repository root:
   ```bash
   bun run check
   cd umba/gateway && bun test
   ```
4. Re-run the gateway end-to-end script against a running stack (`umba/scripts/e2e-gateway.sh`, optionally `UMBA_E2E_PROMPT=1`) and update `docs/UMBA_CODE_V1_ARCHITECTURE.md` if the engine HTTP API shape changed (the gateway's route adapters in `umba/gateway/src/api.ts` and engine config generation in `umba/gateway/src/engine.ts` are the main compatibility points).
5. Bump the pinned commit and provenance notes in this file, `NOTICE` if needed, and `docs/SAAS_FOUNDATION_SELECTION.md` only if BackAI is re-pinned.

## Compatibility notes

- The gateway targets the OpenCode v2 engine HTTP API observed at the pinned upstream commit: `POST /api/session`, `GET /api/session/:id`, `GET /api/session/:id/message?order=asc|desc&limit<=200`, `POST /api/session/:id/prompt`, `POST /api/session/:id/model`, `POST /api/session/:id/interrupt`, `GET/POST /api/session/:id/permission[/:requestId/reply]`, `GET /api/session/:id/diff`, `GET /api/fs/list`, `GET /api/fs/read/:path`, `GET /api/vcs/status`, `GET /api/vcs/diff`, and `GET /api/info` for readiness. If upstream changes these shapes, adapt `umba/gateway/src/api.ts` and `engine.ts`.
- The gateway generates v2 config (`providers.backai` with `@opencode/ai/providers/openai-compatible`) and passes it via `OPENCODE_CONFIG_CONTENT`; `update: "disable"` and `share: "disabled"` are set so the hosted engine does not self-update or publish shares.
- The engine binary may be named `opencode` upstream; the gateway invokes it through `UMBA_BIN` (container: `/usr/local/bin/umba`). The build bakes `OPENCODE_CLI_NAME='umba'` so compiled binaries show `umba` in usage and version output (verified `umba v0.0.0-main-202612171843` / help header "UMBA CODE command line interface" on a rebuilt macOS binary; container image build verified `umba v0.0.0-main-202612171844`).
- Desktop (`packages/desktop`, Rust/Rune): the real macOS arm64 native binary was built (`BUILD_RC=0`) and offscreen fixture scenes rendered + element tree verified during Phase 2 (`docs/evidence/v1-phase2/native-desktop/`); web bundle embedding still needs `pwsh`/`OPENCODE_WEB_DIR` for CLI builds but is not required for the native desktop run. Desktop icon/metadata files were updated for branding. Interactive native clicks and installers remain unverified. |
