# UMBA CODE — Working Product Delivery Plan

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Objective:** Deliver a genuinely working UMBA CODE customer journey (website → download → install → launch → UMBA Account → real model connection → project → coding task → restart/persistence), reusing upstream OpenCode where source/licence-justified and preserving UMBA ownership of branding, identity, platform and business services.  
**Plan date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `34e4a74ab3c43a436d84d8eb666f331b2790f0c2` (committed locally; no push/merge/deploy)  
**Baseline:** `production-hardening` @ `b6769025af`; CI run `50728204710` success; website candidate `7cad05dc6f` vs live `b9e9eb7816`  
**Status:** implementation complete and committed locally; MVP credential-independent engineering verified; production release blocked on external credentials/infrastructure  

## 1. Guardrails (non-negotiable)

- Preserve `main` @ `78bd910eb3`, existing Phase 4 browser-extension work (`phase4-chrome-extension` @ `f9ce7de3cc`, uncommitted), existing website worktree (`website-release-phase2` @ `7cad05dc6f`, clean), and `.umba` symlink/content. Never stage `.umba`; never overwrite uncommitted work; never force-push/reset/clean another worktree.
- Work only in a dedicated implementation branch/worktree (`working-product-mvp`).
- No push, merge, publish, deploy, DNS/Hostinger changes, credential/key generation, or production-credential changes without explicit authorization. No secrets committed.
- Tests that need BackAI skip when the checkout is absent (`.umba/backai` is gitignored and not copied).
- Classification vocabulary: PASS / PARTIAL / BLOCKED / NOT IMPLEMENTED / NOT VERIFIED / AWAITING HUMAN APPROVAL. Do not inflate mock/unit tests into real-mode verification.

## 2. Consolidated production-readiness summary

Source of truth for the prior verified baseline: `docs/PRODUCTION_READINESS_REPORT.md` (production-hardening @ `b6769025af`, CI run `50728204710`).

### 2.1 Verified (PASS)

| Area | Verified completion | Evidence |
| --- | --- | --- |
| Cross-platform desktop builds (macOS arm64/x64, Linux x64/arm64, Windows x64) | CI run `50728204710`: all 5 build jobs + checksums success; 17 artifacts, SHA-256-verified; DMGs `hdiutil verify` valid; ZIP/tar contents SHA-256-identical; setup embeds exact tar.zst | `docs/PRODUCTION_READINESS_REPORT.md` §2–3; CI URL https://github.com/ivonexauce/UMBA-CODE-V1/actions/runs/50728204710 |
| Windows packaging reliability | Old hang reproduced/cancelled; split stage/archive/setup + bounded smoke fixed in `e4129b54e3`; run success | `docs/PRODUCTION_READINESS_REPORT.md` §2.2 |
| Artifact download/integrity inspection | Full bundle downloaded; Windows setup.exe PE inspected (cert_table_size 0, unsigned); macOS apps ad-hoc (`spctl` rejected, no stapled ticket); Linux/Windows unsigned | `docs/PRODUCTION_READINESS_REPORT.md` §3.2–3.3 |
| Gateway fixes (this branch) | 18 tests in `working-product.test.ts`; full `umba` suite **180 pass, 0 fail, 2082 expect() calls, 15 files**; `git diff --check` clean; gateway oxlint clean | `umba/gateway/test/working-product.test.ts`; `docs/evidence/mvp/gateway-tests.log` |
| MVP: CLI engine binary builds and runs (darwin-arm64) | VERIFIED | `packages/cli/dist/cli-darwin-arm64/bin/opencode` (214,750,338 bytes, Mach-O 64-bit executable arm64); `umba v0.0.0-working-product-mvp-202612210828`; "UMBA CODE command line interface" help |
| MVP: Engine API `/api/info` + `/api/session` | VERIFIED | `curl` → 200 `{"version":"...","capabilities":{"persistentPty":true}}`; `POST /api/session` → 200 with session id, projectID, tokens, location |
| MVP: Gateway runs locally (`localhost:8088`) | VERIFIED | `GET /healthz` → 200 `{"status":"ok"}`; `/readyz` → 503 degraded (BackAI unavailable, expected); `/api/umba/health` → 503 degraded (`docs/evidence/mvp/gateway-server.log`) |
| MVP: Desktop token → workspace → project → engine → session | VERIFIED | Gateway `handle()` HTTP flow with desktop `Bearer` token (no BackAI): `GET /workspaces` → 200; `POST /projects` → 201 (git init + README); `POST /sessions` → engine starts ("engine ready") |
| Website public pages + Download Centre code + candidate/live diff | 66 pass / 0 fail / 2193 expects / 6 files; typecheck clean 42 files; build 42 HTML; browser tests pass 3 viewports; `git diff b9e9eb7816..7cad05dc6f` = 1 commit, 111 files, +442/−254; all local links resolve | `docs/WEBSITE_RELEASE_COMPARISON.md`; live probes `docs/evidence/working-product/website-live-probes.log` |
| Exact-Origin CSRF, rate limiting, permission defaults, encrypted provider settings | Regression-tested in `security.test.ts`/`hardening.test.ts`/`permission.test.ts`; gateway fixes verified | `docs/API_GATEWAY.md`; `docs/SECURITY.md` |

### 2.2 Partial / not yet production-ready

| Area | Status | Gap |
| --- | --- | --- |
| Signed installers (macOS/Windows/Linux) | PARTIAL / BLOCKED | Builds verified; signing jobs exist but are skipped (`sign=false`, `publish=false`); no protected `release` environment, no Apple/Windows/Linux signing credentials; all CI artifacts unsigned dev |
| Ed25519 update manifest + feed | PARTIAL / BLOCKED | Signing script + manifest template + updater-trust tests exist; updater fails closed; no key/feed/public keys/compile-time vars; only macOS-arm64 manifest template |
| Draft release publication | BLOCKED / NOT EXECUTED | `publish` job exists, gated on protected `release` + signing key + signed macOS marker; skipped |
| Production BackAI + gateway + TLS/Postgres/secrets/monitoring/backups | BLOCKED | Source-grounded runbook exists; no Docker daemon/Postgres locally; no production host/DNS/TLS/secrets/real LLM provider keys/Stripe |
| Independent penetration test | NOT IMPLEMENTED | Scope + evidence package ready in `PENTEST_SCOPE.md`; no external tester engaged |
| Live end-to-end customer journey (install/launch/auth/real model/coding task/restart) | NOT VERIFIED | Requires production deployment + real credentials; not executable in this environment |
| Website deployment | AWAITING HUMAN APPROVAL | Candidate local only; Hostinger auto-deploys on push; `UMBA_GATEWAY_ORIGIN` unset → `/api/*` returns `503 GATEWAY_NOT_CONFIGURED` |

### 2.3 NO-GO determination

**NO-GO for public production release.** All pre-production engineering work completable without external credentials/infrastructure is verified (CI green for all five platform builds, Windows packaging fixed, artifacts/checksums captured and inspected, gateway/security tests pass, docs/runbooks ready, website candidate compared and locally validated without touching live). Production release requires external credentials, infrastructure, and approvals listed in §4 and §5.

## 3. Safe fixes completed in this branch (uncommitted)

All in `umba/gateway/src/{engine.ts,api.ts,db.ts}` + `umba/gateway/test/working-product.test.ts`; verified `180 pass / 0 fail / 2082 expects / 15 files`:

1. Credential-keyed bounded BackAI model catalog cache (sha256 of sanitized apiKey/cookie, 30s TTL, max 100 entries, `resetBackaiModelCatalogCache()`).
2. `mergeModelCatalog` precedence BackAI→extra→workspace; `normalizeExtra`.
3. `resolveModels`/`startEngine` include `config.extraModels` + workspace models.
4. `engineConfigContent` default selected only from routable models (active workspace provider IDs or `backai`); sets `model` to `${providerID}/${id}`; injects `backai/default` placeholder only when zero routable models; no fabricated fallback models in empty workspace providers.
5. `resolveModelRef` accepts active workspace providers for extra models.
6. Malformed percent-encoding in `matchRoute`/`handleUmbaApi` returns 400 `VALIDATION_FAILED` inside try.
7. `createProject` deletes inserted DB row via `deleteProject` when `createProjectDir` fails.
8. `files/write` rejects empty/root/absolute/traversal path with 400 before `ensureEngine`.
9. Recursive secret masking/preservation (`isSecretSettingKey`/`maskSecretValue`/`maskSettings`/`preserveMaskedSecrets`) handles nested objects/arrays; expanded secret-key tokens; short secrets ≤8 chars mask as `***`, longer as `***`+last4.
10. `db.ts`: added `deleteProject(workspaceId, projectId)`; parenthesized `(patch.is_active ?? existing.is_active) ? 1 : 0`.
11. **New regression tests (4)**: desktop bearer token → workspace → project → engine → session flow via gateway HTTP `handle()` without BackAI; invalid desktop bearer token rejected without cookie fallback; `resolveModels` three-group merge precedence (BackAI→extra→workspace, later groups replace duplicates); `resolveModels` throws when BackAI catalog is unavailable (route returns 502 MODELS_UNAVAILABLE).
9. Recursive secret masking/preservation (`isSecretSettingKey`/`maskSecretValue`/`maskSettings`/`preserveMaskedSecrets`) handles nested objects/arrays; expanded secret-key tokens; short secrets ≤8 chars mask as `***`, longer as `***`+last4.
10. `db.ts`: added `deleteProject(workspaceId, projectId)`; parenthesized `(patch.is_active ?? existing.is_active) ? 1 : 0`.

## 4. Next implementation tickets (no external credentials required)

| # | Ticket | Area | Classification | Depends on |
|---|--------|------|----------------|------------|
| T-1 | Commit uncommitted gateway fixes + `working-product.test.ts` + MVP docs on `working-product-mvp` (local only, no push) | Gateway | **DONE** — committed as `34e4a74ab3` | — |
| T-2 | Write/link-check the five required delivery docs (this plan + audits) | Docs | **DONE** — committed as `34e4a74ab3` | T-1 |
| T-3 | Root consolidated `THIRD_PARTY_NOTICES.md` covering JS workspace + `umba/`/`deploy/`/`docs/` | Reuse/licence | Proposed | T-2 |
| T-4 | Website doc drift fix (`WEBSITE_HOSTINGER_DEPLOYMENT.md` old JS filename + 64 tests) — only if website worktree may be edited | Website | Proposed (website worktree must stay clean unless authorized) | Website owner authorization |
| T-5 | Linux signing policy decision (GPG/package/repo signing vs documented checksum+manifest residual risk) | Release | Proposed | Security/release owner |
| T-6 | Windows `sign-windows` job wiring (OIDC `id-token: write`, pinned actions) + publish gating on `WINDOWS_SIGNED.txt` | Release | Proposed (no Azure credentials provisioned) | Azure account owner + release engineer |
| T-7 | Ed25519 multi-platform manifest generation + feed service; updater end-to-end validation | Updates | Proposed (no signing key/feed yet) | Security/release owner |

## 5. Production/signing/BackAI/pentest closure requirements (external credentials/approval/infra)

| # | Requirement | Owner | Credential / approval | Status |
|---|-------------|-------|----------------------|--------|
| C-1 | Create protected `release` GitHub environment (≥2 reviewers, `v*` tag policy) | GitHub repo administrator | Admin permission; named reviewers; explicit approval workflow | BLOCKED (0 environments/secrets/variables today) |
| C-2 | Apple Developer ID + notary credentials | Apple Developer Program owner | `APPLE_SIGNING_CERTIFICATE` (base64 PKCS#12, empty passphrase), `APPLE_NOTARY_KEY/KEY_ID/ISSUER_ID` | BLOCKED (0 local codesigning identities) |
| C-3 | macOS signing + notarization dry-run (`sign=true publish=false`) | Release engineer | `release` env secrets; verify codesign/stapler/spctl + `MACOS_SIGNED.txt` | BLOCKED on C-1/C-2 |
| C-4 | Azure Trusted Signing account + certificate profile + Entra OIDC | Windows/Azure owner | `AZURE_*` vars; workflow `id-token: write` | NOT IMPLEMENTED |
| C-5 | Ed25519 update signing key + feed + public keys + compile-time OS identity vars | Security/release owner | Offline Ed25519 PKCS#8 key; HTTPS feed service/URL | BLOCKED |
| C-6 | Draft release publication | Release manager + reviewers | Protected `release` approval + signing key + signed macOS marker | BLOCKED / NOT EXECUTED |
| C-7 | Production host + DNS/TLS reverse proxy + managed Postgres + secrets | Infrastructure/platform/security owners | Linux Docker host, DNS/TLS cert, Postgres credentials, secret store, monitoring/backup storage | BLOCKED |
| C-8 | Real LLM provider endpoint/token + Stripe keys | Platform/billing owners | `UMBA_LLM_REMOTE_URL`/`TOKEN`; Stripe keys/webhook secret | BLOCKED |
| C-9 | Independent penetration test | Security owner + external firm | Signed engagement; staging env + test accounts/credentials per `PENTEST_SCOPE.md` | NOT IMPLEMENTED |
| C-10 | Website push/deploy approval | Website owner | Push/merge `7cad05dc6f` to `feature/umba-code-website` (Hostinger auto-deploy) | AWAITING HUMAN APPROVAL |

## 6. Exit criteria for public production release

All of the following must hold (no item may be substituted by a mock or unit test):

1. CI remains green for all five platform builds on the release commit.
2. Protected `release` environment created with ≥2 reviewers and `v*` tag policy; environment secrets stored (C-1).
3. macOS Developer ID signing + notarization dry-run verified (codesign, stapler, spctl, `MACOS_SIGNED.txt`) (C-3).
4. Windows Authenticode signing implemented and verified; publisher CN confirmed (C-4/C-6).
5. Ed25519 update signing key + feed + public keys + compile-time vars provisioned; updater end-to-end validated (C-5).
6. Draft release published (or explicitly gated) only after signing prerequisites (C-6).
7. Production BackAI + gateway + TLS reverse proxy + Postgres + secrets + monitoring + backups deployed and health/readiness/rate-limit/audit/backup-verify/restore-drill checks executed (C-7).
8. Real model connection with real provider keys verified end-to-end (C-8).
9. Independent penetration test executed; Critical/High findings remediated; retest evidence attached (C-9).
10. Website deployment approved and executed (or explicitly deferred) with rollback verified (C-10).

Until all exit criteria are met, UMBA CODE status is **NO-GO for public production release**.

## 7. Commit decision (completed locally)

The changes were committed locally on `working-product-mvp` (no push/merge/deploy):

- **Commit:** `34e4a74ab3c43a436d84d8eb666f331b2790f0c2`
- **Branch:** `working-product-mvp`
- **Message:** `feat: gateway hardening fixes and working-product delivery docs`
- **11 files changed, 1536 insertions(+), 82 deletions(-)**

Committed paths:
- `M umba/gateway/src/api.ts`
- `M umba/gateway/src/db.ts`
- `M umba/gateway/src/engine.ts`
- `A umba/gateway/test/working-product.test.ts`
- `A docs/OPENCODE_REUSE_AND_LICENSE_AUDIT.md`
- `A docs/PRODUCT_GAP_AUDIT.md`
- `A docs/END_TO_END_ACCEPTANCE_MATRIX.md`
- `A docs/WEBSITE_DEPLOYMENT_APPROVAL.md`
- `A docs/WORKING_PRODUCT_DELIVERY_PLAN.md`
- `A docs/evidence/working-product/gateway-tests.log`
- `A docs/evidence/working-product/website-live-probes.log`
- `A docs/evidence/mvp/gateway-tests.log`
- `A docs/evidence/mvp/gateway-server.log`

No commit hash beyond `34e4a74ab3` can be reported until explicitly authorized for push.

## 8. Worktree/state verification (to be re-run before any commit)

| Check | Command | Expected |
| --- | --- | --- |
| Working branch/HEAD | `git rev-parse --abbrev-ref HEAD && git rev-parse HEAD` | `working-product-mvp` / `34e4a74ab3` |
| Uncommitted changes | `git status --short` | Only intended implementation/tests/docs/evidence |
| Other worktrees untouched | `git -C .../UMBA-CODE-V1 status --short` (Phase 4), `.../UMBA-CODE-V1-production` (only untracked `.umba`), `.../UMBA-CODE-V1-website` (clean @ `7cad05dc6f`) | Unchanged |
| `.umba` never staged | `git check-ignore -v umba/data/...` | Ignored; not staged |
| `main` untouched | `git rev-parse main` | `78bd910eb3` |
| Lint/type safety | `git diff --check` | Clean |

## 9. Reporting conventions

This plan distinguishes:

- **Verified completion** — real tests/CI/artifact/live evidence cited (gateway fixes 178 pass/0 fail; MVP engine binary + gateway local run + desktop-token flow verified; website 66 pass/typecheck/build/browser; CI run `50728204710` all builds; artifact integrity).
- **Proposed work** — tickets T-1..T-7, not yet done.
- **Blocked work** — items C-1..C-10 requiring external credentials, infrastructure, or human approval; and NO-GO items in `docs/PRODUCTION_READINESS_REPORT.md` §6.

No push, merge, publish, deploy, DNS/Hostinger change, credential/key generation, or production-credential change is made or authorized by this document.
