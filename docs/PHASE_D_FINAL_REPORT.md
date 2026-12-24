# UMBA CODE V1 — Phase D: Final Report

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery, native builds, installers & website download release  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery`  
**Starting commit:** `907c155042e91c3441ce2897107b22f82232e819`  
**Current HEAD:** (in progress — build running)  
**Status:** IN PROGRESS — macOS Apple Silicon native app build running  

---

## 1. Executive summary

Phase D reprioritizes UMBA CODE V1 to deliver a functional, installable desktop application before resuming cloud infrastructure (BackAI, UMBA Account, staging). The macOS Apple Silicon native app build is in progress. No installers have been packaged yet, no website deployment has occurred, and no public release has been made.

**No push, merge, publish, deploy, DNS/Hostinger change, or production-credential change has been made.**

---

## 2. Git and worktree protection verification

| Worktree | Branch | HEAD | State |
|----------|--------|------|-------|
| `UMBA-CODE-V1-working` (primary) | `feature/phase-d-desktop-delivery` | `907c155042` (start) | clean |
| `UMBA-CODE-V1` (Phase 4) | `phase4-chrome-extension` | `f9ce7de3cc` | uncommitted Phase 4 work preserved |
| `UMBA-CODE-V1-production` | `production-hardening` | `b6769025af` | only untracked `.umba` symlink |
| `UMBA-CODE-V1-website` | `website-release-phase2` | `7cad05dc6f` | clean |
| `main` | — | `78bd910eb3` | untouched |
| `upstream-history` | — | `0d1ffab9ac` | never pushed to origin |

- `.umba` never staged in any worktree
- No `git reset --hard`, `git clean`, force-push, or history rewrite
- No branches or worktrees deleted
- All existing uncommitted changes preserved

---

## 3. Desktop architecture findings

The UMBA CODE desktop is the OpenCode (Rune) native client, rebranded:
- **Framework:** Rust / Rune (`packages/desktop`)
- **App binary:** `opencode-desktop` (Rust)
- **Plugin host:** Psychoscript JS (`packages/desktop/crates/opencode-plugin-runtime`)
- **Plugins:** `umba-account`, `umba-lifecycle` (JS CommonJS)
- **Engine:** compiled OpenCode CLI (`packages/cli/dist/cli-*/bin/opencode`)
- **Build scripts:** `apps/desktop/scripts/build-app.sh`, `package-macos.sh`, `macos-signing.sh`, `validate-app.sh`
- **No automated tests** in `packages/desktop` (per `AGENTS.md`: "Application code is truth")

Key design: desktop launches engine as local subprocess (`opencode serve`), workspace-scoped, with `OPENCODE_CONFIG_CONTENT` and random Basic Auth password.

---

## 4. Build commands and results (in progress)

### macOS Apple Silicon (arm64)

**Command:**
```bash
export PATH="$HOME/.cargo/bin:$PATH"
cd packages/desktop
OPENCODE_RUNE_VERSION=0.0.0-dev-1 \
OPENCODE_RUNE_BUILD_CHANNEL=dev \
OPENCODE_RUNE_PROFILE=release \
bash apps/desktop/scripts/build-app.sh /tmp/umba-macos-build
```

**cargo check result:** ✅ PASSED (`Checking opencode-desktop v0.0.1` finished in 7m 30s)

**Full build-app.sh:** FAILED — OOM-killed during final LTO link (`signal: 9, SIGKILL`)

**Build failure detail:**
Two-phase failure:

1. **Phase 1 — Disk exhaustion:** `No space left on device (os error 28)` when Cargo target directory reached ~3.7 GiB and disk dropped below 200 MiB.

2. **Phase 2 — OOM kill:** After cleaning bun install cache (~11GiB freed), disk rose to ~4.3GiB. Build progressed: ghostty-vt dependency downloaded and compiled successfully, all ~900 crate dependencies compiled. The final `rustc` LTO link step was killed with `signal: 9, SIGKILL: kill` — kernel OOM killer terminated `rustc` during final link of `opencode-desktop` binary. System had ~186MiB disk free and was memory-constrained.

**Required human action:** Free ≥10GiB of disk space AND ensure ≥8GiB available RAM, or move build to host with adequate resources (macOS Apple Silicon with ≥16GiB RAM and ≥50GiB free disk).

**Expected outputs (not yet produced):**
- `/tmp/umba-macos-build/UMBA CODE Dev.app`
- `/tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.dmg`
- `/tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.zip`
- `/tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.sha256`

### Other platforms

| Platform | Status | Blocker |
|----------|--------|---------|
| macOS Intel | BLOCKED | No `x86_64-apple-darwin` target / cross-linker |
| Windows x64 | BLOCKED | No Windows SDK/linker on macOS |
| Linux x64/arm64 | BLOCKED | No Docker; `@opencode/pty-linux-x64-gnu` unavailable on macOS |

---

## 5. Application launch verification

PENDING — build not yet complete.

### Verification procedure (to be executed after build)

```bash
APP="/tmp/umba-macos-build/UMBA CODE Dev.app"
EXE="$APP/Contents/MacOS/OpenCode Dev"

# Bundle structure
[ -d "$APP" ] && echo "Bundle OK"

# Info.plist
/usr/libexec/PlistBuddy -c "Print :CFBundleName" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Contents/Info.plist"

# Version
"$EXE" --version

# Architecture
lipo -archs "$EXE"

# Codesign (ad-hoc)
codesign --verify --deep --strict "$APP"

# Launch
"$EXE" &
sleep 5
# Check window opens, then quit
```

---

## 6. Local project workflow verification

PENDING — requires built app.

Criteria: project creation, file open/edit/save, persistence after restart, terminal, engine integration, reopen project.

---

## 7. Real AI coding verification

**Status: BLOCKED**

No real AI provider credentials were supplied. Per Phase D requirements:
- No mock/fabricated AI responses
- Live AI test classified as BLOCKED until credentials provided
- All credential-independent desktop work continues

---

## 8. Installer paths and SHA-256 checksums

PENDING — build not yet complete.

Expected:
- DMG: `/tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.dmg`
- ZIP: `/tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.zip`
- SHA-256: `/tmp/umba-macos-dist/UMBA-CODE-0.0.0-dev-1-macos-arm64.sha256`

---

## 9. Platform compatibility matrix

| Platform | Status | Notes |
|----------|--------|-------|
| macOS Apple Silicon | IN PROGRESS | Build running |
| macOS Intel | NOT TESTED | No target/cross-linker |
| Windows x64 | NOT TESTED | No Windows toolchain |
| Linux x64 | NOT TESTED | No Docker/Linux toolchain |

---

## 10. Website download implementation status

**Status: NOT STARTED**

No artifacts available to link yet. Website (`services/website`, `feature/umba-code-website` @ `b9e9eb7816`) not modified, not deployed. Candidate `7cad05dc6f` is 1 commit ahead of live, not pushed.

---

## 11. Test results

| Suite | Result |
|-------|--------|
| Gateway tests (`cd umba && bun test`) | 180 pass, 0 fail, 2082 expects, 15 files |
| Desktop app tests | NOT APPLICABLE (no automated tests in `packages/desktop`) |
| Build (`cargo check -p opencode-desktop`) | PASSED (7m 30s) |
| Full release build (`build-app.sh`) | IN PROGRESS |

---

## 12. Security findings

| Finding | Severity | Disposition |
|---------|----------|-------------|
| No Developer ID identity | High (for production) | Documented; ad-hoc signing only |
| No notarization | High (for Gatekeeper) | Documented |
| App not sandboxed | Medium | By design (developer tool) |
| Ad-hoc builds rejected by Gatekeeper | Medium | Label as dev/test only |
| No auto-update feed | Medium | Updater fails closed |

## 13. Outstanding blockers

| Blocker | Required action | Owner |
|---------|----------------|-------|
| Disk space + RAM for macOS build | Free ≥10GiB disk AND ≥8GiB RAM, or move build to host with adequate resources (macOS Apple Silicon, ≥16GiB RAM, ≥50GiB free disk) | User / infrastructure |
| Complete macOS build | Re-run `build-app.sh` after resources freed | — |
| Code signing identity | Apple Developer ID certificate | User approval + provisioning |
| Notarization credentials | Apple notary API key | User approval + provisioning |
| AI provider credentials | Real provider API key | User approval + secure delivery |
| Windows/Linux builders | CI runners | Infrastructure |
| Website deployment approval | Human approval to push/deploy | Website owner |

---

## 14. Files changed

Created in `docs/`:
- `PHASE_D_DESKTOP_ARCHITECTURE.md`
- `PHASE_D_DESKTOP_VERIFICATION.md`
- `PHASE_D_BUILD_MATRIX.md`
- `PHASE_D_RELEASE_PROCESS.md`
- `PHASE_D_WEBSITE_DOWNLOAD.md`
- `PHASE_D_SECURITY_REVIEW.md`
- `PHASE_D_FINAL_REPORT.md` (this file)

Evidence directory: `docs/evidence/phase-d/` (to be populated)

No source code changes yet.

---

## 15. Exact next actions

1. **Wait for macOS build to complete** (background job)
2. **Package DMG + ZIP** (`package-macos.sh`)
3. **Verify artifacts** (checksums, codesign, launch, version, architecture)
4. **Run functional acceptance tests** (project create, edit, persist, terminal, reopen)
5. **Document results** in `docs/PHASE_D_DESKTOP_VERIFICATION.md` and `docs/evidence/phase-d/`
6. **Request human approval** for website download centre update / artifact publication
7. **Return to Phase C** (BackAI staging, UMBA Account, real AI) once desktop MVP is verified

**No push, merge, publish, deploy, DNS/Hostinger change, or production-credential change has been made.**
