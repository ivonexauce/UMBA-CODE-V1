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
`Applications` symlink, a ZIP, and a `.sha256` file.

CI pipeline: `.github/workflows/deploy-release.yml` (also runnable by tag push `v*` or manual
`workflow_dispatch` once merged to the default branch).

Jobs:

1. `meta` — resolves version/channel (`workflow_dispatch` inputs, tag, or `0.0.0-dev`).
2. `validate` — `bun install --frozen-lockfile`, `cd umba && bun test`, desktop guardrails.
3. `build-macos` — matrix arm64 (`macos-14`) + x64 (`macos-13`): `build-app.sh` +
   `package-macos.sh` → DMG, ZIP, `.sha256` artifacts.
4. `build-linux` — matrix x64 (`ubuntu-24.04`) + arm64 (`ubuntu-24.04-arm`): apt deps, zig
   cross-linker (`--glibc 2.31`), `cargo build -p opencode-desktop --profile release-thin`,
   `package-linux.sh` → AppImage, deb, rpm, tar.zst.
5. `build-windows` — `windows-2022`, `package.ps1 -Arch x64 -Profile release-thin` → setup.exe,
   zip, tar.zst.
6. `checksums` — merges all artifacts and generates `SHA256SUMS`.
7. `publish` — only on tag push or `workflow_dispatch` with `publish: true`; runs in the
   protected `release` environment (manual approval), `contents: write`, verifies
   `UMBA_UPDATE_SIGNING_KEY`, blocks stable publication unless `UMBA_MAC_SIGNED=true` or
   `publish_unsigned=true` is explicitly set, renders `deploy/updater/release-manifest.template.json`,
   signs it with Ed25519 (`scripts/sign-release-manifest.py`), and creates a **draft** GitHub
   release with `dist/**`.

## Required signing secrets / prerequisites (currently blockers)

- `UMBA_UPDATE_SIGNING_KEY` — Ed25519 PKCS#8 PEM private key for update manifest signatures.
- Apple Developer ID Application certificate + notarization credentials for macOS.
- Windows Authenticode certificate for setup/exe signing.
- `UMBA_MAC_SIGNED=true` only after verifying signed artifacts; otherwise use
  `publish_unsigned=true` for explicitly labelled draft test releases.
- `UMBA_UPDATE_FEED_URL` and `UMBA_UPDATE_ED25519_PUBLIC_KEYS` compile-time config for auto-updates;
  absent these, the desktop updater fails closed (disabled).
- Linux builds bundle the upstream CLI only when `OPENCODE_RUNE_BUNDLE_CLI` is enabled (the workflow
  currently sets it to 0 to avoid depending on npm publication for the fork).

## Website release

The website lives in the `feature/umba-code-website` worktree. Source changes require rebuilding
and committing `services/website/dist/` (Hostinger preset runs no build command), then pushing
the branch. Verification: `bun run build` in `services/website`, Playwright live checks at
375×812, 768×1024, 1280×800, 1440×900, 1920×1080; confirm Hostinger deployment Completed/Current
and live headers/routes.
