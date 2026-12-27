# Release Environment and Signing Runbook

**Date:** 2026-12-21
**Worktree / branch:** `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` (`production-hardening`)
**Status:** **BLOCKED / NOT EXECUTED** — this document is the exact provisioning and validation
plan for release signing. No protected environment, signing secret, certificate, Azure Trusted
Signing account, update signing key, or update feed exists in this repository or on this host.
Nothing in this runbook was executed with real credentials, and no credentials were generated or
committed while preparing it.

Related documents: [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md),
[`SECURITY_REASSESSMENT.md`](SECURITY_REASSESSMENT.md),
[`PRODUCTION_READINESS_REPORT.md`](PRODUCTION_READINESS_REPORT.md).

## 1. Verified current repository state (2026-12-21)

Read-only checks with `gh api` against `ivonexauce/UMBA-CODE-V1`:

| Check | Command | Observed result |
| --- | --- | --- |
| Environments | `gh api repos/ivonexauce/UMBA-CODE-V1/environments` | `total_count: 0` |
| Repository secrets | `gh api repos/ivonexauce/UMBA-CODE-V1/actions/secrets` | `total_count: 0` |
| Repository variables | `gh api repos/ivonexauce/UMBA-CODE-V1/actions/variables` | `total_count: 0` |
| Default branch protection | `gh api repos/ivonexauce/UMBA-CODE-V1/branches/main/protection` | HTTP 404 (`Branch not protected`) |
| Repository visibility / default branch | `gh api repos/ivonexauce/UMBA-CODE-V1` | public, default branch `main` |
| Local signing identities | `security find-identity -v -p codesigning` | 0 valid identities |

The `deploy-release.yml` `sign-macos` and `publish` jobs both declare
`environment: { name: release }`. GitHub auto-creates a referenced environment without protection
rules the first time a job uses it if it does not already exist. **Create and protect the
`release` environment manually before any signing or publishing dispatch.**

## 2. Protected `release` environment

Owner: repository administrator (human approval required; OpenCode cannot grant approvals or add
required reviewers on the owner's behalf).

### 2.1 Create the environment

GitHub UI: **Settings → Environments → New environment → `release`**.

Recommended protection settings:

| Setting | Value | Why |
| --- | --- | --- |
| Required reviewers | At least 2 release approvers (up to 6), with "Prevent self-review" enabled where available | A single maintainer must not be able to sign and publish unreviewed artifacts |
| Wait timer | `0` (or an intentional delay) | Optional; approval is the primary gate |
| Deployment branches and tags | Selected branches and tags: tag pattern `v*`; optionally `main` only after the workflow is merged to the default branch | Prevent feature branches from obtaining signing secrets |
| Environment secrets | Store all signing secrets here (not repository-wide) | Only jobs that declare `environment: release` can read them |

Caveat while validating before merge: the workflow currently lives on
`production-hardening`. If an admin needs to dry-run it from that branch, either merge it to
`main` first or temporarily add the branch to the environment's allowed deployment policies, then
remove it. With no allowed branch/tag policy, any branch can deploy to the environment; do not
leave it unrestricted once secrets exist.

### 2.2 Exact REST/CLI alternative (run only by a repository admin)

Reviewer IDs are GitHub numeric user IDs; look them up with
`gh api users/<login> --jq .id`. Example payload (replace placeholders; do not run blindly):

```bash
gh api --method PUT repos/ivonexauce/UMBA-CODE-V1/environments/release \
  --input - <<'JSON'
{
  "wait_timer": 0,
  "prevent_self_review": true,
  "reviewers": [
    { "type": "User", "id": <reviewer-1-user-id> },
    { "type": "User", "id": <reviewer-2-user-id> }
  ],
  "deployment_branch_policy": {
    "protected_branches": false,
    "custom_branch_policies": true
  }
}
JSON

# Allow only tag pushes matching v* (and optionally the default branch)
gh api --method POST repos/ivonexauce/UMBA-CODE-V1/environments/release/deployment-branch-policies \
  -f name='v*' -f type='tag'
gh api --method POST repos/ivonexauce/UMBA-CODE-V1/environments/release/deployment-branch-policies \
  -f name='main' -f type='branch'
```

Verify:

```bash
gh api repos/ivonexauce/UMBA-CODE-V1/environments/release \
  --jq '{name, protection_rules, deployment_branch_policy}'
gh api repos/ivonexauce/UMBA-CODE-V1/environments/release/deployment-branch-policies
```

### 2.3 Workflow permissions already expected

- Top-level workflow: `permissions: contents: read`.
- `sign-macos`: `contents: read`; environment `release`; uses repository/environment secrets
  `APPLE_SIGNING_CERTIFICATE`, `APPLE_NOTARY_KEY`, `APPLE_NOTARY_KEY_ID`,
  `APPLE_NOTARY_ISSUER_ID`.
- `publish`: `contents: write` (required to create the draft GitHub release); environment
  `release`; uses `UMBA_UPDATE_SIGNING_KEY`.
- A future Windows Authenticode signing job based on upstream `.github/workflows/release.yml`
  needs `permissions: { contents: read, id-token: write }` for GitHub OIDC → Azure login. The
  current `deploy-release.yml` has no `id-token: write` permission and no Windows signing job.

## 3. Required secrets and credentials

Store secrets as **environment secrets on `release`** unless a documented exception requires
repository variables. Never commit private keys, certificates, `.p8` files, `.p12` files, or `.env`
files; never print secret values in logs.

| Secret / variable | Current status | Used by | Exact format and validation |
| --- | --- | --- | --- |
| `APPLE_SIGNING_CERTIFICATE` | Missing | `sign-macos` | Base64-encoded PKCS#12 containing a **Developer ID Application** certificate **and its private key**, with an **empty passphrase**. Workflow decodes with `base64 --decode`, imports with `security import ... -P ""`, then requires an identity matching `Developer ID Application: ...` in `build.keychain`. |
| `APPLE_NOTARY_KEY` | Missing | `sign-macos` | Contents of the App Store Connect API key `.p8` file. Passed as `UMBA_NOTARY_KEY`; `macos-signing.sh` writes it to a mode-0600 temp file for `xcrun notarytool`. |
| `APPLE_NOTARY_KEY_ID` | Missing | `sign-macos` | App Store Connect API key ID (Key ID shown when the key is created). |
| `APPLE_NOTARY_ISSUER_ID` | Missing | `sign-macos` | App Store Connect issuer ID (UUID shown under Users and Access → Integrations → App Store Connect API). |
| `UMBA_UPDATE_SIGNING_KEY` | Missing | `publish` | Ed25519 private key in PKCS#8 PEM format (`-----BEGIN PRIVATE KEY-----`), single key, no passphrase. Workflow writes it to a mode-0600 temp file and runs `scripts/sign-release-manifest.py`; the script rejects non-Ed25519 keys. |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | Missing (and not wired in `deploy-release.yml`) | Proposed Windows signing job | GitHub **repository variables** used by upstream `azure/login` OIDC login. Needs an Azure app registration federated for this repository/environment. |
| `AZURE_TRUSTED_SIGNING_ENDPOINT`, `AZURE_TRUSTED_SIGNING_ACCOUNT_NAME`, `AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE` | Missing (and not wired) | Proposed Windows signing job | GitHub **repository variables** identifying the Azure Trusted Signing (Artifact Signing) account and certificate profile. |
| `UMBA_UPDATE_FEED_URL` | Missing (compile-time) | Build jobs (not currently passed) | HTTPS URL of the UMBA-owned update feed. Must not be an `opencode.ai` or `anoma.ly` host. Compile-time `option_env!`, not a runtime secret. |
| `UMBA_UPDATE_ED25519_PUBLIC_KEYS` | Missing (compile-time) | Build jobs (not currently passed) | Comma-separated 64-character hex Ed25519 public keys (derived from `UMBA_UPDATE_SIGNING_KEY`). |
| `UMBA_UPDATE_MAC_TEAM_ID` | Missing (compile-time) | macOS build job (not currently passed) | Apple Developer Team ID; required for macOS update bundle verification. |
| `UMBA_UPDATE_WINDOWS_PUBLISHERS` | Missing (compile-time) | Windows build job (not currently passed) | Pipe-separated Authenticode publisher CNs required for Windows update artifacts. |

### 3.1 Apple Developer ID signing and notarization setup

Owner: Apple Developer Program account holder (Account Holder/Admin/App Manager as required by
Apple).

1. Enroll/confirm the Apple Developer Program membership and create a **Developer ID Application**
   certificate in Certificates, Identifiers & Profiles for the distribution team (not "Apple
   Development" or "Apple Distribution", which are for the App Store/Mac App Store).
2. Generate the certificate with a private key (CSR from Keychain Access or `openssl`), install it
   in the login keychain, and verify locally:

   ```bash
   security find-identity -v -p codesigning | grep "Developer ID Application"
   ```

3. Export certificate + private key to a `.p12` with an **empty passphrase**. Verify the export can
   be read with an empty passphrase and contains an identity and key:

   ```bash
   openssl pkcs12 -in DeveloperID.p12 -passin pass: -info -noout
   openssl pkcs12 -in DeveloperID.p12 -passin pass: -nocerts -nodes | openssl pkey -noout
   ```

4. Base64-encode the `.p12` without line wrapping and store as the `release` environment secret
   `APPLE_SIGNING_CERTIFICATE`:

   ```bash
   base64 < DeveloperID.p12 | tr -d '\n' | gh secret set APPLE_SIGNING_CERTIFICATE --env release
   ```

   Then delete local copies of the `.p12` and any plaintext key material.

5. Create an App Store Connect API key with a role that permits notarization (at minimum the
   notarization-capable Developer/App Manager role; confirm with Apple's current role matrix).
   Download the `.p8` once, store its contents as `APPLE_NOTARY_KEY`, and store the Key ID and
   Issuer ID as `APPLE_NOTARY_KEY_ID` and `APPLE_NOTARY_ISSUER_ID`. Verify credentials without
   submitting an artifact:

   ```bash
   xcrun notarytool history --key AuthKey_<KEYID>.p8 --key-id <KEYID> --issuer <ISSUER_ID>
   ```

6. Validate the certificate identity in a throwaway keychain exactly as CI does:

   ```bash
   security create-keychain -p "$(openssl rand -base64 32)" build-test.keychain
   security unlock-keychain -p '<same-password>' build-test.keychain
   security import DeveloperID.p12 -k build-test.keychain -P ""
   security find-identity -v -p codesigning build-test.keychain
   security delete-keychain build-test.keychain
   ```

   Expected: one valid `Developer ID Application: <name> (TEAMID)` identity.
7. Certificate lifecycle: monitor expiry (Developer ID certificates are long-lived but expire),
   keep the private key escrowed in the account's password manager/HSM, and plan revocation +
   reissue through the Apple portal. No certificate has been created or validated on this host.

What the pipeline does once these secrets exist (`sign-macos` job):

- Re-hashes and unpacks the unsigned CI ZIP, then runs
  `packages/desktop/apps/desktop/scripts/package-macos.sh` with
  `UMBA_MAC_REQUIRE_SIGNED=1`, `UMBA_MAC_NOTARIZE=1`, `UMBA_CODESIGN_KEYCHAIN=build.keychain`.
- `macos-signing.sh sign-app` signs all Mach-O files and nested bundles inside-out with hardened
  runtime (`--options runtime --timestamp`) and entitlements from
  `.github/release/entitlements`; `notarize` submits the app and DMG to Apple, waits up to 45
  minutes, staples, and validates; `package-macos.sh` signs the DMG and re-verifies with
  `codesign`, `xcrun stapler validate`, and `spctl --assess`.
- The workflow independently verifies DMG/ZIP checksums, `codesign` authority/`runtime` flags,
  writes `MACOS_SIGNED.txt`, uploads signed artifacts, and deletes `build.keychain` in an
  `always()` step.
- The job **fails closed** before touching artifacts if any of the four secrets is missing, and
  macOS packaging fails closed if no valid identity or notarization is available.

Known untested caveat to verify on the first signed run: `sign-macos` uses a single
`runs-on: macos-15` runner for both the `arm64` and `x64` matrix entries, while the unsigned x64 app
is built on `macos-15-intel`. `package-macos.sh` executes the unpacked app binary with `--version`
before packaging; if Rosetta 2 is unavailable on the ARM signing runner, the x64 signing job can
fail at that smoke check. If so, give the signing matrix an explicit runner include
(`arm64 → macos-15`, `x64 → macos-15-intel`) and re-validate. This has not been changed because
it cannot be exercised without real credentials.

### 3.2 Ed25519 update manifest signing and update feed

Owner: release engineer / security owner (key custodian).

1. Generate the Ed25519 private key **outside** this repository (HSL/HSM or offline workstation),
   never commit it, and back it up encrypted in a secret manager:

   ```bash
   openssl genpkey -algorithm ed25519 -out umba-update-signing-key.pem
   openssl pkey -in umba-update-signing-key.pem -pubout -out umba-update-public.pem
   # Extract the raw 32-byte public key as 64 hex characters:
   openssl pkey -pubin -in umba-update-public.pem -outform DER -out umba-update-public.der
   tail -c 32 umba-update-public.der | xxd -p -c 32
   chmod 600 umba-update-signing-key.pem
   ```

2. Store the private key PEM as the `release` environment secret `UMBA_UPDATE_SIGNING_KEY`:

   ```bash
   gh secret set UMBA_UPDATE_SIGNING_KEY --env release < umba-update-signing-key.pem
   ```

3. Store the derived 64-hex public key as the build-time repository variable
   `UMBA_UPDATE_ED25519_PUBLIC_KEYS` (comma-separated if multiple keys are active during
   rotation). The updater accepts any listed key, so rotation can add a new key, ship builds, then
   retire the old key.
4. Confirm the signing/verification contract in source before provisioning the feed:
   - `scripts/sign-release-manifest.py` canonicalizes the manifest JSON excluding `signature`
     (`sort_keys=True`, compact separators), signs with Ed25519, and writes base64 `signature`.
   - `deploy/updater/release-manifest.template.json` is a single-platform manifest
     (`schema: umba-update-manifest/v1`). The current `publish` job renders and signs **only the
     macOS arm64 DMG** manifest (`platform: macos-arm64`) into `release-manifest.signed.json`.
     Multi-platform manifest generation (Windows/Linux/x64) is **not implemented** and must be
     added before auto-update can be offered on all platforms.
   - `packages/desktop/features/updater/src/config.rs` requires all of
     `UMBA_UPDATE_FEED_URL`, `UMBA_UPDATE_ED25519_PUBLIC_KEYS`, `UMBA_UPDATE_MAC_TEAM_ID`
     (macOS) / `UMBA_UPDATE_WINDOWS_PUBLISHERS` (Windows) at compile time; otherwise auto-updates
     are disabled and trust checks fail closed. Upstream `opencode.ai`/`anoma.ly` hosts are
     rejected. The production feed must use HTTPS (or an allowed service URL), and must serve a
     signed manifest plus artifacts plus signatures/sequence metadata compatible with the
     `rune-update` feed protocol.
   - `.github/workflows/deploy-release.yml` build jobs do **not** currently pass these compile-time
     variables, and no updater feed service or hosting exists. Wiring the variables into build
     jobs and standing up/signing the feed is a separate implementation task.
5. Local verification of manifest signing logic (does not require real credentials; use only the
   existing Rust tests, do not generate a production key):

   ```bash
   cd umba/tests/updater-trust && cargo test   # 5 tests: valid signature, tamper, disabled mode, downgrade/equivocation
   ```

To verify a signed manifest produced by the pipeline (after credentials exist):

```bash
python3 - <<'PY'
import base64, json, sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
manifest = json.load(open("release-manifest.signed.json"))
sig = base64.b64decode(manifest.pop("signature"))
canonical = json.dumps(manifest, sort_keys=True, separators=(",", ":")).encode()
pub = Ed25519PublicKey.from_public_bytes(bytes.fromhex("<64-hex-public-key>"))
pub.verify(sig, canonical)
print("manifest signature valid")
PY
```

### 3.3 Windows Authenticode (Azure Trusted Signing / Artifact Signing)

Current status: **NOT IMPLEMENTED** in `deploy-release.yml`. Windows artifacts are unsigned.
The repository already contains the upstream reference implementation in
`.github/workflows/release.yml` (`sign-windows*` jobs, `azure/login` +
`azure/artifact-signing-action` pinned actions, `verify-signatures-windows.sh`) and
`.github/release/sign-windows-archive.ps1` (unpack allowlist, AST/PE checks, deterministic
repack, Authenticode verification).

External prerequisites (owner: Windows/Azure account owner):

1. Azure subscription with Trusted Signing / Artifact Signing available in the target region.
2. A Trusted Signing account and an organization-validated **certificate profile** for public
   distribution (individual publisher identities may be restricted; public end-user releases need
   an eligible organization/identity).
3. An Entra ID app registration with a federated credential trusting this GitHub repository and
   the protected `release` environment, granted the Trusted Signing Certificate Profile Signer
   role. No long-lived client secret is required when using GitHub OIDC.
4. GitHub repository variables (upstream naming):
   `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`,
   `AZURE_TRUSTED_SIGNING_ENDPOINT`, `AZURE_TRUSTED_SIGNING_ACCOUNT_NAME`,
   `AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE`.
5. Determine the exact Authenticode publisher subject/CN from the certificate profile; this value
   is required for `UMBA_UPDATE_WINDOWS_PUBLISHERS` (pipe-separated CN list) when the updater feed
   is enabled.

Proposed pipeline wiring (not yet implemented or tested):

- Add a `sign-windows` job with `needs: [meta, build-windows]`, gated like `sign-macos` on tags /
  `sign` dispatch, running on `windows-2025` in `environment: release`, with
  `permissions: { contents: read, id-token: write }`, `timeout-minutes`, and no secrets exposed to
  `build-windows`.
- Download `umba-windows-x64`, unpack the staged desktop directory (preserving the
  allowlist/reparse-point checks from `sign-windows-archive.ps1`), run `azure/login` with the
  variables above, sign all PE files (`opencode-desktop.exe`, `opencode-desktop.dll`, bundled
  helpers, and the setup executable after it is built) with `azure/artifact-signing-action`
  (`files-folder-filter: exe,dll`, credential exclusions as upstream), verify with
  `Get-AuthenticodeSignature` (`Status -eq 'Valid'`) / `verify-signatures-windows.sh`, then
  repack `setup.exe`, `.zip`, and `.tar.zst` deterministically and upload signed artifacts plus a
  `WINDOWS_SIGNED.txt` marker.
- Extend `checksums` to overlay signed Windows artifacts and extend the `publish` gate so
  production draft publication requires **both** `MACOS_SIGNED.txt` and `WINDOWS_SIGNED.txt`
  (or an explicit `publish_unsigned` flag for clearly labelled test drafts); add an
  Ed25519-signed Windows manifest entry. Currently the publish gate only requires signed macOS
  artifacts and the manifest only covers macOS arm64.
- Update `docs/RELEASE_PROCESS.md` and the workflow header comment once wired and verified.

Validation after provisioning: run a tag/dispatch signing pass, verify the downloaded setup/zip/
tar.zst PE files locally with PowerShell `Get-AuthenticodeSignature` or Windows SDK
`signtool verify /pa /all <file>` (on a Windows host), confirm publisher matches
`UMBA_UPDATE_WINDOWS_PUBLISHERS`, and check `SHA256SUMS`.

### 3.4 Linux integrity and existing gaps

- Linux artifacts (AppImage, deb, rpm, tar.zst) are **not code-signed**; integrity relies on
  `SHA256SUMS`, the signed release manifest (when implemented for Linux), and release channel
  controls. GPG signing of packages/repository metadata is not implemented. Operators that require
  signed Linux packages must add repository/package signing separately.
- All CI builds produced to date (runs `50660799529`, `50671327057`, `50728204710`) used
  `sign=false` and are **unsigned development builds**; they must not be presented as production
  releases.

## 4. Release dispatch matrix and dry-run validation

| Goal | Dispatch inputs | Expected behavior | Status |
| --- | --- | --- | --- |
| Build/test only (no signing) | `version=… channel=dev publish=false publish_unsigned=false sign=false` | All build jobs run without secrets; `sign-macos` and `publish` skipped; checksums job runs only when all builds succeed | Verified by CI runs on `production-hardening` (see `PRODUCTION_READINESS_REPORT.md`) |
| Signing dry-run (requires secrets + protected env) | `sign=true publish=false` | `sign-macos` pauses for `release` environment approval; fails closed if any Apple secret missing; produces `umba-macos-signed-*` and `MACOS_SIGNED.txt`; no GitHub release | Not executed — credentials/environment absent |
| Draft release (requires secrets + protected env) | `sign=true publish=true` (or tag push `v*`) | `publish` pauses for `release` approval; requires `UMBA_UPDATE_SIGNING_KEY` and signed macOS marker/`publish_unsigned=true`; creates **draft** release only, never auto-publishes | Not executed |
| Unsigned test draft | `publish=true publish_unsigned=true sign=false` (requires `UMBA_UPDATE_SIGNING_KEY` still) | Creates a clearly labelled unsigned draft; must never be promoted to production | Not executed |

Manual validation checklist after any signing run:

1. Approve `sign-macos` in the Actions UI only after confirming the workflow run is for the
   intended tag/commit and the build jobs completed.
2. Download `umba-release-artifacts` and verify `SHA256SUMS` (`shasum -a 256 -c SHA256SUMS` on
   macOS/Linux).
3. macOS: `codesign --verify --deep --strict --verbose=2 <App>`; `codesign --display --verbose=4
   <App>` shows `Authority=Developer ID Application…` and `flags=…runtime`; `xcrun stapler
   validate <App|DMG>`; `spctl --assess --type execute/install` (DMG) or `spctl -a -vv <App>`;
   confirm `MACOS_SIGNED.txt` records `codesign=Developer ID Application`, `hardened_runtime=true`,
   `notarized=true`.
4. Manifest: verify Ed25519 signature (snippet in §3.2) and confirm artifact SHA-256/size match
   the manifest; run the downloaded macOS app from the DMG/ZIP on a clean supported OS.
5. Windows (after implemented): Authenticode status `Valid` on setup.exe, desktop exe/dll,
   helpers; publisher matches policy; ZIP/tar.zst contain the signed binaries; SmartScreen
   behavior observed on a clean Windows VM.
6. Release: confirm the GitHub release is a **draft**, assets/checksums/signature are attached,
   notes state the channel/version, and promotion to published is a separate human action.

## 5. Failure modes and remediation

| Failure | Cause | Action |
| --- | --- | --- |
| `Missing required release secret: …` | Environment secret not set on `release`, or job not approved/using wrong environment | Set environment secret on `release`; verify environment config; re-dispatch |
| `No Developer ID Application identity found in imported certificate` | Wrong certificate type (Development/Apple Distribution), wrong export, or non-empty passphrase | Re-export Developer ID Application cert+key with empty passphrase; verify identity locally |
| Notarization rejected / invalid | Bad API key, key not permitted to notarize, hardened runtime/signature issue, network/Apple outage | Check `xcrun notarytool history`; inspect `notarytool log`; fix signing/entitlement or key role |
| `UMBA_UPDATE_SIGNING_KEY secret is required` | Secret absent when `publish` approved | Provision Ed25519 key in `release` environment |
| `error: private key is not an Ed25519 key` | Wrong PEM type | Generate/export Ed25519 PKCS#8 PEM; rotate secret |
| `Draft publication requires the signed/notarized macOS artifacts` | `publish=true` without `sign=true`/tag signing and without `publish_unsigned=true` | Use `sign=true` for production draft; `publish_unsigned=true` only for labelled test drafts |
| Windows job timeout / packaging failure | Build/packaging fault | Inspect the split `Build Windows desktop stage`, `Create Windows archives`, and `Build Windows setup` steps and their logs; jobs have explicit `timeout-minutes` |
| Updater disabled after release | `UMBA_UPDATE_FEED_URL`/public keys/OS identity not compiled in | Wire compile-time variables into build jobs and operate a signed feed (not yet implemented) |

## 6. What OpenCode can and cannot complete

- **Completed without credentials:** hardened release pipeline structure, fail-closed macOS
  signing/notarization scripts, Ed25519 manifest signing script + tests, protected environment
  requirement in workflow, this provisioning/validation runbook, and Windows packaging split with
  job timeouts.
- **Blocked on humans/accounts:** creating the protected `release` environment and reviewers,
  Apple Developer Program certificate/notary API key, Azure Trusted Signing account/profile and
  OIDC federation, Ed25519 key custody, repository secrets/variables, and approvals to run
  signing/publishing.
- **Not implemented yet (proposed, needs implementation + credentials to verify):** Windows
  Authenticode job in `deploy-release.yml`, multi-platform signed update manifests, passing
  update feed/OS identity compile-time variables in build jobs, updater feed service, Linux
  package signing, `sign-macos` per-arch runner selection (only if the first signed x64 run hits
  Rosetta unavailability).
