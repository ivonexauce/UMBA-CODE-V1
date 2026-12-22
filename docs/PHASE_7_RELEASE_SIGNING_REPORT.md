# Phase 7 — Release Signing Report

Date: 2026-12-22 (UTC)
Repository: `ivonexauce/UMBA-CODE-V1`
Status: **NOT READY — unsigned artifacts only; no release, tag, signature or notarization exists.**

## 1. Observed state (read-only API checks)

| Item | Observed |
|---|---|
| GitHub releases | 0 |
| Remote tags | 0 |
| Environments | 0 (no `release` environment) |
| Actions secrets | 0 |
| Protected signing workflows | `deploy-release.yml` `sign-macos` job exists and requires environment `release`; skipped in prior runs without credentials |

Signing-related secret names referenced by workflows (names only, no values):

- `APPLE_SIGNING_CERTIFICATE`
- `APPLE_NOTARY_KEY`
- `APPLE_NOTARY_KEY_ID`
- `APPLE_NOTARY_ISSUER_ID`
- `UMBA_UPDATE_SIGNING_KEY`

## 2. Gate status

| Requirement | Status | Evidence |
|---|---|---|
| Protected `release` environment configured | ❌ Not configured | `GET /environments` returns 0 |
| Signing secrets provisioned in environment | ❌ Not configured | `GET /actions/secrets` returns 0 |
| Apple Developer ID Application certificate available | ❌ Not available | No credential provided; cannot be fabricated |
| Apple Notary API credentials available | ❌ Not available | No credential provided |
| macOS signing/notarization verified | ❌ Not run | No signed artifacts |
| Windows Authenticode signing | ❌ Not configured | No signing job/certificate in workflows |
| Linux checksums/GPG signing | ⚠️ Checksums exist for prior CI artifacts only | No release published; no GPG signature |
| GitHub Release / tag published | ❌ None | 0 releases, 0 tags |

Prior local artifacts under `/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/` (macOS DMG/ZIP named `0.0.0-phase3`) are **unsigned local build outputs** and are not release artifacts. They were not modified or published.

## 3. Why signing was not performed

- No Apple Developer account credentials, certificate (`.p12`), or Notary API key were provided to this environment; inventing or extracting credentials is prohibited.
- Creating a `release` environment, adding secrets, or publishing a release are repository-administration/release actions outside Phase 7 authorization.
- No tag or GitHub Release was pushed; no signed-artifact claim is made.

## 4. Exact owner procedure to make signing operational

1. Procure an Apple Developer ID Application certificate and Notary API key from the owner's Apple Developer account.
2. Create the protected GitHub environment (spec in `docs/PHASE_7_BRANCH_PROTECTION_SPECIFICATION.md` §4) with required reviewers and branch/tag restrictions.
3. Add the four Apple secrets as environment secrets (never repository files, never logs):
   - `APPLE_SIGNING_CERTIFICATE` — base64-encoded Developer ID Application certificate/private key (p12), empty passphrase as expected by `.github/release/import-certificate.sh`.
   - `APPLE_NOTARY_KEY` — base64/raw notary API private key per workflow expectation.
   - `APPLE_NOTARY_KEY_ID` — Notary key ID.
   - `APPLE_NOTARY_ISSUER_ID` — Notary issuer ID.
4. Add `UMBA_UPDATE_SIGNING_KEY` only if the updater jobs require it for the intended release channel; verify the workflow expects it in the `release` environment.
5. Trigger `deploy-release.yml` via `workflow_dispatch` with `sign`/`publish` disabled first to validate build jobs; then run signing with manual environment approval.
6. Verify signed output with `codesign --verify --deep --strict`, `spctl -a -vv`, `xcrun stapler validate`, and `MACOS_SIGNED.txt` provenance; attach checksums; only then publish a GitHub Release.
7. Design and provision Windows Authenticode signing (EV certificate recommended) and Linux artifact checksums/GPG signing before claiming cross-platform signed releases. Document the process in a follow-up phase.

## 5. Verification commands after owner action

```bash
gh api repos/ivonexauce/UMBA-CODE-V1/environments --jq '.environments[].name'
gh api repos/ivonexauce/UMBA-CODE-V1/environments/release/secrets --jq '.secrets[].name'
gh release list -R ivonexauce/UMBA-CODE-V1
```

Do not mark release signing operational until a signed, notarized, and verified artifact is attached to a published release and the verification output is recorded.

## 6. Authorization boundary

Nothing in this phase requested, generated, guessed, or committed a signing key, certificate, or release. The `release` environment and secrets remain owner actions. The website deployment and gateway server do not depend on release signing; desktop release publishing remains blocked.
