# Downloads

## Single source of truth

Public downloads are served from GitHub Releases for the repository. The website Download
Centre (`services/website`, deployed branch `feature/umba-code-website`) queries the GitHub
Releases API live from the browser; it contains no mirrored files or placeholder links.
Currently no GitHub Releases or tags are published, so the live site honestly shows
"Coming soon" for every platform.

## Current verified artifacts (local build, not published)

Built from the arm64 macOS app bundle (`UMBA CODE.app`, version `0.0.0-phase3`, dev channel,
ad-hoc signed) and stored outside git at `/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/`:

| File | Size | SHA-256 |
| --- | --- | --- |
| `UMBA-CODE-0.0.0-phase3-macos-arm64.dmg` | 212,800,147 bytes | `37fc97822e74ab625c6a6cfcdffa537b6054da5ab72cf2d449cc4a55c9b9eb44` |
| `UMBA-CODE-0.0.0-phase3-macos-arm64.zip` | 211,826,038 bytes | `e0b1f9b550c8d667838c792f99d8e62effae40f3c2a13068ded0a803bd2f9d3c` |

Verification (`docs/evidence/production-hardening/macos-installer-verification.log`):
checksum check passes; DMG mounts with `Applications` symlink; app copies out, `codesign --verify
--deep --strict` succeeds; `--version` prints `opencode-rune 0.0.0-phase3 (dev)`; copied app
stays alive after launch; ZIP extraction passes codesign and `--version`.

These are **unsigned/ad-hoc development test artifacts** — not notarized, not signed with a
Developer ID, and not published. Production distribution is blocked on signing credentials.

## Build pipeline

`.github/workflows/deploy-release.yml` builds and packages:

- macOS arm64 + x64: `build-app.sh` + `package-macos.sh` (DMG + ZIP + `.sha256`)
- Linux x64 + arm64: `package-linux.sh` (AppImage, deb, rpm, tar.zst)
- Windows x64: `package.ps1` (setup.exe, zip, tar.zst)

The `checksums` job computes `SHA256SUMS`; the `publish` job runs in the protected `release`
environment, requires the Ed25519 `UMBA_UPDATE_SIGNING_KEY` secret, blocks stable publication
unless signing is confirmed, and creates a **draft** GitHub release. See
[`RELEASE_PROCESS.md`](RELEASE_PROCESS.md).

## Never install from unofficial sources

Only use artifacts from the official GitHub Releases page of this repository. Verify
`SHA256SUMS` and the signed update manifest where provided.
