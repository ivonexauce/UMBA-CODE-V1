# UMBA CODE V1 — Phase D: Desktop Architecture

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery, native builds, installers & website download release  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery` @ `907c155042e91c3441ce2897107b22f82232e819`  
**Status:** IN PROGRESS — macOS Apple Silicon native app build in progress; installers and website download pending  

---

## 1. Desktop architecture overview

UMBA CODE desktop is the OpenCode (Rune) native desktop client, rebranded as UMBA CODE. It is **not** a web app wrapped in Electron — it is a native Rust/Rune application that embeds the OpenCode coding engine as a local subprocess.

```
┌─────────────────────────────────────────────────────────────┐
│                    UMBA CODE Desktop (Rune/Rust)            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │   Shell     │  │   Session   │  │   Workspace /       │ │
│  │   (UI)      │  │   Manager   │  │   Project Tools     │ │
│  └──────┬──────┘  └──────┬──────┘  └──────────┬──────────┘ │
│         │                │                     │            │
│         ▼                ▼                     ▼            │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │              Plugin Host (Psychoscript JS)              │ │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │ │
│  │  │ umba-account │  │   umba-      │  │ other        │  │ │
│  │  │   plugin     │  │   lifecycle  │  │ plugins      │  │ │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  │ │
│  └─────────────────────────────────────────────────────────┘ │
│         │                │                     │            │
│         ▼                ▼                     ▼            │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │           OpenCode Engine (local subprocess)            │ │
│  │  sessions • agents • tools • terminal • file edits • git │ │
│  └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

### 1.1 Key components

| Component | Technology | Location | Role |
|-----------|-----------|----------|------|
| UMBA Desktop app | Rust / Rune | `packages/desktop/apps/desktop` | Native UI: shell, session, workspace, dialogs, plugin host |
| Plugin host | Psychoscript (JS) | `packages/desktop/crates/opencode-plugin-runtime` | Runs bundled JS plugins (`plugins/*.js`) |
| UMBA Account plugin | JS | `packages/desktop/plugins/umba-account/` | Desktop sign-in via system browser (PKCE S256), token storage in OS secure store |
| UMBA Lifecycle plugin | JS | `packages/desktop/plugins/umba-lifecycle/` | Docker/Kubernetes/Helm developer assistance (optional) |
| OpenCode Engine | compiled OpenCode CLI | `packages/cli/dist/cli-*/bin/opencode` | Coding agent: sessions, prompts, file edits, git, terminal, tools |
| Rune framework | Rust | `anomalyco/rune` (git dep) | Native GUI framework, windowing, 2D rendering |

### 1.2 Build outputs

| Artifact | Format | Architecture | Produced by |
|----------|--------|--------------|-------------|
| `UMBA CODE Dev.app` | macOS app bundle | arm64 (Apple Silicon) | `apps/desktop/scripts/build-app.sh` |
| `UMBA-CODE-<version>-macos-arm64.dmg` | macOS disk image | arm64 | `apps/desktop/scripts/package-macos.sh` |
| `UMBA-CODE-<version>-macos-arm64.zip` | macOS ZIP | arm64 | `apps/desktop/scripts/package-macos.sh` |
| `opencode-desktop.exe` | Windows executable | x64 | `apps/installer/scripts/package.ps1` (CI) |
| Linux executable | ELF binary | x64/arm64 | `apps/desktop/scripts/package-linux.sh` (CI) |

### 1.3 Engine integration

The desktop launches the OpenCode engine as a local subprocess:
- Engine binary: `opencode serve --hostname 127.0.0.1 --port <random>`
- Engine config: `OPENCODE_CONFIG_CONTENT` JSON (providers, model, update: disable, share: disabled)
- Engine auth: `OPENCODE_SERVER_PASSWORD` (random Basic Auth password)
- Engine cwd: workspace-scoped project directory
- Engine env: workspace-scoped HOME/XDG/TMPDIR

### 1.4 Offline-first design (Phase D requirement)

Per the Phase D mission, the desktop application **must remain independently installable and usable without UMBA Account or BackAI being operational**:
- Local project creation and file editing work without any network connection
- The engine runs locally as a subprocess
- When UMBA Account / BackAI are unavailable, the app displays their unavailable status honestly (no false success)
- BYOK (Bring Your Own Key) provider configuration is supported where the engine implements it

---

## 2. macOS Apple Silicon build pipeline

### 2.1 Build scripts

| Script | Purpose |
|--------|---------|
| `apps/desktop/scripts/build-app.sh` | Builds `UMBA CODE.app` / `UMBA CODE Dev.app` via `cargo build --profile release -p opencode-desktop`, assembles .app bundle, ad-hoc signs, strips symbols, bundles CLI + resources |
| `apps/desktop/scripts/package-macos.sh` | Packages .app into DMG + ZIP with SHA-256 checksums |
| `apps/desktop/scripts/macos-signing.sh` | Developer ID signing, notarization, stapling, Gatekeeper verification (requires credentials — NOT available on this host) |
| `apps/desktop/scripts/validate-app.sh` | Validates signed app (Info.plist, --version, signature, entitlements, Team ID — requires SEER_TEAM_ID) |

### 2.2 Build environment variables

| Variable | Example value | Purpose |
|----------|---------------|---------|
| `OPENCODE_RUNE_VERSION` | `0.0.0-dev-1` | Stamped into `CFBundleShortVersionString` |
| `OPENCODE_RUNE_BUILD_CHANNEL` | `dev` | Channel name in `--version` output |
| `OPENCODE_RUNE_PROFILE` | `release` | Cargo build profile |
| `OPENCODE_RUNE_TARGET` | (unset = host triple) | Optional Cargo target triple |
| `OPENCODE_RUNE_BUNDLE_CLI` | `1` | Bundle the OpenCode CLI into `Contents/Resources/opencode-cli` |

### 2.3 Code signing status (this host)

| Item | Status |
|------|--------|
| Code signing identities | 0 valid identities (`security find-identity -v -p codesigning`) |
| Developer ID certificate | Not available |
| Notarization credentials | Not available |
| Signing mode | Ad-hoc (`codesign --sign -`) only |

The build script produces **ad-hoc signed / unsigned** artifacts. These are suitable for local testing and development but **must not be labeled as production, signed, or notarized installers**.

---

## 3. Cross-platform build status

| Platform | Can build on this host? | Blocker |
|----------|------------------------|---------|
| macOS Apple Silicon (arm64) | ✅ Yes (in progress) | None |
| macOS Intel (x86_64) | ❌ No | Would need `x86_64-apple-darwin` Rust target + cross-linker |
| Windows x64 | ❌ No | No Windows SDK/linker on macOS; CI required |
| Linux x64 | ❌ No | No Docker, no Linux toolchain, `@opencode/pty-linux-x64-gnu` native module unavailable on macOS |

---

## 4. Security posture

- App is **not sandboxed** (confirmed by `validate-app.sh` which fails if sandboxed)
- Uses hardened runtime (`--options runtime`) when signed with Developer ID
- No sandbox entitlements (`com.apple.security.app-sandbox` must be absent)
- Microphone and local network usage declarations present in Info.plist
- Provider credentials stored in OS secure store (via `Secrets` service in `umba-account` plugin), never in logs or browser localStorage
- Engine password is random per-workspace, passed via environment variable

---

## 5. What is NOT part of Phase D (deferred)

- UMBA Account live sign-in (requires BackAI + production gateway)
- BackAI cloud integration (requires Docker/Postgres/Go/Node — not available on this host)
- AI provider live inference (requires real provider credentials — not supplied)
- Signed/notarized installers (requires Developer ID + notary credentials)
- Windows/Linux installers (requires CI runners)
- Public GitHub release publication (requires authorization)
