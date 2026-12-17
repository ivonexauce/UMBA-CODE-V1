# Branding Changes

UMBA CODE is a minimal rebrand of upstream OpenCode. Only product identity (names, titles, logos, icons, manifests, attribution) and the UMBA additions under `umba/`, `deploy/`, and `docs/` differ from upstream `anomalyco/opencode@e5d6b27694`. Layout, navigation, components, engine logic, and features are unchanged.

## Artwork

The supplied UMBA lion mark was recolored to the OpenCode identity palette and cleaned (stray background/defect paths removed):

| Role | Color |
| --- | --- |
| Dark mark background | `#131010` |
| Dark mark base (lion) | `#FDFCFC` |
| Details | `#5A5858` |
| Light mark background | `#FDFCFC` |
| Light mark base (lion) | `#17181C` |
| Details | `#5A5858` |

Source SVG pairs:

- `packages/identity/mark.svg` (512×512, dark background `#131010`, base `#FDFCFC`) and `packages/identity/mark-light.svg` (light background `#FDFCFC`, base `#17181C`); both have `<title>UMBA CODE</title>` and `aria-label="UMBA CODE"`.
- `.github/assets/logo-ornate-dark.png` and `.github/assets/logo-ornate-light.png` (README banner, 784×176 PNG): the recolored mark beside styled "UMBA CODE" wordmark text. The dark-theme banner uses the dark mark and light text; the light-theme banner uses the light mark and dark text. PNG is used instead of an SVG with an embedded base64 mark because the embedded light SVG was invalid, which broke the GitHub README logo.

Raster assets regenerated from the SVG mark:

- `packages/identity/mark-96x96.png`, `mark-192x192.png`, `mark-512x512.png`, `mark-512x512-light.png`
- `packages/ui/src/assets/favicon/favicon.ico`, `favicon-v3.ico`, `favicon.svg`, `favicon-v3.svg`, `favicon-96x96.png`, `favicon-96x96-v3.png`, `apple-touch-icon.png`, `apple-touch-icon-v3.png`
- `packages/desktop/apps/desktop/assets/icon-prod/`: `32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, `art-512.png`, `icon.png`, `icon.ico`, `icon.icns`, and `linux/{16,22,24,32,48,64,128,256}.png`
- `packages/desktop/apps/web/pwa/icons/`: `apple-touch-icon.png`, `favicon-32.png`, `favicon-96.png`, `icon-192.png`, `icon-512.png`, `maskable-192.png`, `maskable-512.png`
- UMBA Console copies: `umba/gateway/console/assets/mark.svg`, `favicon.svg`, `mark-512.png` (512×512), `apple-touch-icon.png` (180×180)

The UMBA Console uses the same lion mark in its sidebar header, sign-in panel, and favicon (served from the gateway origin under a strict CSP).

## Product name and metadata

| File | Change |
| --- | --- |
| `package.json` | root `name`: `opencode` → `umba-code`; `description` → "UMBA CODE — AI-powered engineering workspace, built on OpenCode" |
| `README.md` | rewritten for UMBA CODE with the Quick start, architecture summary, documentation index, attribution, and upstream sync note |
| `NOTICE` | new: UMBA CODE attribution, upstream OpenCode MIT notice, BackAI Apache-2.0 notice, artwork palette note |
| `packages/desktop/apps/desktop/Cargo.toml` | desktop package description → "UMBA CODE (Rune), the native desktop client for UMBA CODE" (crate/package keys unchanged) |
| `packages/desktop/apps/desktop/assets/icon-prod/icon.icon/icon.json` | icon group/layer names → `UMBA CODE` |
| `packages/desktop/apps/desktop/assets/theme.json` | theme `name` → `UMBA CODE` |
| `packages/desktop/apps/desktop/assets/themes.json` | `oc-2` theme `name` → `UMBA CODE` |
| `packages/desktop/apps/web/index.html` | `<title>` and `apple-mobile-web-app-title` → `UMBA CODE` |
| `packages/desktop/apps/web/pwa/manifest.webmanifest` | `name` → `UMBA CODE`, `short_name` → `UMBA` |
| `packages/ui/src/assets/favicon/site.webmanifest` | `name` → `UMBA CODE`, `short_name` → `UMBA` (referenced by `packages/ui/src/components/favicon.tsx`, updated to the UMBA title) |
| `services/site/public/site.webmanifest` | `name` → `UMBA CODE`, `short_name` → `UMBA` |

## CLI (`packages/cli`)

Product strings only; command behavior unchanged. The compiled binary bakes the CLI command name as `umba` (`packages/cli/script/build.ts` sets `OPENCODE_CLI_NAME: "'umba'"`, overriding the `"opencode"` default; still overridable through the define), so `--help` usage and `--version` read `umba …` while user-facing copy says UMBA CODE. Verified after rebuild: `umba v0.0.0-main-202612171843`, `USAGE umba <subcommand> [flags] [<directory>]`.

- `script/build.ts` — `OPENCODE_CLI_NAME` define changed from `"opencode"` to `"umba"`.
- `src/commands/commands.ts` — root command description "UMBA CODE command line interface", default name `umba`, `--directory` description, login label ("UMBA CODE Login").
- `src/acp/service.ts` — agent info name "UMBA CODE".
- `src/commands/handlers/upgrade.ts`, `uninstall.ts`, `pair.ts`, `src/mini-host.ts`, `src/mini.ts`, `src/server-process.ts` — error/help text references updated from OpenCode to UMBA CODE / `umba` (for example `umba mini requires a TTY stdout`, `umba service set port …`).

## TUI (`packages/tui`)

- New theme asset `packages/tui/src/theme/assets/v2/umba.json` (UMBA copy of the default v2 theme, registered alongside `opencode.json` and `opencode-classic.json`) and default theme name/source switched to `umba` in `src/theme/index.ts`, `src/context/theme.tsx`, `src/app.tsx`.
- `src/logo.ts`, `src/component/logo.tsx` — ASCII-art TUI wordmark replaced with "UMBA CODE" lettering plus a compact glyph, with narrow/medium layout thresholds adjusted for the new art.
- `src/component/dialog-update.tsx` — "Update UMBA CODE", "Updating UMBA CODE", "UMBA CODE is already up to date."
- `src/component/dialog-pair.tsx`, `src/feature-plugins/sidebar/footer.tsx`, `src/component/terminal-pane.tsx` — terminal title / footer branding (`UMBA CODE`, `UMBA | …`).
- `src/component/error-component.tsx`, `src/util/error.ts`, `src/util/error-details.ts`, `src/mini/footer.permission.tsx`, `src/mini/runtime.lifecycle.ts`, `src/mini/splash.ts`, `src/mini/theme.ts`, `src/routes/session/permission.tsx`, `src/attention.ts` — user-facing copy updated to UMBA CODE (crash screen, update prompts, config hints, permission labels).
- `src/context/theme.tsx` — first-run hint copy: "UMBA CODE is ready. Connect an authorized model provider to start."

The observed running TUI still shows the UMBA splash/logo and title strings; layout and keybindings are untouched.

## Repository hygiene

- `.gitignore`: adds `.umba/` (local pinned BackAI clone and generated env).
- `.dockerignore`: un-ignores `packages/cli/dist/cli-linux-x64/` and `cli-linux-arm64/` engine binaries so `deploy/Dockerfile.gateway` can copy them into the gateway image.

## Not changed (intentionally)

- The `@opencode/*` package names, internal import specifiers, data/config directories (`opencode` config/schema identifiers, environment variable names like `OPENCODE_CONFIG_CONTENT`), and protocol/schema fields stay upstream-compatible for upstream syncs and third-party plugins.
- No UI redesign, no component removal, no engine feature changes.
- Localized README files (`README.*.md` other than `README.md`) were not rebranded in V1.
- Desktop/mobile were only updated at the asset/metadata/string level; see `KNOWN_LIMITATIONS.md`.
