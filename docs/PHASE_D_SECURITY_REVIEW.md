# UMBA CODE V1 — Phase D: Security Review

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery`  
**Status:** Security review documented; build in progress  

---

## 1. Security posture summary

| Area | Finding | Status |
|------|---------|--------|
| Code signing | Ad-hoc only; no Developer ID identity | BLOCKED (production) |
| Notarization | Not available | BLOCKED (production) |
| Gatekeeper acceptance | Ad-hoc apps rejected by `spctl` | Known limitation |
| App sandbox | Not sandboxed (by design) | Documented |
| Hardened runtime | Enabled when Developer ID signed | Not testable (no identity) |
| Credential storage | OS secure store (`Secrets` service) | Not tested live |
| Provider API keys | Never in logs, never in browser localStorage | By design |
| Engine password | Random per-workspace, passed via env var | By design |
| Filesystem access | Workspace-scoped; path confinement via `safeRelativePath` | Implemented in gateway |
| Terminal execution | Requires approval by default (shell/external-directory) | Implemented |
| Audit logging | JSONL audit log, mode 0600, 10 MiB rotation | Implemented in gateway |
| Secret masking | `***<last4>` for provider settings | Implemented in gateway |
| Dependency audit | Not run (no `npm audit` equivalent for Rust workspace) | NOT TESTED |
| Secret scanning | No secrets committed; `.umba/` gitignored | Verified |

## 2. Installer contents inspection

The macOS `.app` bundle contains:

| Item | Location | Notes |
|------|----------|-------|
| Executable | `Contents/MacOS/OpenCode Dev` | Stripped of symbol names (dSYM separate) |
| Icon | `Contents/Resources/icon.icns` | UMBA lion mark |
| Liquid Glass icon | `Contents/Resources/Assets.car` | macOS 26 (when actool available) |
| LICENSE | `Contents/Resources/LICENSE` | MIT |
| Third-party notices | `Contents/Resources/THIRD_PARTY_NOTICES.md` | MIT + desktop third-party |
| Fonts | `Contents/Resources/fonts/` | Bundled |
| Sounds | `Contents/Resources/sounds/` | Bundled |
| i18n | `Contents/Resources/i18n/` | Language files (*.spans) |
| CLI binary | `Contents/Resources/opencode-cli` | Bundled OpenCode CLI (when `OPENCODE_RUNE_BUNDLE_CLI=1`) |
| CLI version | `Contents/Resources/opencode-cli.version` | Version file |
| Squirrel.framework | `Contents/Frameworks/Squirrel.framework` | Update relaunch shim (dev/stable) |

## 3. Known security limitations

| Limitation | Impact | Mitigation |
|------------|--------|------------|
| No Developer ID signature | Gatekeeper rejects ad-hoc builds on macOS | Label as unsigned dev/test artifact |
| No notarization | Cannot distribute outside dev environment | Do not publish publicly |
| No code signing identity on build host | Cannot produce signed installers | Requires Apple Developer credentials |
| App not sandboxed | Broader filesystem access than sandboxed apps | By design (developer tool) |
| No auto-update feed | Updater fails closed (no signed feed) | Manual download/reinstall |
| Windows/Linux installers unsigned | No Authenticode / package signing | CI required |

## 4. Credentials and secrets

| Item | Handling |
|------|----------|
| Code signing identity | Not present on host; never generated |
| Notarization credentials | Not present; never generated |
| Provider API keys | Not supplied; never fabricated |
| UMBA Account credentials | Not tested live; no mock sign-in |
| Git secrets | None committed; `.umba/` gitignored |
| Build secrets | None required for ad-hoc build |

## 5. What is NOT covered in Phase D security review

- Independent penetration test (NOT IMPLEMENTED — scope in `PENTEST_SCOPE.md`)
- Dependency vulnerability scanning (`cargo audit` not run)
- Windows/Linux installer security (not built)
- Live UMBA Account authentication security (not deployed)
- BackAI/cloud integration security (not deployed)
