# Phase D5 — Artifact Inventory and Checksums

Location: `/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/phase-d3/`
No rebuild performed (limited free disk; Phase D3 artifacts still valid for commit `f904818aca` / `f132f84782` / `8fa60c98e6` — no product source changed since).

| Artifact | Version | Platform / Arch | Size (bytes) | SHA-256 | Signing |
|----------|---------|-----------------|--------------|---------|---------|
| `UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.dmg` | `0.0.0-dev-1` (app), CLI `2.6.1` | macOS ARM64 (Apple Silicon) | 225,687,382 | `6e02093f39218b2396df164902793e4d3b5c48b75acf7e794e710d455b165c59` | Ad-hoc (`Signature=adhoc`, TeamIdentifier not set) |
| `UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.zip` | `0.0.0-dev-1` (app), CLI `2.6.1` | macOS ARM64 (Apple Silicon) | 209,062,323 | `eae0d8ba1e86cdd4d9d02b2224ead8ee931aabe11eecf3c448717307ffc2d856` | Ad-hoc |
| `UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.sha256` | — | — | 226 | — | Checksum manifest |

Checksum verification: `shasum -a 256 -c UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.sha256` → **both OK**.

## Metadata (Verified)
- Bundle name: `UMBA CODE Dev`; Bundle ID: `ai.opencode.desktop.dev`; executable: `OpenCode Dev`
- Bundle version: `0.0.0-dev-1`; bundled CLI version: `2.6.1` (channel `local`, port `49375`, `service-local.json`)
- Architecture: `arm64` (`lipo -archs`); `codesign --verify --deep --strict` OK; `spctl --assess` rejected (expected for ad-hoc)
- Build commit: `f904818aca` (product); evidence validation at `f132f84782` (Phase D3), baseline `8fa60c98e6` (Phase D4)
- Packaging script: `docs/evidence/phase-d/package-macos.sh` (16/16 pass)

## Installation Instructions (Development / Release Candidate)
1. Verify SHA-256 with `shasum -a 256 -c UMBA-CODE-0.0.0-dev-1-phase-d3-macos-arm64.sha256`.
2. DMG: double-click to mount, drag `UMBA Code Dev.app` to `/Applications` (or open directly).
   ZIP: unzip to a writable directory and launch `UMBA Code Dev.app`.
3. First launch: choose **Start coding locally** (guest/local mode; no UMBA Account required). UMBA Account sign-in is optional in Settings.
4. Local engine registers `service-local.json` on port `49375`; existing host service on port `49374` is untouched.
5. macOS may warn "unidentified developer" — expected for ad-hoc signed development builds; Gatekeeper approval/Developer ID required for unrestricted public distribution (out of scope per owner).

## Website Artifact (Independent)
`services/website/dist/` in production worktree `feature/umba-code-website-production-readiness` (`ca239e07e2`), prerendered 41 routes + 404.html + sitemap.xml + robots.txt + csp-hashes.json + .htaccess. Deployed separately from desktop artifacts.

## Not Available
No Windows or Linux desktop installer exists; do not advertise them.
