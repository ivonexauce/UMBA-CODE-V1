# UMBA CODE V1 — Production Readiness Report (Phase 2/3 Release Hardening)

**Date:** 2026-12-21
**Worktree / branch:** `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` (`production-hardening`)
**Verified code / pipeline commit:** `e4129b54e33552ca9dbe2a8b46b8fb7db494c0a0`
(`fix(release): isolate Windows packaging and add job timeouts`)
**CI run:** `50728204710` (`deploy-release.yml`, `workflow_dispatch`, version `0.0.0-dev`, channel `dev`, `publish=false`, `publish_unsigned=false`, `sign=false`)
**CI URL:** https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/50728204710

> **Decision: NO-GO for public production release.** All five platform build jobs and the
> checksums job pass, and the Windows packaging hang is fixed and verified. However, CI artifacts
> are **unsigned development builds** (`sign=false`; `sign-macos` and `publish` skipped), the
> protected `release` environment and signing credentials do not exist, no production
> BackAI/gateway/TLS deployment or backup drill has run, and independent penetration testing is
> **NOT IMPLEMENTED**. This report distinguishes verified work from blocked/proposed work.

## 1. Branch topology preserved

| Line | Location | Branch / commit | State |
| --- | --- | --- | --- |
| Production hardening | `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` | `production-hardening` @ `e4129b54e3` | Verified CI/runbooks; documentation set committed after CI verification |
| Website candidate | `/Users/umbaconsultingengineers/UMBA-CODE-V1-website` | `website-release-phase2` @ `7cad05dc6f` | Clean, local only; 1 commit ahead of live `b9e9eb7816`; not pushed |
| Main checkout | `/Users/umbaconsultingengineers/UMBA-CODE-V1` | `phase4-chrome-extension` @ `f9ce7de3cc` | Existing uncommitted Phase 4 browser-extension work untouched |
| Default branch | `origin/main` | `78bd910eb3` | Untouched; repository remains public; no branch deleted, no PR merged |

The pinned `.umba` symlink/content (`eca3e4f3824f9ebc25d1c0897a8550ff4fe10503`) remained
untracked and was never staged. No repository visibility, secret, environment, or branch
protection setting was changed. No fake credentials, private keys, or certificates were
generated or committed.

## 2. CI history and resolved Windows packaging failure

### 2.1 Runs

| Run | Commit | Conclusion | Notes |
| --- | --- | --- | --- |
| [`50660799529`](https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/50660799529) | `1a8d2f02c0` | `cancelled` | Windows build hung after thin-loader build in the old one-step packaging script; run cancelled |
| [`50671327057`](https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/50671327057) | `ea99062e7b` | `cancelled` | Validate, macOS arm64/x64, and Linux x64/arm64 succeeded; Windows job `156475563373` hung and was cancelled; `sign` skipped |
| [`50728204710`](https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/50728204710) | `e4129b54e3` | **`success`** | Created `2026-12-21T04:27:32Z`; completed `2026-12-21T05:09:59Z`; all build/checksum jobs succeeded; `sign-macos` and `publish` correctly skipped |

The old Windows hang was traced to the one-step `package.ps1` running an unbounded `--version`
smoke check after the thin-loader build. Fix `e4129b54e3` moved `build-windows` to `windows-2025`,
added explicit job timeouts to all jobs, split packaging into `-StageOnly`, standalone archive
creation (`ZipFile` + `tar.exe --zstd`), and `-Payload` setup build, and bounded the staging
`--version` smoke check to 120 seconds. No unnecessary duplicate run was dispatched.

### 2.2 Run `50728204710` job evidence

| Job | Result | Started (UTC) | Completed (UTC) |
| --- | --- | --- | --- |
| `resolve version and channel` | success | 04:27:35 | 04:27:38 |
| `validate (tests + guardrails)` | success | 04:27:35 | 04:28:45 |
| `build Linux (arm64)` | success | 04:27:42 | 04:38:33 |
| `build Linux (x64)` | success | 04:27:40 | 04:46:30 |
| `build macOS (arm64)` | success | 04:27:40 | 04:47:00 |
| `build Windows (x64)` | success | 04:27:41 | 04:57:20 |
| `build macOS (x64)` | success | 04:27:42 | 05:08:55 |
| `collect artifacts and checksums` | success | 05:08:57 | 05:09:58 |
| `sign and notarize macOS` | skipped (`sign=false`) | — | — |
| `sign and publish draft release (approval required)` | skipped (`publish=false`) | — | — |

Windows staged packaging completed in under two minutes for the staged/setup phases and passed
the bounded `--version` smoke check. Artifact `umba-windows-x64` ID `17409060744` uploaded with
final size 274,110,962 bytes; `umba-release-artifacts` ID `17409690483` contains the combined
`SHA256SUMS` bundle.

## 3. Artifact evidence and signing status

### 3.1 CI `SHA256SUMS` (run `50728204710`)

All artifacts below are **unsigned/ad-hoc development builds** from commit `e4129b54e3`.
The full `umba-release-artifacts` bundle (`1,207,318,083` bytes final artifact size; 1.1 GiB
extracted) was downloaded to
`/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/ci-50728204710/umba-release-artifacts/`
and every file passed `shasum -a 256 -c SHA256SUMS`.

| Platform | File | SHA-256 |
| --- | --- | --- |
| macOS arm64 | `UMBA-CODE-0.0.0-dev-macos-arm64.dmg` | `090138863c7ba2f2657bf6b155ce5557a45f5dcc39f48025909c5d8987bd5bf1` |
| macOS arm64 | `UMBA-CODE-0.0.0-dev-macos-arm64.zip` | `11931526332fb65994834d73d836bca2bf2493eb0588ba19021b287aa995d0ed` |
| macOS arm64 | `UMBA-CODE-0.0.0-dev-macos-arm64.sha256` | `050e976242ce30583261a381e88a1f8413b1a9edced2fb1a935e3f344593a398` |
| macOS x64 | `UMBA-CODE-0.0.0-dev-macos-x64.dmg` | `9b6e3863a88225e57c881988cb1823ffc980032bd1286afe9fcff51d971e0044` |
| macOS x64 | `UMBA-CODE-0.0.0-dev-macos-x64.zip` | `40996eb6ff20b284c2b09ef6aaa3cb64939cc4ebdc059404afaea2a6aeb7fbf2` |
| macOS x64 | `UMBA-CODE-0.0.0-dev-macos-x64.sha256` | `8311c5292f0b6d95e82a324e714c18893dc11ae5b8cdcbbf22ad419d2307c5c8` |
| Linux arm64 | `UMBA-CODE-Rune-0.0.0-dev-linux-arm64.AppImage` | `b8eda4c15b3e07d07497c914c18b031137bde67af7aaecca79c7c06ddb44a784` |
| Linux arm64 | `UMBA-CODE-Rune-0.0.0-dev-linux-arm64.deb` | `c1b777539e1bfde7016319c38e1d1351c659c58eb310314e478cc369c45a4498` |
| Linux arm64 | `UMBA-CODE-Rune-0.0.0-dev-linux-arm64.rpm` | `0bce9380f4375452ceef1466f782ab6737a3e54a3b742ef6ab81785cd7492c28` |
| Linux arm64 | `UMBA-CODE-Rune-0.0.0-dev-linux-arm64.tar.zst` | `cbab5237abdccb787a35136e2dbaf590467be36760a9c8049f6bb6a946c06b8d` |
| Linux x64 | `UMBA-CODE-Rune-0.0.0-dev-linux-x64.AppImage` | `15e558b6d034eb476c2d88049f076ff087f590181302ff8f8aaa1fda01a74e99` |
| Linux x64 | `UMBA-CODE-Rune-0.0.0-dev-linux-x64.deb` | `e33405295fdd84508ca3f804d8947b15888e43815f8e18654b7188983c465108` |
| Linux x64 | `UMBA-CODE-Rune-0.0.0-dev-linux-x64.rpm` | `06099cf2c2ebf13dbf58e92d576421405842b53e623638d906aa507838c59819` |
| Linux x64 | `UMBA-CODE-Rune-0.0.0-dev-linux-x64.tar.zst` | `1efe072965528a3336633def939b75e2921e254b77548f41e71d47c6242a648d` |
| Windows x64 | `UMBA-CODE-Rune-0.0.0-dev-windows-x64-setup.exe` | `95573a8513e81eaef38f584d53f099506f50fd1703a1c714f4d67cba6cff7358` |
| Windows x64 | `UMBA-CODE-Rune-0.0.0-dev-windows-x64.tar.zst` | `71f5b29204465c6a383f90da0f846be3af7e177cf87a4028c101002a0c4a576c` |
| Windows x64 | `UMBA-CODE-Rune-0.0.0-dev-windows-x64.zip` | `7a678392c436fb7ac36234f9f8f4481d522c0e8286731784bc3c009f51ce09e4` |

### 3.2 Downloaded Windows artifact inspection (verified)

Artifact `umba-windows-x64` was downloaded to
`/Users/umbaconsultingengineers/UMBA-CODE-V1-release-artifacts/ci-50728204710/umba-windows-x64/`:

| File | Size (bytes) | Inspection |
| --- | --- | --- |
| `UMBA-CODE-Rune-0.0.0-dev-windows-x64-setup.exe` | 83,405,824 | PE32+ x86-64 GUI subsystem; **certificate table size 0 (unsigned)**; UTF-16 metadata `ProductName=UMBA CODE Dev`, `CompanyName=UMBA CODE Dev Setup`, `FileVersion/ProductVersion=0.0.0-dev`; embeds the standalone `tar.zst` payload byte-for-byte (offset 783,618; SHA-256 `71f5b292…a576c`) |
| `UMBA-CODE-Rune-0.0.0-dev-windows-x64.zip` | 110,123,378 | 129 files; contains `opencode-desktop.exe` (296,960 B, SHA-256 `96b12ee3…0b7ed`), `opencode-desktop.dll` (209,480,192 B, SHA-256 `8f090d3d…a50f0`), notification icon, `LICENSE`, `THIRD_PARTY_NOTICES.md`, and full `i18n/` catalog/spans set |
| `UMBA-CODE-Rune-0.0.0-dev-windows-x64.tar.zst` | 82,381,010 | 130 entries (includes `i18n/` directory entry); all file contents SHA-256-identical to the ZIP |

The PE certificate table is absent from `opencode-desktop.exe`, `opencode-desktop.dll`, and the
setup executable, confirming the artifact is **not Authenticode signed**. The setup's embedded
payload was verified identical to the standalone `tar.zst`, and ZIP/tar file hashes are identical.
The artifact was not executed interactively on a Windows host; the bounded `--version` smoke check
ran during the Windows CI build.

### 3.3 Downloaded macOS/Linux artifact inspection (verified)

- Full bundle checksums: all 17 files in `SHA256SUMS` passed `shasum -a 256 -c`; both macOS
  `.sha256` sidecars (each lists DMG + ZIP) passed; `hdiutil verify` reported both macOS DMGs
  valid; ZIP files contain `UMBA CODE Dev.app` (209 entries each); Linux `tar.zst` archives contain
  40 entries; `.deb` files have `debian-binary`, `control.tar.xz`, `data.tar.xz` members; AppImages
  are static-pie ELF 64-bit executables for x86-64 and ARM64; RPMs are RPM v3 packages.
- Extracted macOS arm64 and x64 apps: `codesign -dv` reports `Identifier=ai.opencode.desktop.dev`,
  `Signature=adhoc`, `TeamIdentifier=not set`; `codesign --verify --deep --strict` succeeds for the
  ad-hoc bundle, but `xcrun stapler validate` reports no stapled ticket and `spctl --assess`
  reports **rejected**. These are development artifacts, **not Developer ID signed or notarized**.
- Linux artifacts have no package/code signature; no signing tool was run on them.
- Signing and provisioning status is summarized in §3.4; requirements and validation commands are
  in [`RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`](RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md).

### 3.4 Signing and update trust status

| Area | Verified state | Blocking status |
| --- | --- | --- |
| macOS Developer ID signing + notarization | `sign-macos` exists, fails closed without secrets, and is wired into protected `release` environment; skipped in all runs (`sign=false`) | **BLOCKED** — no protected environment, no Developer ID certificate/notary secrets, no keychain identities (0) |
| Windows Authenticode signing | No signing job in `deploy-release.yml`; Windows PE files have no certificate table | **NOT IMPLEMENTED** — Azure Trusted Signing account/profile, OIDC app registration, `AZURE_*` vars, `id-token: write` job wiring, validation needed |
| Linux package signing | AppImage/deb/rpm/tar.zst are unsigned; integrity relies on checksums (and future signed manifest) | **NOT IMPLEMENTED** — no GPG/repository/package signing |
| Ed25519 update manifest signing | `scripts/sign-release-manifest.py` + template + update-trust crate tests exist; `publish` gate requires key/signed macOS marker; template covers only `macos-arm64` | **PARTIAL / BLOCKED** — no `UMBA_UPDATE_SIGNING_KEY`, no feed URL/public keys/OS identity compile-time vars, no multi-platform manifest, updater disabled by default |
| Draft release publication | `publish` job exists and is gated on protected `release` environment + key + signed macOS marker; skipped (`publish=false`) | **NOT EXECUTED / BLOCKED** — requires human approval and signing prerequisites |

Exact provisioning, validation, failure-mode and rollback details for every signing type:
[`RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`](RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md).
The current repository state verified via read-only GitHub API: 0 environments, 0 repository
secrets, 0 repository variables, `main` unprotected (HTTP 404), `actions` enabled with
`allowed_actions=all`, `sha_pinning_required=false`, public repository. Local keychain has 0
valid codesigning identities. No credentials were generated to change that state.

## 4. Verification executed

| Check | Command / target | Result |
| --- | --- | --- |
| CI validate — UMBA + gateway + plugin + release tests | `cd umba && bun test` (run `50728204710`) | **PASS** — 162 pass, 0 fail, 2012 `expect()` calls across 14 files |
| CI validate — desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` (run `50728204710`) | **PASS** — 14/14 passed (41.5 s) |
| Local desktop release/branding/deploy tests | `cd umba && bun test tests/desktop-release-pipeline.test.ts tests/desktop-branding.test.ts tests/desktop-deploy-phase3.test.ts` | **PASS** — 21 pass, 0 fail, 618 `expect()` calls across 3 files (pipeline + branding 17, deploy-phase3 4) |
| Core permission/shell regression tests | `cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts` | **PASS** — 280 pass, 7 skip, 0 fail |
| Updater trust crate | `cd umba/tests/updater-trust && cargo test` | **PASS** — 5 tests (signature/tamper, disabled mode, monotonic downgrade/equivocation) |
| Gateway lint | `cd umba/gateway && bunx oxlint src test` | **PASS** — clean |
| Release workflow YAML | PyYAML parse of `.github/workflows/deploy-release.yml` | **PASS** — 8 jobs, explicit timeouts present |
| Packaging/signing shell syntax | `bash -n` on `package-macos.sh`, `macos-signing.sh` | **PASS** |
| Windows artifact structure/PE inspection | Python ZIP/tar/PE parsing + SHA-256 comparison | **PASS** — unsigned PE, identical payload, embedded tar matches standalone |
| Full CI artifact bundle download | `gh run download 50728204710 -n umba-release-artifacts` + `shasum -a 256 -c SHA256SUMS` | **PASS** — all 17 files verified; `hdiutil verify` both DMGs valid; macOS apps ad-hoc/no ticket/rejected by `spctl`; Linux/Windows formats verified |
| CI `SHA256SUMS` capture | `collect artifacts and checksums` job log | **PASS** — 17 candidate/checksum files hashed |
| Website unit/integration tests | `cd services/website && bun test` on `7cad05dc6f` | **PASS** — 66 pass, 0 fail, 2193 `expect()` calls across 6 files |
| Website typecheck | `cd services/website && bun run typecheck` | **PASS** — clean, 42 files |
| Website production build | `cd services/website && bun run build` | **PASS** — 41 routes + `404.html`, 42 HTML files; worktree clean; CSP hash unchanged |
| Website browser tests | `cd services/website && bun run test:browser` | **PASS** — mobile 375×812, tablet 768×1024, desktop 1280×800; 12 regenerated evidence PNGs reverted to keep worktree clean |
| Website comparison diff checks | `git diff --stat/name-status b9e9eb7816..7cad05dc6f` | **PASS** — 1 commit, 111 files, 442 insertions / 254 deletions |
| Git/worktree safety | `git status --short`, `git diff --check` | **PASS** — `.umba` untracked, never staged; candidate website clean local |
| Local full-stack deployment | Docker CLI/daemon, Postgres, `pwsh` on this host | **BLOCKED** — not available; deployment runbook is source-derived and **NOT EXECUTED** |

The historical Phase 2 local log remains at
`docs/evidence/production-hardening/phase2-local-checks.log`; current CI and artifact evidence is
recorded above and in `docs/evidence/production-hardening/release-readiness-2026-12-21.log`.

## 5. Consolidated production-readiness matrix

Status vocabulary: **PASS** = verified complete; **PARTIAL** = implementation/verification exists
but required production step/test remains; **BLOCKED** = cannot proceed without listed external
dependency; **NOT IMPLEMENTED** = required capability/control absent.

| Requirement | Status | Verified completion | Remaining gap / responsible party / credentials or approval | Can OpenCode complete? | Next concrete action |
| --- | --- | --- | --- | --- | --- |
| Cross-platform desktop builds (macOS arm64/x64, Linux x64/arm64, Windows x64) | **PASS** | Run `50728204710` all 5 build jobs + checksums success; artifacts from source | None for build coverage; code/pipeline commit `e4129b54e3` | Yes for build/CI code | Keep release workflow green after merge to `main` per branch process |
| Windows packaging reliability | **PASS** | Old hang reproduced/cancelled; split stage/archive/setup + bounded smoke fixed in `e4129b54e3`; run success | None observed | Yes | Preserve timeout/staged steps in future workflow edits |
| Artifact download/integrity inspection | **PASS** | Windows artifact downloaded/inspected; PE unsigned verified; embedded tar/zip equivalence verified; CI `SHA256SUMS` captured | Authenticity still requires signing (below); release uploader should re-verify checksums | Yes | Re-run `shasum -a 256 -c SHA256SUMS` on artifacts before distribution |
| Protected `release` GitHub environment | **BLOCKED** | Runbook specifies required reviewers, branch/tag policy, environment secrets, permissions; current repo has 0 environments/secrets/variables | Repository admin must create environment, choose ≥2 reviewers, allow `v*` tags/main after merge, store secrets; human approval | No (reviewers/credentials/approval are human) | Admin creates protected environment and stores environment secrets in `release`; verify via `gh api` |
| macOS Developer ID signing + notarization | **BLOCKED** | Fail-closed `sign-macos` job and scripts implemented; local/CI builds currently ad-hoc/unsigned; keychain 0 identities | Apple Developer Program owner supplies Developer ID Application PKCS#12 (base64, empty passphrase), App Store Connect API key `.p8`, key ID, issuer ID; requires protected environment approval | No (account credentials, certificate generation, approval); yes later to validate/run job | Provision Apple creds into `release`, dispatch `sign=true publish=false`, verify codesign/stapler/spctl and `MACOS_SIGNED.txt`; check x64 Rosetta caveat |
| Windows Authenticode signing | **NOT IMPLEMENTED** | Exact upstream references/requirements audited; current CI Windows PE files have certificate table size 0 | Azure account owner must provide Trusted Signing/Artifact Signing account, certificate profile, Entra OIDC federation, `AZURE_*` variables; release engineer must wire `sign-windows` job + validation | Cannot verify/provision externally; implementation/wiring is possible without creds but was not added/validated in this pass | Provision Azure prerequisites; implement proposed `sign-windows` job (OIDC `id-token: write`, pinned actions), verify `Get-AuthenticodeSignature`/publisher CN, gate publish on `WINDOWS_SIGNED.txt` |
| Ed25519 update manifest signing + update feed | **PARTIAL / BLOCKED** | Signing script, manifest template, updater-trust 5 tests, fail-closed updater config, publish gate exist; only `macos-arm64` manifest template; no key/feed/public keys | Security/release owner must generate Ed25519 key offline, store `UMBA_UPDATE_SIGNING_KEY` in `release`, publish public keys/feed URL/OS identity variables; build jobs do not pass compile-time env; multi-platform manifest + HTTPS signed feed not implemented | Yes for code wiring/manifest generation/feed tests without real key; No for key custody/production feed approval | Generate/store Ed25519 key off-repo, wire public keys/feed vars into CI, add multi-platform manifests + feed service, validate updater end-to-end |
| Draft release publication | **BLOCKED / NOT EXECUTED** | `publish` job exists, requires protected `release` approval + signing key + signed macOS marker (or explicit `publish_unsigned`); skipped in run `50728204710` | Repo admin/release manager provide environment approval, signing key, GitHub `contents: write` job permission; signed artifacts must exist | No (approval/publishing) | After signing dry-run, dispatch controlled `publish=true` (or tag) draft, verify draft-only assets/checksums/signature, promote only by separate human decision |
| Linux artifact signing | **NOT IMPLEMENTED** | Unsigned AppImage/deb/rpm/tar.zst verified via checksums; runbook documents limitation | Release/security owner must choose and operate GPG/package/repository signing or explicitly accept checksum+manifest model | Yes to implement/test signing code; No to key custody/policy approval | Decide Linux trust policy; implement package/repo signing or document accepted residual risk before public distribution |
| Production BackAI + UMBA Gateway deployment (HTTPS origin, Postgres, auth, gateway config, rate limits, audit, health, secrets) | **BLOCKED** | Source-grounded deployment runbook created (`PRODUCTION_DEPLOYMENT_RUNBOOK.md`); Compose/prod config, single-instance constraints, immutable env requirements, backup/restore CLI verified in source; no Docker daemon/Postgres locally | Infrastructure owner: Linux Docker host, public DNS + TLS reverse proxy, managed/rotated Postgres credentials, real LLM endpoint/token, Stripe keys, `UMBA_PROVIDER_ENCRYPTION_KEY` + secret store, monitoring/backup storage; remove pinned compose hardcoded `afstack`/`afstack` and loopback trusted origins. Pinned BackAI stack uses **Postgres only (no Redis service/config)**; no URL/secret invented | No for infrastructure/credentials/approval; Yes to validate config/tests if host access supplied | Provision host/DNS/TLS/secret manager; override dev Postgres creds and localhost trusted origins; build Linux engine; follow runbook steps 1–6; run health/readiness/rate-limit/audit/backup-verify/restore-drill checks |
| Production auth compatibility and desktop handoff | **PARTIAL** | PKCE/state/one-time-code/token hashing/refresh rotation/cookie encryption/plugin fail-closed covered by local/CI tests; live production endpoint absent | Platform/auth owner needs real deployment + provider/Stripe credentials; OAuth/social, OIDC/SAML SSO, 2FA/MFA, email verification, password reset, real browser handoff not tested end-to-end | Yes for automated tests/fixes; No for live credentialed flows | Deploy staging/prod stack, run real browser+desktop handoff, SSO/MFA/password flows, Stripe entitlement checks, capture evidence |
| Gateway abuse/audit/observability controls | **PARTIAL** | Rate limits, audit log, `/healthz`/`/readyz`/`/metrics`, usage ledger, backup/restore implementation tested in `umba` (162 tests) and review docs | No production monitoring/alert shipping, WAF/edge rate limiting, backup off-host drill, or live deployment; process-local limiters/single instance; `UMBA_TRUST_PROXY` design must be enforced at proxy | Yes for code/tests/runbook; No for infra deployment/secrets | Deploy behind TLS proxy per runbook, block public `/metrics`, wire alerts/backups, execute restore drill and record results |
| Workspace isolation | **PARTIAL** | Linux root containers use per-workspace unprivileged UID + 0700 dirs; read-only rootfs/caps/no Docker socket verified in Compose/tests; non-Linux shares UID; no Compose CPU/mem/PID limits | Security/infra owner must accept or harden; engine-level symlink escape untested; container escape/penetration test absent | Partially (code/tests) but not independent validation | Include symlink/escape/resource-limit tests in external pentest; consider resource limits before production |
| Independent penetration test | **NOT IMPLEMENTED** | `PENTEST_SCOPE.md` ready with scope, rules, required staging environment, evidence inventory; no independent testing performed or commissioned | External qualified security firm + written authorization + staging environment/accounts/credentials from infra/platform owner; findings remediation + retest | No (OpenCode is not independent; cannot commission/attest) | Provision staging per `PENTEST_SCOPE.md`; commission external test; fix findings; publish retest evidence before any production-readiness claim |
| Internal security reassessment / documentation consistency | **PASS** | `SECURITY_REASSESSMENT.md`, `SECURITY.md`, `PENTEST_SCOPE.md`, this report reviewed; all state independent pentest **NOT IMPLEMENTED**; signing/deployment runbooks linked | Keep updated as deployment/signing changes occur; internal assessment is not a substitute for external test | Yes | Re-review docs after each release-blocker closure |
| Website release comparison + local acceptance (candidate vs live) | **PASS** | `WEBSITE_RELEASE_COMPARISON.md`: candidate `7cad05dc6f` vs live `b9e9eb7816` (1 commit, 111 files, 442+/254-); tests 66 pass, typecheck 42 files, build 42 HTML, browser 3 viewports pass; worktree clean; no regressions identified | None for comparison/local verification | Yes | Review comparison before authorizing any website deployment |
| Website live deployment | **BLOCKED** | Candidate changes remain local on `website-release-phase2`; live branch/site stays `b9e9eb7816`; Hostinger auto-deploy on push requires authorization; rollback steps documented | Website owner approval to push/merge `7cad05dc6f` onto `feature/umba-code-website`; live `UMBA_GATEWAY_ORIGIN` remains unset (`/api/*` returns `503 GATEWAY_NOT_CONFIGURED`) until production gateway exists | No without explicit deployment authorization; Yes to execute after approval | Obtain approval; push/merge candidate (commit includes rebuilt `dist/`), confirm Hostinger Completed/Current, run live route/header/CSP checks; rollback via Hostinger UI or revert per comparison §6 |
| Repository/secrets hygiene and branch safety | **PASS** | `main` @ `78bd910eb3` untouched; Phase 4 work and website worktree untouched; `.umba` untracked never staged; no visibility change/branch deletion/PR merge; no secrets/private keys committed | Continue requiring explicit approval for pushes/deployments and secret handling | Yes | Keep `.umba` untracked; stage only explicit docs paths; require human review for credential provisioning |

## 6. Release-blocking security items

1. **Independent penetration test NOT IMPLEMENTED** — scope/evidence package ready in
   [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md). Do not claim independent security testing until a
   qualified external tester executes it and findings are remediated/retested.
2. **No production signing credentials/trust root** — no protected `release` environment or
   reviewers, no Apple Developer ID/notary secrets, no Windows Authenticode signing implementation
   or Azure account/profile, no `UMBA_UPDATE_SIGNING_KEY`/feed keys. Every CI artifact from run
   `50728204710` is unsigned dev output.
3. **No deployed production gateway/TLS/reverse proxy** — HTTPS origin, DNS, reverse proxy,
   WAF/edge limiting, monitoring/alert shipping, off-host backups, and restore drills have not
   run on real infrastructure. Pinned BackAI Compose still contains upstream dev Postgres
   `afstack`/`afstack` credentials and localhost trusted origins that must be overridden; the
   pinned stack has no Redis service (Postgres is the datastore).
4. **Workspace isolation caveats** — engine-level symlink escape untested; non-Linux/non-root
   runs share gateway UID; no per-workspace Compose CPU/memory/PID limits.
5. **Updater/feed not production-ready** — updater disabled by default; no feed, public keys,
   compile-time OS identity vars, or multi-platform signed manifests; only macOS arm64 template.
6. **BackAI upstream maturity** — pinned commit is Beta/pre-alpha; unverified auth modes include
   OAuth/social, SSO/OIDC/SAML, 2FA/MFA, email verification, password reset, live Stripe
   entitlements, interactive OS keychain prompts, and real provider keys.

## 7. Human dependencies / authorization required

| Item | Owner | Required credential / approval |
| --- | --- | --- |
| Create protected `release` environment with required reviewers and branch/tag policy | GitHub repository administrator | Admin permission; named human reviewers; explicit approval workflow |
| Store Apple signing/notary secrets in `release` | Apple Developer Program account owner | Developer ID Application `.p12` + private key (empty passphrase, base64), App Store Connect `.p8` key, key ID, issuer ID |
| Provision Azure Trusted Signing / Artifact Signing and implement Windows signing | Windows/Azure account owner + release engineer | Azure subscription/account + certificate profile, Entra OIDC federation, `AZURE_*` repository variables, workflow `id-token: write`; human implementation approval |
| Generate/store Ed25519 update signing key and feed | Security/release owner | Offline Ed25519 PKCS#8 private key in secret manager, derived 64-hex public key, HTTPS feed service/URL, OS publisher/team identifiers |
| Merge release workflow to `main` before production tags | Repository administrator + release manager | Human PR review/merge approval; do not merge without approval |
| Deploy production BackAI/gateway + TLS/Postgres/secrets/monitoring | Infrastructure/platform/security owners | Linux Docker host, DNS/TLS certificate, managed Postgres credentials, LLM endpoint/token, Stripe keys, generated `UMBA_PROVIDER_ENCRYPTION_KEY`, secret manager, monitoring/backup storage |
| Approve protected `release` signing/publish dry-runs | Required reviewers | Manual environment approval after reviewing commit/tag/artifacts |
| Commission independent penetration test | Security owner + external firm | Signed engagement/authorization, staging environment and test accounts/credentials |
| Approve website push/deploy | Website owner | Explicit approval to push/merge `7cad05dc6f` to `feature/umba-code-website` (Hostinger auto-deploy) |

## 8. Recommendation and next actions

**Recommendation: NO-GO for public production release.** The pre-production engineering work that
could be completed without external credentials or infrastructure is verified: CI is green for all
five platform builds, Windows packaging is fixed, artifacts/checksums are captured and inspected,
security hardening tests pass, docs/runbooks are ready, and the website candidate is compared and
locally validated without touching live deployment.

Ordered next actions:

1. Repository admin creates the protected `release` environment (≥2 reviewers, branch/tag policy)
   and stores environment secrets; verify configuration with `gh api`.
2. Apple account owner provides Developer ID and notary credentials; release engineer dispatches
   a sign-only dry-run (`sign=true publish=false`), verifies codesign/notarization/stapling and
   `MACOS_SIGNED.txt`, and resolves the x64 Rosetta runner caveat if encountered.
3. Windows/Azure owner provisions Trusted Signing; release engineer implements and validates the
   `sign-windows` job and extends publish gating to require `WINDOWS_SIGNED.txt`.
4. Security/release owner provisions the Ed25519 update key, public-key/feed configuration, and
   implements multi-platform signed manifest generation/feed; then verifies updater trust checks.
5. Infrastructure owner provisions the production/staging host, DNS/TLS reverse proxy, secrets,
   rotated Postgres credentials, real provider/Stripe credentials, monitoring and backups; execute
   [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](PRODUCTION_DEPLOYMENT_RUNBOOK.md) including a restore drill.
6. Commission independent penetration testing per [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md), remediate
   findings, and obtain retest evidence.
7. Website owner reviews [`WEBSITE_RELEASE_COMPARISON.md`](WEBSITE_RELEASE_COMPARISON.md) and
   authorizes any deployment; release manager creates a controlled draft release only after
   signing prerequisites are met, then verifies artifacts before any explicit promotion.

## 9. Related documents

- [`RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md`](RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md) — protected environment, Apple/Windows/Ed25519 signing requirements, validation and failure modes.
- [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](PRODUCTION_DEPLOYMENT_RUNBOOK.md) — production BackAI + gateway prerequisites, env reference, deployment, verification, backup/restore, operations and rollback.
- [`WEBSITE_RELEASE_COMPARISON.md`](WEBSITE_RELEASE_COMPARISON.md) — candidate vs live website diff, regression assessment, acceptance results, deployment impact, rollback.
- [`SECURITY_REASSESSMENT.md`](SECURITY_REASSESSMENT.md), [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md), [`SECURITY.md`](SECURITY.md) — internal security evidence and independent-test scope (independent test **NOT IMPLEMENTED**).
- [`RELEASE_PROCESS.md`](RELEASE_PROCESS.md) — branch/release process and documentation map.
