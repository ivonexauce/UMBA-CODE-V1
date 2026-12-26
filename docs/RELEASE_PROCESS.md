# Release Process

## Branching and history

- Work on focused branches; never force-push, amend, rewrite history, or merge without
  authorization.
- The repository has several lines of work: website (`feature/umba-code-website`), desktop/Phase 3
  (`desktop-first` / `phase4-chrome-extension`), and production hardening (`production-hardening`
  from `f9ce7de3cc`). The website deployment is triggered by pushing `feature/umba-code-website`
  (Hostinger builds/deploys automatically); verify Hostinger Completed/Current and live checks
  after any website push.
- Commit messages follow conventional format: `type(scope): summary` with types
  `feat`, `fix`, `docs`, `chore`, `refactor`, `test`.

## Documentation map

- Release environment, signing credentials and dry-run gates:
  [`RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`](RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md).
- Production BackAI + gateway deployment, backups, monitoring and rollback:
  [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](PRODUCTION_DEPLOYMENT_RUNBOOK.md).
- Website candidate vs live release comparison:
  [`WEBSITE_RELEASE_COMPARISON.md`](WEBSITE_RELEASE_COMPARISON.md).
- Readiness evidence and acceptance matrix: [`PRODUCTION_READINESS_REPORT.md`](PRODUCTION_READINESS_REPORT.md).

## Desktop artifacts

Local macOS packaging (given a built `.app`):

```bash
cd packages/desktop
OPENCODE_RUNE_VERSION=0.0.0-dev \
OPENCODE_RUNE_BUILD_CHANNEL=dev \
apps/desktop/scripts/build-app.sh /path/to/app
bash apps/desktop/scripts/package-macos.sh "/path/to/app/UMBA CODE Dev.app" /path/to/out
```

`package-macos.sh` verifies codesign and `--version`, creates a compressed DMG with an
`Applications` symlink, a ZIP, and a `.sha256` file. Signed production packaging is fail-closed:

```bash
UMBA_CODESIGN_IDENTITY="Developer ID Application: <name> (TEAMID)" \
UMBA_MAC_REQUIRE_SIGNED=1 UMBA_MAC_NOTARIZE=1 \
UMBA_NOTARY_KEY_ID=... UMBA_NOTARY_ISSUER_ID=... UMBA_NOTARY_KEY="$P8_CONTENTS" \
bash apps/desktop/scripts/package-macos.sh "/path/to/UMBA CODE.app" /path/to/out
```

CI pipeline: `.github/workflows/deploy-release.yml` (runnable by tag push `v*` or manual
`workflow_dispatch`; dry-runs were dispatched against `production-hardening`. Merge the workflow
to the default branch before configuring protected-environment branch policies or production
tags).

Jobs:

1. `meta` — resolves version/channel (`workflow_dispatch` inputs, tag, or `0.0.0-dev`).
2. `validate` — `bun install --frozen-lockfile`, `cd umba && bun test`, desktop guardrails.
3. `build-macos` — matrix arm64 (`macos-15`) + x64 (`macos-15-intel`): `build-app.sh` +
   `package-macos.sh` → DMG, ZIP, `.sha256` artifacts (ad-hoc/development builds).
4. `build-linux` — matrix x64 (`ubuntu-24.04`) + arm64 (`ubuntu-24.04-arm`): apt deps, zig
   cross-linker (`--glibc 2.31`), `cargo build -p opencode-desktop --profile release-thin`,
   `package-linux.sh` → AppImage, deb, rpm, tar.zst.
5. `build-windows` — `windows-2025`, timeout 120 min: `package.ps1 -Arch x64 -Profile release-thin
   -StageOnly` → `Create Windows archives` (staged desktop ZIP + `tar.exe --zstd` archive) →
   `Build Windows setup` (`-Payload` with the staging smoke check bounded to 120 s) → setup.exe,
   zip, tar.zst (not Authenticode signed).
6. `sign-macos` — only for tag pushes or `workflow_dispatch` with `sign: true` (or `publish: true`
   on `stable`). Runs in the protected `release` environment with matrix arm64/x64, downloads the
   unsigned macOS ZIP, imports `APPLE_SIGNING_CERTIFICATE`, signs inside-out with Developer ID +
   hardened runtime (`packages/desktop/apps/desktop/scripts/macos-signing.sh`), notarizes/staples
   the app and DMG, re-packages DMG/ZIP/`.sha256`, verifies with `codesign`/`stapler`/`spctl`, and
   uploads `umba-macos-signed-<arch>` plus `MACOS_SIGNED.txt`. Required secrets:
   `APPLE_SIGNING_CERTIFICATE` (base64 PKCS#12, empty passphrase),
   `APPLE_NOTARY_KEY`, `APPLE_NOTARY_KEY_ID`, `APPLE_NOTARY_ISSUER_ID`. The temporary keychain is
   deleted in an `always()` step. Caveat: the x64 matrix entry runs on `macos-15` (same as arm64)
   while unsigned x64 builds use `macos-15-intel`; if the packaged x64 `--version` smoke check
   fails without Rosetta 2, add an explicit `macos-15-intel` include for x64 signing.
7. `checksums` — downloads all unsigned artifacts, overlays the signed macOS artifacts when
   `sign-macos` succeeds, and generates `SHA256SUMS`.
8. `publish` — only on tag push or `workflow_dispatch` with `publish: true`; runs in the
   protected `release` environment (manual approval), `contents: write`, verifies
   `UMBA_UPDATE_SIGNING_KEY`, blocks draft publication unless the signed macOS marker/job output is
   present (`MAC_SIGNED=true` / `dist/MACOS_SIGNED.txt`) or `publish_unsigned: true` is explicitly
   set for a clearly labelled unsigned test draft, renders
   `deploy/updater/release-manifest.template.json`, signs it with Ed25519
   (`scripts/sign-release-manifest.py`), and creates a **draft** GitHub release with `dist/**`.

## Required signing secrets / prerequisites (currently blockers)

- A repository administrator must create the `release` environment with **required reviewers**
  (and ideally restrict it to `v*` tags / the default branch) **before** storing any signing
  secrets. GitHub auto-creates a referenced environment without protection rules on first use, so
  do not rely on the name alone. No environment or secrets exist in this repository today.
- `UMBA_UPDATE_SIGNING_KEY` — Ed25519 PKCS#8 PEM private key for update manifest signatures.
- `APPLE_SIGNING_CERTIFICATE` — base64-encoded Developer ID Application PKCS#12 certificate with an
  empty passphrase; `APPLE_NOTARY_KEY`, `APPLE_NOTARY_KEY_ID`, `APPLE_NOTARY_ISSUER_ID` — App Store
  Connect API key `.p8` contents, key id, and issuer id for notarization. Without these the
  `sign-macos` job fails closed before touching artifacts.
- Windows Authenticode signing is not wired into `deploy-release.yml`; Windows artifacts remain
  unsigned and must not be production-distributed until Authenticode (for example Azure Trusted
  Signing / Artifact Signing as used by `.github/workflows/release.yml`) is added.
- `publish_unsigned: true` only for explicitly labelled draft test releases; it never marks
  artifacts as production-ready.
- `UMBA_UPDATE_FEED_URL`, `UMBA_UPDATE_ED25519_PUBLIC_KEYS`, `UMBA_UPDATE_MAC_TEAM_ID` and
  `UMBA_UPDATE_WINDOWS_PUBLISHERS` compile-time config for auto-updates; absent these, the desktop
  updater fails closed (disabled). `deploy-release.yml` does not yet pass these variables into the
  build jobs, and `publish` renders only a `macos-arm64` signed manifest. Full setup and gaps:
  [`RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`](RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md).
- Linux builds bundle the upstream CLI only when `OPENCODE_RUNE_BUNDLE_CLI` is enabled (the workflow
  currently sets it to 0 to avoid depending on npm publication for the fork). Linux executables
  are not code-signed (checksums and release manifest signatures cover integrity).

## Website release

The website lives in the `feature/umba-code-website` line of work (candidate worktree branch
`website-release-phase2`). Source changes require rebuilding and committing
`services/website/dist/` (Hostinger preset runs no build command), then pushing the deployment
branch. Candidate comparison against the live deployment, acceptance results and rollback steps:
[`WEBSITE_RELEASE_COMPARISON.md`](WEBSITE_RELEASE_COMPARISON.md). Verification: `bun run build` in `services/website`, Playwright live checks at
375×812, 768×1024, 1280×800, 1440×900, 1920×1080; confirm Hostinger deployment Completed/Current
and live headers/routes.
