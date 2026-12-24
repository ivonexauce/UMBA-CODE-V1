# UMBA CODE V1 Desktop UI Report

## Scope and evidence boundary

This report audits the user-visible interface work for the desktop-first V1:

- **Browser-rendered surfaces** served by the gateway that participate in the desktop account journey and the retained web console: `/` (UMBA Console sign-in), `/desktop-auth/authorize` (system-browser sign-in/create-account), and `/desktop-auth/callback` (verification result). These are screenshot-verified.
- **Desktop product surfaces**: OpenCode Desktop (Rune) branding assets, themes, loading shell, PWA/favicon manifests, window/title/about/settings/updater strings, installer/package metadata, and the two plugin UI halves (`umba-account`, `umba-lifecycle`). These are verified by source inspection, image dimension checks, unit tests, desktop guardrails **and** by building and rendering the real macOS arm64 native binary offscreen (fixture scenes: home, session, settings, connect-signin-notice, connect-failed, streaming, usage + live element tree). Installers/OS keychain/updater UI remain unbuilt/unrendered.

**Native UI scope verified this pass**: the real Rune binary (`BUILD_RC=0`) rendered 7 fixture scenes to 1440×900 PNGs under `docs/evidence/v1-phase2/native-desktop/` and dumped a live element tree confirming window title `"UMBA CODE Dev"`, settings entries `"UMBA Account"` and `"Docker & Kubernetes Lifecycle"`, and updater copy `"Automatic updates are disabled for this UMBA CODE build."` Interactive native clicks, OS keychain dialogs, installers, and the updater UI were not exercised. No signed installers were packaged; Windows/Linux builds are unavailable on this host.

## Screenshot evidence

All captures are in [`docs/evidence/v1-ui-audit/`](evidence/v1-ui-audit/README.md), viewport PNG (1600×1200, RGB), captured 2026-12-18 08:25 (local session time) in the in-app browser against the gateway running from source on `http://127.0.0.1:8088` with BackAI runtime/customer-app and mock LLM running. `fullPage` screenshots were rejected because the in-app browser duplicated content while stitching long captures.

| Screenshot | Surface | Verified content |
| --- | --- | --- |
| [`01-console-sign-in.png`](evidence/v1-ui-audit/01-console-sign-in.png) | `GET /` — UMBA CODE Console | `<title>UMBA CODE Console</title>`, branded card on dark navy/gold palette, UMBA mark/favicon, sign-in/create-account controls, no console errors. |
| [`02-desktop-auth-sign-in.png`](evidence/v1-ui-audit/02-desktop-auth-sign-in.png) | `GET /desktop-auth/authorize?...` | `<title>Sign in · UMBA CODE</title>`, brand header ("UMBA Consulting Engineers" / "UMBA CODE"), "UMBA CODE Desktop" kicker, "Sign in to UMBA CODE" heading, Sign in / Create account tabs, provider-separation note, "Secured by BackAI identity · PKCE · state · OS keychain" footer. |
| [`03-desktop-auth-create-account.png`](evidence/v1-ui-audit/03-desktop-auth-create-account.png) | Same authorize route, Create account tab | Name/Email/Password fields and "Create account & continue" action; accessible tab state (`role="tablist"`, `aria-selected`). |
| [`04-desktop-auth-callback-verified.png`](evidence/v1-ui-audit/04-desktop-auth-callback-verified.png) | `GET /desktop-auth/callback?code=...&state=...` | `<title>Account verified · UMBA CODE</title>`, check mark, "Account verified" heading, "Return to the UMBA CODE desktop app to finish signing in" guidance, session-management note pointing to Settings › Account. |

The live browser sign-up flow (`ui-audit-1797562458@umba.test`) reached the verified callback and the resulting desktop-auth token/session/logout/refresh checks all behaved as designed; the complete status-code record is in [`evidence/v1-ui-audit/README.md`](evidence/v1-ui-audit/README.md).

## Design and branding applied

### Palette

Implemented restricted UMBA palette with navy, near-black/cream, and restrained gold:

| Role | Dark surfaces | Light surfaces |
| --- | --- | --- |
| Background | Navy `#14243A` | Cream `#F7F5F0` |
| Base artwork | Cream `#F7F5F0` | Navy `#14243A` |
| Details / gold | Gold `#B49A63` | Deep gold `#7D6938` |

Phase 2 brand accents: Navy `#14243A`, Cream `#F7F5F0`, Gold `#B49A63`, Blue `#245B8F`.

The gateway console/auth pages use Phase 2 navy/cream/gold/blue tokens (`--bg: #14243a`, `--bg-raised: #1a2d45`, `--accent: #b49a63`, `--blue: #245b8f` in console CSS; `--bg: #0f1c2e`, `--bg-navy: #14243a`, `--gold: #b49a63`, `--blue: #245b8f` in desktop-auth CSS). The upstream OpenCode layout, component structure, navigation, keybindings, and typography system are **not redesigned** — only color/identity tokens and user-facing identity strings were changed where needed. `docs/BRANDING_CHANGES.md` has the complete per-file list.

### Assets, manifests and bundles

- Source marks: `packages/identity/mark.svg` (512×512, `#14243A` bg / `#F7F5F0` base / `#B49A63` details) and `mark-light.svg` (`#F7F5F0` / `#14243A` / `#7D6938`), with `<title>UMBA CODE</title>` and `aria-label="UMBA CODE"`. PNG variants regenerated and verified for dimensions/readability.
- README banners: `.github/assets/logo-ornate-dark.png` and `logo-ornate-light.png` (784×176) with UMBA CODE wordmark and tagline styling.
- Desktop/PWA/favicon icons: `packages/desktop/apps/web/pwa/icons/*`, `packages/ui/src/assets/favicon/*`, desktop `assets/icon-dev` and `icon-prod` PNG/ICO/ICNS icons validated by decoding; theme `oc-2` renamed `UMBA CODE` in `theme.json`/`themes.json`; embedded first-frame favicon palette verified.
- Web loading shell: `packages/desktop/apps/web/index.html` title/apple title and `boot.js` colors updated; manifests `packages/desktop/apps/web/pwa/manifest.webmanifest`, `packages/ui/src/assets/favicon/site.webmanifest`, `services/site/public/site.webmanifest` use `name: UMBA CODE`, `short_name: UMBA`.
- Console/auth: `umba/gateway/console/desktop-auth.css/js`, console static assets, manifest/logo assets, and `<title>UMBA CODE Console</title>`.
- Metadata/installers: desktop build/validate/package scripts (`build-app.sh`, `validate-app.sh`, `package-linux.sh`), Windows installer (`package.ps1`, `setup.manifest`, `crates/win-install/src/product.rs`, installer/main strings), `Cargo.toml` descriptions, artifact names (`UMBA-CODE-Rune-<version>-<platform>-<arch>`), publisher `UMBA Consulting Engineers`, homepage/Help/feedback links to `github.com/ivonexauce/UMBA-CODE-V1`. Bundle IDs, executables (`OpenCode`, `opencode-desktop.exe`), URL scheme `opencode`, package names `@opencode/*`, and config/env identifiers remain preserved for upstream compatibility.
- Desktop Rust strings and English locales: window titles, settings/about titles, performance panel, connect screen, error/restart messages, uninstall text, MCP/session copy, updater fallback copy; `rune/en.json` contains 50 `UMBA CODE` references and `official/en.json` 83 (covered by tests). Internal compatibility identifiers were intentionally left unchanged.
- In-app docs/issue links point to the UMBA CODE repository docs tree and issue templates.

### Desktop plugin UI (source-reviewed, unit-tested, not rendered)

**`umba-account` Settings page + `account` command** (`packages/desktop/plugins/umba-account/init.js`, `locales/en.json`):

- Account status title/description/color for `signed_out`, `signing_in`, `signed_in`, `unverified`, plus loading; session status row; gateway URL field and Save (editable only while signed out and not busy; locked during sign-in/signed-in).
- Actions: Sign in (disabled if busy or `secretsAvailable === false`), Cancel sign-in while `signing_in`, Refresh + Sign out while `signed_in`, Retry + Sign out when `unverified`.
- Error alert and success notice rows; signing-in hint; explicit "secure storage unavailable" warning when the OS credential store is unavailable; persistent security note that tokens are stored in the OS credential store and provider keys are separate.
- Tests verify every literal I18n key used exists in `en.json`, and snapshots published to the UI never contain token material.

**`umba-lifecycle` settings page** (`packages/desktop/plugins/umba-lifecycle/init.js`, `locales/en.json`):

- Settings for project folder, lifecycle environment (`development`/`production`), optional Kubernetes context; settings are saved through the app half and validated (absolute project dir, environment values, safe context name); changing settings while a process runs is rejected.
- Separate Docker and Kubernetes action selectors using allow-listed actions only, action-specific validated fields (compose file, Dockerfile/context/tag, image/ports/env file, target names, namespace/deployment/pod/manifest/chart/release etc.), **Preview** showing explanation + display command, and **Run** requiring confirmation. Mutating/destructive actions open a confirm dialog; production-sensitive targets (environment `production` or prod-like context/namespace) require the user to type `production`. Output and success/failure status are shown in the page and toast; output is truncated to 6000 characters; success is only reported when `ok === true`, exit code 0, and not timed out.
- No kubeconfig content, tokens, or credential editing exists in the UI; the plugin relies on the user's own `kubectl`/`helm` configuration. Generation helpers produce credential-free Deployment+Service YAML and Helm values scaffold for local preview/save. Every action label and I18n key is checked by tests.

## Accessibility and client-side safety review

- The gateway auth pages include semantic `main`/`section`, heading hierarchy, labels wrapping inputs, `aria-live` callback section, `role="alert"` errors, `role="status"` updates, tab roles with `aria-selected`, and visible disabled states. Inputs validate email/password/name client-side with plain text errors.
- Browser pages and console enforce strict CSP via response headers, self-hosted CSS/JS only, no inline scripts/handlers, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and `frame-ancestors 'none'`. `desktop-auth.js` and console use DOM text nodes/`textContent` only, no `innerHTML`; state is escaped when embedded in `data-state`.
- System-browser handoff avoids embedding BackAI sign-in in an untrusted webview; the callback page instructs the user to return to the desktop app. Tokens never appear in page DOM or console snapshots (they stay in the desktop API/app half).
- `localStorage` on the console holds only UI selection IDs (workspace/project/session/model), no tokens.

## What is not verified / remaining UI work

1. **Native interactive surfaces**: the real Rune binary was built and rendered offscreen fixture scenes (home, session, settings, connect notices/failure, streaming, usage) on macOS arm64, but interactive clicks, OS keychain dialogs, updater prompts/toasts, onboarding/connect flows and live window chrome on real Rune windows were not exercised. No signed installers were packaged; `.app`/`.dmg`/`.icns`, Windows installer/`.ico`, and Linux `.deb`/`.rpm`/AppImage metadata were updated statically but not packaged, installed, or launched. Windows/Linux builds unavailable on this host.
2. **Updater UI/feed**: fallback strings are rebranded and Phase 2 updater config no longer defaults to an upstream feed. Production auto-updates stay disabled unless compile-time `UMBA_UPDATE_FEED_URL`, Ed25519 keys, and OS signing identity are supplied; upstream hosts are rejected and signatures/monotonic sequence are required. No signed UMBA feed/keys exist in this repo, so releasing auto-updates remains a **release blocker** (see `V1_RELEASE_READINESS.md`).
3. **Localization**: only English desktop locale catalogs and the root README were updated; non-English locale catalogs and localized READMEs remain upstream-branded. Some internal strings/identifiers remain `opencode`-named by design for compatibility.
4. **Full-page screenshot artifact**: in-app browser full-page captures duplicated content while stitching; only viewport screenshots were kept. Native desktop UI screenshots exist as offscreen PNGs under `docs/evidence/v1-phase2/native-desktop/` but interactive native surfaces were not captured.
5. **No UI redesign scope creep**: existing OpenCode components, navigation and feature set were preserved; no new visual framework was introduced.
