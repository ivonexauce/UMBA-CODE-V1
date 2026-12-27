# Branding Changes

UMBA CODE is a minimal rebrand of upstream OpenCode. Only product identity (names, titles, logos, icons, manifests, attribution) and the UMBA additions under `umba/`, `deploy/`, and `docs/` differ from upstream `anomalyco/opencode@e5d6b27694`. Layout, navigation, components, engine logic, and features are unchanged.

## Artwork

The supplied UMBA lion mark was recolored to the OpenCode identity palette and cleaned (stray background/defect paths removed):

| Role | Dark mark | Light mark |
| --- | --- | --- |
| Background | Navy `#14243A` | Cream `#F7F5F0` |
| Base (lion) | Cream `#F7F5F0` | Navy `#14243A` |
| Details / mane | Gold `#B49A63` | Deep gold `#7D6938` |

Phase 2 brand accents: Navy `#14243A`, Cream `#F7F5F0`, Gold `#B49A63`, Blue `#245B8F`.

Source SVG pairs:

- `packages/identity/mark.svg` (512×512, dark background `#14243A`, base `#F7F5F0`, details `#B49A63`) and `packages/identity/mark-light.svg` (light background `#F7F5F0`, base `#14243A`, details `#7D6938`); both have `<title>UMBA CODE</title>` and `aria-label="UMBA CODE"`.
- `.github/assets/logo-ornate-dark.png` and `.github/assets/logo-ornate-light.png` (README banner, 784×176 PNG): the recolored mark beside styled "UMBA CODE" wordmark text. The dark-theme banner uses the dark mark with cream title and gold subtitle; the light-theme banner uses the light mark with navy title and deep-gold subtitle. PNG is used instead of an SVG with an embedded base64 mark because the embedded light SVG was invalid, which broke the GitHub README logo.

Raster assets regenerated from the SVG mark (all PNGs verified readable with the expected dimensions and RGB/RGBA mode):

- `packages/identity/mark-96x96.png`, `mark-192x192.png`, `mark-512x512.png`, `mark-512x512-light.png` (the previously corrupt light raster was regenerated)
- `packages/ui/src/assets/favicon/favicon.ico`, `favicon-v3.ico`, `favicon.svg`, `favicon-v3.svg`, `favicon-96x96.png`, `favicon-96x96-v3.png`, `apple-touch-icon.png`, `apple-touch-icon-v3.png`, `web-app-manifest-192x192.png`, `web-app-manifest-512x512.png`
- `packages/desktop/apps/desktop/assets/icon-prod/` and `icon-dev/`: `32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, `art-512.png`, `icon.png`, `icon.ico`, `icon.icns`, `linux/{16,22,24,32,48,64,128,256}.png`, `icon.icon/Assets/icon.png` / `icon-1024.png`; legacy `assets/icon/`, `icon.ico`, `icon.icns`, and `stray-icon.icns`
- `packages/desktop/apps/web/pwa/icons/`: `apple-touch-icon.png`, `favicon-32.png`, `favicon-96.png`, `icon-192.png`, `icon-512.png`, `maskable-192.png`, `maskable-512.png` (maskable icons scale the mark to 80% on navy)
- UMBA Gateway console copies: `umba/gateway/console/assets/mark.svg`, `favicon.svg`, `mark-512.png` (512×512), `apple-touch-icon.png` (180×180)

The UMBA Gateway console uses the same lion mark in its sidebar header, sign-in panel, and favicon (served from the gateway origin under a strict CSP). The embedded first-frame favicon in `packages/desktop/crates/opencode-kit/src/model/mod.rs` and `packages/desktop/plugins/browser/icons/console-logo.svg` use the same navy/gold palette.

## UI palette and loading surfaces

- Desktop theme `packages/desktop/apps/desktop/assets/theme.json`: `oc-2` palette rebalanced toward navy-tinted neutrals and blues, with a `gold-*` scale centered on Phase 2 gold (`gold-400 #c9b17a`, `gold-500 #b49a63`, `gold-600 #99804d`, `gold-700 #7d673b`) and a `blue-*` scale centered on Blue (`blue-400 #7fa7cd`, `blue-600 #245b8f`).
- `packages/desktop/apps/desktop/assets/themes.json`: default `oc-2` theme renamed `UMBA CODE`.
- Desktop loading/PWA shell `packages/desktop/apps/web/index.html` and `boot.js`: theme-color and first-paint skeleton surfaces use Phase 2 cream `#f7f5f0` for light mode and navy `#14243a` for dark mode, with navy-tinted borders/text.
- PWA manifests: `packages/desktop/apps/web/pwa/manifest.webmanifest` uses cream light colors and navy dark colors; `packages/ui/src/assets/favicon/site.webmanifest` uses navy theme/background colors.
- Gateway console `umba/gateway/console/styles.css` and `index.html`: Phase 2 navy/cream/gold console palette aligned with the desktop-auth pages (`--accent:#b49a63`, `--blue:#245b8f` for informational states); manifest theme/background `#14243a`. `desktop-auth.css` uses navy `#14243a`, panel `#1c2f47`, gold `#b49a63`, blue `#245b8f`.
- Localized product names: `packages/desktop/crates/opencode-i18n/locales/rune/en.json` (50 `UMBA CODE` references) and `official/en.json` (83 references) carry UMBA CODE naming, description, copyright, and website; remaining upstream-provider references stay intentional. Non-English locale catalogs were not revised in V1.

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

## Desktop packaging and OS bundles

User-visible names and copyright were updated in build, packaging, and installer entry points while keeping upstream-compatible internal identifiers:

- `packages/desktop/apps/desktop/scripts/build-app.sh` and `validate-app.sh`: product names `UMBA CODE`, `UMBA CODE Dev`, `UMBA CODE (Rune) Beta`; macOS `NSHumanReadableCopyright` = `Copyright © <year> UMBA Consulting Engineers`. Bundle identifiers (`ai.opencode.desktop*`), executables (`OpenCode` / `OpenCode Dev`), URL schemes (`opencode`), and icon directory names remain unchanged for Squirrel/Electron/Rune update compatibility.
- `packages/desktop/apps/desktop/scripts/package-linux.sh`: Linux `.deb`/`.rpm`/AppImage app names and artifact stem `UMBA-CODE-Rune-<version>-linux-<arch>`; existing compatibility relaunch paths and package `Replaces:` identifiers stay upstream-compatible.
- `packages/desktop/apps/installer/scripts/package.ps1`, `apps/installer/src/main.rs`, `apps/installer/Cargo.toml`, `apps/installer/setup.manifest`, `apps/desktop-thin/Cargo.toml`, `apps/desktop-thin/src/main.rs`, `apps/desktop/src/workspace/lifecycle/launch/boot.rs`, `crates/win-install/src/product.rs`: Windows setup product/publisher names `UMBA CODE`, `UMBA CODE (Rune) Beta`, `UMBA CODE Dev`, publisher `UMBA Consulting Engineers`, homepage `https://github.com/ivonexauce/UMBA-CODE-V1`, Windows artifact stem `UMBA-CODE-Rune-<version>-windows-<arch>`. Assembly manifest identities were renamed to `UMBAConsultingEngineers.*`; the `opencode-desktop.exe` executable and installer internals remain unchanged.
- Desktop Rust user-visible strings: window/title fallbacks, settings title suffix, About website, Help/feedback/issue links (now pointing to `github.com/ivonexauce/UMBA-CODE-V1`), performance panel, connect screen brand label, keep-awake reason, CLI missing/restart errors, system uninstall text, MCP session/instruction text, and updater fallback copy.
- The in-app Documentation link now points to `https://github.com/ivonexauce/UMBA-CODE-V1/tree/main/docs` and feedback links to the UMBA CODE repository issue templates.

## UMBA Account naming

User-facing account branding is **UMBA Account** (application **UMBA CODE**); **BackAI** remains the internal authentication/backend foundation.

- `packages/desktop/plugins/umba-account/locales/en.json`: title remains `UMBA Account`, button `Sign in`; descriptions now read "Sign in to UMBA CODE with your UMBA Account through your system browser.", "Sign in with your UMBA Account to connect UMBA CODE on this device. Sign-in opens in your system browser.", and "Connected through your UMBA Account (tenant {{tenant}})."
- `packages/desktop/plugins/umba-account/plugin.toml` and `init.js`: manifest description uses UMBA Account wording; `backai` search keywords removed from account settings/command search.
- `umba/gateway/src/server.ts`, `umba/gateway/console/desktop-auth.js`, `umba/gateway/console/app.js`: gateway-hosted sign-in page, callback verification message, console auth footnote, provider/keys copy, and desktop-auth help text use UMBA Account wording. Help text points to Settings › UMBA Account.
- `README.md`, `docs/DEPLOYMENT.md`, `docs/V1_BACKAI_AUTHENTICATION.md`, `docs/UMBA_CODE_V1_ARCHITECTURE.md`: current user-facing journey and navigation labels updated to UMBA Account.
- Preserved intentionally (internal/backend technical identifiers): `umba/gateway/src/backai.ts`, `BackaiHttpError`, `backaiRuntimeUrl`/`backaiCustomerAppUrl`, `BACKAI_*` environment variables, `backai` provider/model ID and catalog display name, operator cookie prefixes, database/deployment/service names, and BackAI foundation/attribution references.
- `umba/gateway/test/desktop-auth.test.ts` and `umba/tests/desktop-branding.test.ts` assert the UMBA Account copy and absence of user-facing BackAI account wording.

## Preserved upstream identifiers and known release risk

- The `@opencode/*` package names, internal import specifiers, data/config directories (`opencode` config/schema identifiers, environment variable names like `OPENCODE_CONFIG_CONTENT`, `OPENCODE_RUNE_*`, `OPENCODE_UPDATE*`), protocol/schema fields, provider/model IDs, and internal CLI command/config names remain upstream-compatible for syncs and third-party plugins.
- **Updater feed/trust (Phase 2 hardened; release blocker remains external):** `packages/desktop/features/updater/src/config.rs` no longer defaults to any feed. Production builds require compile-time `UMBA_UPDATE_FEED_URL`, `UMBA_UPDATE_ED25519_PUBLIC_KEYS`, and the OS signing identity (`UMBA_UPDATE_MAC_TEAM_ID` on macOS, `UMBA_UPDATE_WINDOWS_PUBLISHERS` on Windows); missing/invalid values disable auto-updates and trust checks fail closed. Upstream OpenCode/Anomaly update hosts are rejected, signatures + monotonic sequence are mandatory on configured production feeds, and unsigned non-loopback feeds are debug-only/loopback-gated. Because no UMBA signed release feed or signing keys exist in this repository, production auto-updates remain disabled and publishing them is a release blocker (see `docs/V1_RELEASE_READINESS.md` and `docs/KNOWN_LIMITATIONS.md`).
- The updater fallback strings were rebranded to UMBA CODE and the feed/trust configuration now fails closed without an UMBA signed feed. The updater apply pipeline, feed infrastructure, and signed-feed end-to-end flow remain unverified in this environment because no signed feed/keys exist.

## Not changed (intentionally)

- No UI redesign, no component removal, no engine feature changes.
- The `packages/ui/src/styles/colors.css` and `packages/ui/script/colors.txt` generic design-token values outside the modified desktop theme/loading surfaces were not globally recolored to avoid broad UI regressions.
- Localized README files (`README.*.md` other than `README.md`) and non-English locale catalogs were not rebranded in V1.
- Desktop/mobile were only updated at the asset/metadata/string level; see `KNOWN_LIMITATIONS.md`.
- Desktop native compilation, signed installers, and OS bundle verification could not be run on this host; see `docs/V1_RELEASE_READINESS.md` for the verified/unverified platform matrix.
