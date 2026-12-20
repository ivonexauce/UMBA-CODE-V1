# Installation

## Desktop installers

The platform packages are built from `packages/desktop` and published as GitHub Releases.
The Download Centre at `https://code.umbaconsulting.com/download/` reads the repository's
public Releases live and stays in a "Coming soon" state until releases are published.

### macOS

- Local verification build (not published): `UMBA-CODE-0.0.0-phase3-macos-arm64.dmg` and `.zip`
  were produced and verified, including an `Applications` symlink, checksum, install copy, launch,
  ad-hoc `codesign --verify --deep --strict`, and `--version`. These are **ad-hoc development
  artifacts**, not production installers.
- Production packaging: `UMBA_CODESIGN_IDENTITY="Developer ID Application: …"`,
  `UMBA_MAC_REQUIRE_SIGNED=1`, `UMBA_MAC_NOTARIZE=1` plus notary credentials passed to
  `packages/desktop/apps/desktop/scripts/package-macos.sh`; the script signs inside-out with
  hardened runtime, notarizes and staples the app and DMG, verifies with `codesign`, `stapler` and
  `spctl`, and emits `.sha256`. It fails closed when an identity or notary credential is missing.
- `.github/workflows/deploy-release.yml` has a `sign-macos` job for tag pushes or dispatch with
  `sign=true`; it runs in the protected `release` environment. Required secrets:
  `APPLE_SIGNING_CERTIFICATE`, `APPLE_NOTARY_KEY`, `APPLE_NOTARY_KEY_ID`,
  `APPLE_NOTARY_ISSUER_ID`. No such environment/secrets exist yet.

### Windows (x64) and Linux (x64, arm64)

The release workflow builds:

- Windows x64: `UMBA-CODE-Rune-<version>-windows-x64-setup.exe`, `.zip`, `.tar.zst` (not
  Authenticode signed).
- Linux x64/arm64: `.AppImage`, `.deb`, `.rpm`, `.tar.zst` (not code-signed).

See [`DOWNLOADS.md`](DOWNLOADS.md) and [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md) for the current
CI run evidence and signing blockers. Do not distribute unsigned artifacts as production builds.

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

- `cd umba && bun test` — 162 tests pass across 14 files on `production-hardening`
  (`umba/gateway` subset: 60 tests).
- `cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts` — 280 pass, 7 skip.
- `cd packages/desktop && bash scripts/guardrails.sh` — 14/14 guardrail checks pass.
- `cd umba/tests/updater-trust && cargo test` — 5 updater-signature trust tests pass.
- Gateway hardening log and installer verification log live under `docs/evidence/production-hardening/`.
- Release workflow: `.github/workflows/deploy-release.yml` validates and builds macOS/Linux/Windows
  artifacts and signs macOS only through the protected `release` environment (see
  `docs/RELEASE_PROCESS.md`).
