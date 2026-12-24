# UMBA CODE V1 — Phase D: Release Process

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery`  
**Status:** macOS Apple Silicon build in progress; release process documented  

---

## 1. Release process overview

```
Source (feature/phase-d-desktop-delivery)
    │
    ▼
cargo build --profile release -p opencode-desktop   (build-app.sh)
    │
    ▼
UMBA CODE Dev.app (ad-hoc signed, symbol-stripped)
    │
    ▼
DMG + ZIP + SHA-256 checksums   (package-macos.sh)
    │
    ▼
Local verification (launch, version, codesign verify)
    │
    ▼
Artifacts staged for website download centre
    │
    ▼
[AWAITING HUMAN APPROVAL — no public release without authorization]
```

## 2. Versioning

| Element | Source | Example |
|---------|--------|---------|
| `CFBundleShortVersionString` | `OPENCODE_RUNE_VERSION` env var | `0.0.0-dev-1` |
| `CFBundleVersion` (build number) | Derived from version | `1` (for `0.0.0-dev-1`) |
| `--version` output | `opencode-rune <version> (<channel>)` | `opencode-rune 0.0.0-dev-1 (dev)` |
| Artifact filename stem | `UMBA-CODE-<version>-macos-<arch>` | `UMBA-CODE-0.0.0-dev-1-macos-arm64` |

## 3. Build and package steps (macOS Apple Silicon)

Run from `packages/desktop/`:

```bash
export PATH="$HOME/.cargo/bin:$PATH"

# Step 1: Build the .app bundle
OPENCODE_RUNE_VERSION=0.0.0-dev-1 \
OPENCODE_RUNE_BUILD_CHANNEL=dev \
OPENCODE_RUNE_PROFILE=release \
bash apps/desktop/scripts/build-app.sh /tmp/umba-macos-build

# Output: /tmp/umba-macos-build/UMBA CODE Dev.app

# Step 2: Package into DMG + ZIP
mkdir -p /tmp/umba-macos-dist
bash apps/desktop/scripts/package-macos.sh \
  "/tmp/umba-macos-build/UMBA CODE Dev.app" \
  /tmp/umba-macos-dist

# Outputs:
#   /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.dmg
#   /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.zip
#   /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.sha256
```

## 4. Verification steps

After packaging, verify:

```bash
# 1. Check SHA-256 checksums
cd /tmp/umba-macos-dist
shasum -a 256 -c UMBA-CODE-0.0.0-dev-1-macos-arm64.sha256

# 2. Verify DMG integrity
hdiutil verify UMBA-CODE-0.0.0-dev-1-macos-arm64.dmg

# 3. Verify app codesign (ad-hoc)
codesign --verify --deep --strict "/tmp/umba-macos-build/UMBA CODE Dev.app"

# 4. Check version output
/tmp/umba-macos-build/UMBA\ CODE\ Dev.app/Contents/MacOS/"OpenCode Dev" --version

# 5. Check architecture
lipo -archs "/tmp/umba-macos-build/UMBA CODE Dev.app/Contents/MacOS/OpenCode Dev"
```

## 5. Code signing status

| Signing type | Available on this host? | Required for production? |
|--------------|------------------------|--------------------------|
| Ad-hoc (`codesign --sign -`) | ✅ Yes | No (dev/testing only) |
| Developer ID Application | ❌ No (0 identities) | Yes (production distribution) |
| Notarization | ❌ No | Yes (macOS Gatekeeper) |
| Stapling | ❌ No | Yes (after notarization) |

**Ad-hoc signed artifacts:**
- Pass `codesign --verify --deep --strict`
- Are rejected by `spctl --assess` (Gatekeeper)
- Have no stapled notarization ticket
- Must be labeled as **unsigned development/test artifacts**, never as production installers

## 6. Release gates

| Gate | Criterion | Status |
|------|-----------|--------|
| Build succeeds | `cargo build --profile release -p opencode-desktop` exits 0 | IN PROGRESS |
| App launches | `.app/Contents/MacOS/<exe> --version` returns expected string | PENDING |
| DMG mounts | `hdiutil verify` passes; `Applications` symlink present | PENDING |
| Checksums valid | `shasum -a 256 -c SHA256SUMS` passes | PENDING |
| Codesign valid | `codesign --verify --deep --strict` passes | PENDING (ad-hoc only) |
| No production labeling | Unsigned artifacts not called "signed" or "notarized" | PENDING |
| Website download links point to real artifacts | URLs resolve to actual DMG/ZIP files | NOT STARTED |
| Human approval for publication | Explicit approval to publish/deploy | NOT GIVEN |

## 7. What is NOT part of this release process

- **No public GitHub release** — requires explicit publication authorization
- **No Developer ID signing** — requires Apple credentials not present on this host
- **No notarization** — requires Apple notary credentials not present on this host
- **No Windows/Linux installers** — requires CI runners not available on this host
- **No auto-update feed** — requires Ed25519 signing key and update feed (not implemented)
- **No Sparkle/Squirrel production update channel** — updater fails closed without signed feed

## 8. Artifact storage

Build artifacts are produced locally under `/tmp/umba-macos-build/` and `/tmp/umba-macos-dist/`. They are **not** committed to git, **not** pushed to any release server, and **not** published. The website download centre (`services/website`) can be updated to reference these artifacts once they exist and are verified, but no website deployment is performed without explicit authorization.
