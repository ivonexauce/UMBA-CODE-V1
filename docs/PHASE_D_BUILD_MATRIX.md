# UMBA CODE V1 — Phase D: Build Matrix

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery`  
**Status:** macOS Apple Silicon build in progress; other platforms not buildable on this host  

---

## 1. Platform compatibility matrix

| Platform | Architecture | Buildable on this host? | Installer format | Status | Blocker |
|----------|-------------|------------------------|------------------|--------|---------|
| macOS | Apple Silicon (arm64) | ✅ Yes | DMG + ZIP | IN PROGRESS | None |
| macOS | Intel (x86_64) | ❌ No | DMG + ZIP | BLOCKED | No `x86_64-apple-darwin` Rust target / cross-linker on this host |
| Windows | x64 | ❌ No | Setup.exe + ZIP | BLOCKED | No Windows SDK/linker; CI required |
| Linux | x64 | ❌ No | AppImage + deb + rpm + tar.zst | BLOCKED | No Docker; `@opencode/pty-linux-x64-gnu` native module unavailable on macOS |
| Linux | arm64 | ❌ No | AppImage + deb + rpm + tar.zst | BLOCKED | No Docker; no Linux toolchain |

---

## 2. Build prerequisites per platform

### macOS Apple Silicon (this host)

| Tool | Status | Path |
|------|--------|------|
| rustc / cargo | ✅ | `~/.cargo/bin/` |
| bun | ✅ | `~/.bun/bin/bun` (not on default PATH) |
| openssl | ✅ | `/usr/bin/openssl` |
| curl | ✅ | `/usr/bin/curl` |
| codesign / spctl / hdiutil | ✅ | `/usr/bin/`, `/usr/sbin/` |
| Xcode command line tools | ✅ | (clang, actool, etc.) |
| Code signing identity | ❌ | 0 valid identities |

### macOS Intel

| Requirement | Status |
|-------------|--------|
| `x86_64-apple-darwin` Rust target | Not installed |
| Cross-linker for x86_64 Darwin | Not available |
| Intel Mac or CI runner | Not available |

### Windows x64

| Requirement | Status |
|-------------|--------|
| Windows SDK / MSVC linker | Not available on macOS |
| `x86_64-pc-windows-msvc` Rust target | Not installed |
| `rust-lld` linker | Available in `.cargo/config.toml` but needs Windows SDK |
| Windows CI runner | Not available |

### Linux x64 / arm64

| Requirement | Status |
|-------------|--------|
| Docker CLI / daemon | ❌ MISSING |
| Linux cross-linker (zig-cc) | Not available |
| `x86_64-unknown-linux-gnu` / `aarch64-unknown-linux-gnu` targets | Not installed |
| `@opencode/pty-linux-x64-gnu` native module | Not fetchable on macOS (Bun skips cross-platform native packages) |
| Linux CI runner | Not available |

---

## 3. Build commands

### macOS Apple Silicon (release)

```bash
# From packages/desktop directory
export PATH="$HOME/.cargo/bin:$PATH"
export PATH="$HOME/.bun/bin:$PATH"

OPENCODE_RUNE_VERSION=0.0.0-dev-1 \
OPENCODE_RUNE_BUILD_CHANNEL=dev \
OPENCODE_RUNE_PROFILE=release \
bash apps/desktop/scripts/build-app.sh /tmp/umba-macos-build

# Output: /tmp/umba-macos-build/UMBA CODE Dev.app

# Package into DMG + ZIP
OPENCODE_MAC_REQUIRE_SIGNED=0 \
bash apps/desktop/scripts/package-macos.sh \
  /tmp/umba-macos-build/UMBA\ CODE\ Dev.app \
  /tmp/umba-macos-dist

# Output: /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.dmg
#         /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.zip
#         /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.sha256
```

### macOS Intel

Not buildable on this host. Requires a CI runner with:
- `rustup target add x86_64-apple-darwin`
- Xcode command line tools
- `cargo build --profile release -p opencode-desktop --target x86_64-apple-darwin`

### Windows x64

Not buildable on this host. Requires a Windows CI runner with:
- Windows SDK
- `rustup target add x86_64-pc-windows-msvc`
- `apps/installer/scripts/package.ps1`

### Linux x64 / arm64

Not buildable on this host. Requires a Linux CI runner with Docker Compose v2:
- `rustup target add x86_64-unknown-linux-gnu` (and/or aarch64)
- `apps/desktop/scripts/package-linux.sh`

---

## 4. Build verification checklist

For each successful build:

- [ ] App bundle structure correct (`Contents/MacOS/`, `Contents/Resources/`, `Contents/Info.plist`)
- [ ] Executable architecture matches target (`lipo -archs`)
- [ ] `--version` reports `opencode-rune <version> (<channel>)`
- [ ] App launches and runs from installed location
- [ ] DMG mounts with `Applications` symlink
- [ ] ZIP extraction preserves codesign
- [ ] SHA-256 checksums generated for all artifacts
- [ ] `validate-app.sh` passes (when signing identity available)

---

## 5. Disk space requirements

A clean release build of `opencode-desktop` requires approximately:
- Cargo target directory: 5–10 GiB (release build with all features)
- Built .app bundle: ~180–250 MiB (stripped)
- DMG + ZIP: ~400–500 MiB combined

### Disk space blocker on this host

| Measurement | Value |
|-------------|-------|
| Disk free at build start | ~5.8 GiB |
| Disk free after cleanup | ~3.8 GiB |
| Cargo target dir (partial build) | ~3.7 GiB |
| Status | **BLOCKED** — insufficient disk for full release build |

The full `build-app.sh` compilation failed with `No space left on device (os error 28)` when the target directory approached 3.7 GiB and disk dropped below 200 MiB. A complete release build requires regenerating the full target directory plus bundling resources, exceeding available disk.

**Required human action:** Free ≥5 GiB of disk space or move the build to a host with adequate storage before the macOS desktop build can complete.

