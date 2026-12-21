# UMBA CODE V1 — Phase D: Desktop Verification

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery`  
**Status:** macOS Apple Silicon build in progress; verification pending  

---

## 1. Functional acceptance criteria

| # | Workflow | Requirement | Status | Evidence |
|---|----------|-------------|--------|----------|
| D-1 | Application starts | `.app` launches from installed location | PENDING | — |
| D-2 | UMBA CODE branding | Correct name, icon, version in UI | PENDING | — |
| D-3 | Create local project | New project directory created with files | PENDING | — |
| D-4 | Open existing project | Existing project directory opens | PENDING | — |
| D-5 | File explorer | Project files appear in file tree | PENDING | — |
| D-6 | Edit files | Open, modify, save files | PENDING | — |
| D-7 | Persistence | Changes survive app restart | PENDING | — |
| D-8 | Integrated terminal | Terminal opens, executes commands | PENDING | — |
| D-9 | Engine starts | OpenCode engine subprocess starts | PENDING | — |
| D-10 | Engine communication | Desktop ↔ engine API works | PENDING | — |
| D-11 | Error display | Errors shown clearly, not swallowed | PENDING | — |
| D-12 | Clean shutdown | No orphan processes after quit | PENDING | — |
| D-13 | Reopen project | Previously opened project restores | PENDING | — |

## 2. macOS Apple Silicon verification procedure

### 2.1 Build verification

```bash
# Verify the built app
APP="/tmp/umba-macos-build/UMBA CODE Dev.app"

# 1. Check bundle exists
[ -d "$APP" ] && echo "Bundle exists" || echo "Bundle MISSING"

# 2. Check Info.plist
/usr/libexec/PlistBuddy -c "Print :CFBundleName" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Print :CFBundleExecutable" "$APP/Contents/Info.plist"

# 3. Check executable
EXE="$APP/Contents/MacOS/OpenCode Dev"
[ -x "$EXE" ] && echo "Executable exists and is executable" || echo "Executable MISSING"
"$EXE" --version

# 4. Check architecture
lipo -archs "$EXE"

# 5. Verify codesign (ad-hoc)
codesign --verify --deep --strict "$APP"
echo $?

# 6. Check DMG
hdiutil verify /tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.dmg
```

### 2.2 Functional test procedure

1. Launch `UMBA CODE Dev.app` from Finder or terminal
2. Verify the app window opens with UMBA CODE branding
3. Create a new local project (File → New Project or equivalent)
4. Verify project directory is created on disk
5. Open a file in the editor, make a change, save
6. Quit the app (Cmd+Q or menu)
7. Relaunch the app
8. Verify the project and file changes are restored
9. Open the integrated terminal, run a command (e.g. `ls`)
10. Quit the app, verify no orphan processes (`ps aux | grep opencode`)

## 3. What verification CANNOT cover on this host

| Area | Blocker |
|------|---------|
| Full macOS release build | **Disk space exhausted** — `No space left on device (os error 28)` during compilation; target dir reached 3.7 GiB, disk dropped below 200 MiB |
| Developer ID signature verification | 0 code signing identities on host |
| Notarization / Gatekeeper acceptance | No Apple notary credentials |
| `spctl --assess` acceptance | Ad-hoc signed apps are rejected by Gatekeeper |
| Windows installer | No Windows toolchain |
| Linux installer | No Docker / Linux toolchain |
| macOS Intel build | No `x86_64-apple-darwin` target |

### Build failure detail

The `build-app.sh` script failed during `cargo build --profile release --locked -p opencode-desktop --target aarch64-apple-darwin` with:

```
error: failed to build archive at .../libpsychoscript-....rlib: No space left on device (os error 28)
error: failed to write bytecode to .../rcgu.bc: No space left on device (os error 28)
```

The Cargo target directory reached ~3.7 GiB before disk was exhausted. Full release build requires 5–10 GiB.

**Required human action:** Free ≥5 GiB of disk space or move the build to a host with adequate storage.

## 4. Evidence location

Build artifacts and verification logs are stored in:
- `/tmp/umba-macos-build/` — built .app bundle
- `/tmp/umba-macos-dist/` — packaged DMG + ZIP + checksums
- `docs/evidence/phase-d/` — test logs and screenshots (to be populated)
