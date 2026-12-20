# Installation

## Desktop installers

The platform packages are built from `packages/desktop` and published as GitHub Releases.
The Download Centre at `https://code.umbaconsulting.com/download/` reads the repository's
public Releases live and stays in a "Coming soon" state until releases are published.

### macOS (arm64, local verification build)

A real DMG and ZIP have been built and verified from the arm64 Rune bundle:

- `UMBA-CODE-0.0.0-phase3-macos-arm64.dmg` — open and drag **UMBA CODE** to Applications.
- `UMBA-CODE-0.0.0-phase3-macos-arm64.zip` — extract `UMBA CODE.app` and move it to Applications.

Verify the checksum before installing:

```bash
shasum -a 256 -c UMBA-CODE-0.0.0-phase3-macos-arm64.sha256
```

**This artifact is ad-hoc signed (not Developer ID signed or notarized) and is a development
build (`0.0.0-phase3`, dev channel).** macOS Gatekeeper will require an explicit override.
Do not distribute it as a production release; production macOS builds require an Apple
Developer ID Application certificate and notarization.

### Windows and Linux

Real installers are produced by `.github/workflows/deploy-release.yml` once it runs on CI:

- Windows x64: `UMBA-CODE-Rune-<version>-windows-x64-setup.exe`, `.zip`, `.tar.zst`
- Linux x64/arm64: `.AppImage`, `.deb`, `.rpm`, `.tar.zst`

They have not yet been built/verified on this macOS host. See [`DOWNLOADS.md`](DOWNLOADS.md)
and [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md).

## Running from source (development)

Requires Bun `1.4.4`+ (repo pins `bun@1.4.4`; verified locally on 1.4.5) and Rust `1.99.1`:

```bash
bun install
bun run dev                                    # rebranded TUI from source
cd packages/cli && bun run build --single --skip-web-ui   # standalone CLI for this host
```

Desktop development builds use `packages/desktop` (`cd packages/desktop && bash scripts/guardrails.sh`
for checks). Build a macOS app bundle with `apps/desktop/scripts/build-app.sh` and package it
with `apps/desktop/scripts/package-macos.sh <App.app> <out-dir>`.

## Gateway and SaaS stack

The gateway + BackAI stack runs with Docker Compose. See [`DOCKER_DEPLOYMENT.md`](DOCKER_DEPLOYMENT.md)
and [`DEPLOYMENT.md`](DEPLOYMENT.md) for prerequisites, env files, profiles and commands.
Production requires an HTTPS origin (`UMBA_PUBLIC_URL=https://...`) and a valid
`UMBA_PROVIDER_ENCRYPTION_KEY` (base64 of 32 random bytes).

## Verification

- `cd umba && bun test` — 148 tests pass on `production-hardening`.
- `cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts` — 280 pass, 7 skip.
- `cd packages/desktop && bash scripts/guardrails.sh` — guardrail checks.
- macOS installer verification log: `docs/evidence/production-hardening/macos-installer-verification.log`.
