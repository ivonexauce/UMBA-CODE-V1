# UMBA CODE — Upstream OpenCode Reuse and License Audit

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Repository:** `https://github.com/ivonexauce/UMBA-CODE-V1` (public, default branch `main`)  
**Audit date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `working-product-mvp` @ `b6769025af` (uncommitted implementation + tests present)  
**Status:** **PARTIAL / VERIFIED in part** — source and licence inventory verified against checked-out source; no unclear-licence material was copied; upstream attribution preserved; unresolved items: full third-party inventory footnotes for UMBA-added packages, downstream trademark clearance, and a fresh upstream sync re-fetch.

## 1. Scope and method

This audit examines how UMBA CODE reuses upstream OpenCode (`anomalyco/opencode`), which external open-source foundations are integrated, what licences govern them, how attribution/NOTICE is handled, where trademarks and branding sit, what was modified versus added, and whether any unclear-licence material was copied. Evidence is drawn from checked-out source, git history, `LICENSE`/`NOTICE`/`package.json`/`Cargo.toml`/`Cargo.lock`, and `packages/desktop/THIRD_PARTY_NOTICES.md`. Docs alone were not relied on; source, config, tests, and build files were inspected.

Classification vocabulary used throughout: **IMPLEMENTED AND VERIFIED**, **IMPLEMENTED BUT NOT VERIFIED**, **PARTIALLY IMPLEMENTED**, **UI ONLY**, **PLACEHOLDER**, **NOT IMPLEMENTED**, **BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL**, **NOT VERIFIED**.

## 2. Upstream OpenCode identity and licence

| Field | Verified value |
| --- | --- |
| Repository | `https://github.com/anomalyco/opencode` |
| Default branch | `dev` |
| Upstream remote in repo | `upstream` = `https://github.com/anomalyco/opencode.git` |
| Upstream commit used as import HEAD | `e5d6b2769452a1043975da2828190c829e465f56` (`chore(desktop): bump rune pin to 6c45abd088 (#72280)`), 2026-12-18 |
| Upstream base commit recorded at provenance | `297acbc9a6fc51a54fa0cf38cca8b8b9f32c52ba` |
| Upstream licence | MIT; root `LICENSE` preserves upstream `Copyright (c) 2025 opencode` and adds `Copyright (c) 2026 ivonexauce (UMBA CODE)` |
| Attribution file | `NOTICE` (new UMBA file): upstream OpenCode MIT notice, BackAI Apache-2.0 external notice, artwork palette note |
| Full upstream history retained locally | Yes — `upstream-history` branch + `upstream` remote (30,000+ commits), not pushed to `origin` |
| Published `main` history | Clean single-root UMBA history authored by `ivonexauce`; upstream commits are not part of published history |
| `origin` | `https://github.com/ivonexauce/UMBA-CODE-V1.git`, default branch `main`, public, unprotected |
| `THIRD_PARTY_NOTICES.md` at root | None |

**Reuse decision:** UMBA CODE imports upstream OpenCode source as the base snapshot on a clean single-root `main`, then applies branding + additive UMBA code in place. It is **not** a fork of the engine algorithm, not a removed-feature product, and adds no agent orchestration layer. OpenCode behaviours (sessions, providers, model selection, agents, tools, terminal, file editing, projects, git, history, context, permissions, MCP, integrations, config, API/SDK, desktop/web) remain upstream.

**Sync procedure** (`docs/UPSTREAM_OPENCODE.md`): `main` and `upstream/dev` have no common ancestor, so sync is by squashed snapshot (`git merge --allow-unrelated-histories --squash upstream/dev`), keep UMBA-only files (`umba/`, `deploy/`, `docs/`, `NOTICE`), re-apply UMBA branding where upstream touched the same files, rebuild the engine, run `bun run check` + gateway tests + `e2e-gateway.sh`, then bump the pinned commit. This is a **squash-snapshot sync**, not a rebase/merge of upstream history.

**Verified gap:** the local remote ref `refs/remotes/upstream/dev` currently points to `e5d6b27694` and `upstream-history` to `0d1ffab9ac`; a fresh `git fetch upstream` to confirm the current upstream `dev` tip has not been performed in this audit (local refs exist, read-only). No upstream material was modified without attribution.

## 3. Licence and copyright inventory (verified from checked-out source)

### 3.1 UMBA root (MIT, additive UMBA code)

| File | Licence | Copyright | Notes |
| --- | --- | --- | --- |
| `LICENSE` | MIT | `Copyright (c) 2025 opencode` + `Copyright (c) 2026 ivonexauce (UMBA CODE)` | Preserves upstream MIT notice; UMBA rebrand additions attributed to UMBA Consulting Engineers |
| `NOTICE` | Attribution | UMBA CODE attribution + upstream OpenCode MIT notice + BackAI Apache-2.0 notice + artwork palette note | Not a licence grant; attribution notice only |
| `package.json` | MIT | `name: umba-code`, `version: 2.6.1`, private | Root package rebranded from `opencode` to `umba-code` |
| `.gitignore` | — | — | Adds `.umba/` (pinned BackAI clone + generated env, never staged) |

### 3.2 Upstream OpenCode packages (MIT)

| Package | Licence | Copyright | Source |
| --- | --- | --- | --- |
| `packages/ui` | MIT | `Copyright (c) 2025 opencode` | `packages/ui/LICENSE` |
| `packages/http-recorder` | MIT | `Copyright (c) 2025 opencode` | `packages/http-recorder/LICENSE` |
| `packages/cli` (part of upstream tree) | MIT | `Copyright (c) 2025 opencode` | Covered by root `LICENSE` |
| `packages/schema`, `packages/core`, `packages/server`, `packages/protocol`, `packages/tui`, `packages/ai`, `packages/util` | MIT | upstream `opencode` | Covered by root `LICENSE`; `@opencode/*` internal package names unchanged |

### 3.3 Desktop (Rune) — MIT (Anomaly), with vendored/varied third-party

| Item | Licence | Copyright | Source |
| --- | --- | --- | --- |
| `packages/desktop` | MIT | `Copyright (c) 2026 Anomaly` | `packages/desktop/LICENSE` |
| `packages/desktop/THIRD_PARTY_NOTICES.md` | Attribution inventory | — | 1,237 lines; fonts (SIL OFL 1.1 / MIT), Office Preview (SIL OFL 1.1 / Apache 2.0), spellcheck dictionary, mimalloc (MIT, vendored + local `.patch`), 459 Cargo dependencies, MPL-2.0 + other Rust deps |
| `packages/process-daemon` | MIT | `Copyright (c) 2026 James Long` | `packages/process-daemon/LICENSE` |

### 3.4 BackAI (external, Apache-2.0, NOT vendored)

| Field | Verified value |
| --- | --- |
| Repository | `https://github.com/Agent-Field/BackAI` |
| Pinned commit | `eca3e4f3824f9ebc25d1c0897a8550ff4fe10503` |
| Licence | Apache-2.0 |
| Integration | Fetched at pinned commit into gitignored `.umba/backai` by `umba/scripts/fetch-backai.sh`; **never copied/vendored into `origin`** |
| Used services (minimal profile) | `postgres`, `runtime`, `customer-app`; dashboard/AgentField/LiteLLM/MinIO/SupportDesk/browser-sidecar excluded (`umba-excluded`) |
| Maturity | Upstream describes itself as Beta/pre-alpha (see `KNOWN_LIMITATIONS.md`, `V1_RELEASE_READINESS.md`) |
| BackAI LICENSE copied into repo | No — Apache-2.0 notice recorded in `NOTICE` only; BackAI source not in the repository |

### 3.5 Unclear-licence handling

**No unclear-licence material was copied.** All copied material is under MIT (OpenCode/desktop packages/process-daemon) or Apache-2.0 (BackAI, external only). Fonts/dictionaries in `packages/desktop/THIRD_PARTY_NOTICES.md` are SIL OFL 1.1 / MIT / Apache 2.0 / CC BY 3.0 and are documented there. No GPL, AGPL, copyleft, or "non-commercial" material was identified in checked-out UMBA source. The inventory is source-verified for the packages listed above; a complete machine-readable SBOM-style footnote for every transitive JS/Rust dependency (including UMBA-added packages under `umba/`, `deploy/`, `docs/`) is **NOT VERIFIED** — `packages/desktop/THIRD_PARTY_NOTICES.md` covers the desktop crates (459 Cargo deps) but the JS workspace and `umba/` scripts have no consolidated NOTICE footnote.

**Recommendation:** before any public release, produce a consolidated `THIRD_PARTY_NOTICES.md` at root (or verify the existing desktop one covers the JS workspace) and confirm no UMBA-added package carries an unclear/copyleft licence.

## 4. Branding and trademark

### 4.1 What was changed (branding only inside upstream code)

Source: `docs/BRANDING_CHANGES.md` (verified against source diffs `e5d6b27694..HEAD`).

| Area | Changes |
| --- | --- |
| Artwork | UMBA lion mark recolored to Phase 2 palette (Navy `#14243A`, Cream `#F7F5F0`, Gold `#B49A63`, Blue `#245B8F`); dark/light SVG pairs (`packages/identity/mark.svg`, `mark-light.svg`); raster PNGs/ICO/ICNS regenerated for desktop, PWA, favicon, gateway console |
| UI palette/theme | Desktop `oc-2` theme rebalanced toward navy-tinted neutrals/blues + `gold-*`/`blue-*` scales; theme name `UMBA CODE`; PWA/manifest theme/background colors updated |
| Product name/metadata | Root `package.json` name `umba-code`; `README.md` rewritten for UMBA CODE; `NOTICE` added; desktop `Cargo.toml` description rebranded; theme/icon JSON names `UMBA CODE`; web manifests `name: UMBA CODE`, `short_name: UMBA` |
| CLI | Binary command name baked as `umba` (`OPENCODE_CLI_NAME: 'umba'`); help/version read `umba …` / `UMBA CODE command line interface`; error/help strings updated |
| TUI | New theme asset `v2/umba.json`; default theme `umba`; ASCII wordmark "UMBA CODE"; dialog/footer/title copy updated |
| Desktop packaging/OS bundles | Product names `UMBA CODE` / `UMBA CODE Dev` / `UMBA CODE (Rune) Beta`; macOS copyright `UMBA Consulting Engineers`; Windows product/publisher `UMBA Consulting Engineers`; artifact stems `UMBA-CODE-Rune-<version>-<platform>-<arch>` |
| UMBA Account naming | User-facing `UMBA Account` (application `UMBA CODE`); `BackAI` kept as internal foundation only (internal `Backai*` identifiers preserved intentionally) |

### 4.2 What was intentionally preserved (upstream-compatible identifiers)

- `@opencode/*` package names, internal import specifiers, `opencode` config/schema identifiers, env var names (`OPENCODE_CONFIG_CONTENT`, `OPENCODE_RUNE_*`, `OPENCODE_UPDATE*`), protocol/schema fields, provider/model IDs, internal CLI command names, bundle identifiers (`ai.opencode.desktop*`), executables (`OpenCode`/`OpenCode Dev`), URL schemes (`opencode`), icon directory names.
- BackAI technical identifiers: `backai` provider/model ID, `BackaiHttpError`, `backaiRuntimeUrl`/`backaiCustomerAppUrl`, `BACKAI_*` env vars, operator cookie prefixes, DB/deployment/service names.

### 4.3 Trademark status

**NOT VERIFIED.** "UMBA CODE", "UMBA Consulting Engineers", and the lion mark have not been cleared through a trademark search or registration in this audit. Upstream "OpenCode" / "anomalyco" / "Rune" references remain in internal identifiers for sync compatibility; user-facing copy is UMBA-branded. Trademark clearance and any required disclaimers ("built on OpenCode") are external to this repository and require owner action before public distribution.

## 5. Reuse-vs-fork assessment per area

| Area | Reuse approach | Verification status | Notes |
| --- | --- | --- | --- |
| Coding engine (sessions, agents, tools, terminal, file edits, git, context, permissions) | Selective integration — upstream source imported, branding applied in place | **IMPLEMENTED AND VERIFIED** (source present; engine build verified in prior phases; gateway route adapters target v2 engine HTTP API) | No engine algorithm fork; no added orchestration layer |
| Desktop shell (Rune native app) | Selective integration — upstream `packages/desktop` preserved, branding + 2 UMBA plugins added | **IMPLEMENTED BUT NOT VERIFIED** (macOS arm64 native binary built + offscreen scenes rendered in prior phases; interactive clicks, installers, OS keychain, WebView not verified on this host) | `packages/desktop/AGENTS.md` prohibits automated Rust tests there |
| Providers / model catalog | Selective integration — OpenCode providers + BackAI `openai-compatible` provider; workspace providers additive | **IMPLEMENTED BUT NOT VERIFIED** (provider CRUD + model allowlist tested in gateway suite; real provider keys not exercised) | BackAI catalog allowlist/billing preserved |
| Authentication / UMBA Account | Selective integration — gateway PKCE/state broker + BackAI Better Auth relay; desktop plugin stores tokens in OS secure store | **IMPLEMENTED BUT NOT VERIFIED** (desktop-auth unit tests pass; real OAuth/SSO/2FA/live Stripe not tested; no production auth endpoint deployed) | BackAI has no native OAuth/PKCE; gateway is compatibility adapter |
| Usage tracking | Selective integration — gateway usage ledger + BackAI billing meters proxied | **IMPLEMENTED BUT NOT VERIFIED** (usage endpoint + ledger in source; `GET /api/umba/usage` exists but website console does not render it yet; real BackAI meters not production-verified) | |
| Console | Selective integration — retained web console surface at gateway `/` | **IMPLEMENTED BUT NOT VERIFIED** (console source present, strict CSP, DOM-text rendering; full upstream web UI features not reproduced) | |
| Updates / updater | Selective integration — OpenCode updater hardened to fail-closed, no default feed | **PARTIALLY IMPLEMENTED** (updater-trust 5 tests pass; config rejects upstream hosts, signatures+monotonic sequence mandatory; no UMBA signed feed/keys/feed URL exist) | Production auto-updates disabled; release blocker |
| Terminal tools / file editing / project management | Selective integration — upstream OpenCode engine surfaces, proxied through gateway | **IMPLEMENTED BUT NOT VERIFIED** (engine-level surfaces present in source; symlink-escape and file-path edge cases unit-tested but not independently pentested) | |
| MCP | Selective integration — upstream OpenCode MCP support proxied via gateway experimental routes | **IMPLEMENTED BUT NOT VERIFIED** (MCP list/put/delete routes present; real MCP servers not exercised) | |
| Website / download centre | UMBA-owned — React/Vite static app under `services/website`, separate from desktop/gateway | **IMPLEMENTED AND VERIFIED** (candidate `7cad05dc6f`: 66 pass, typecheck clean, build 42 HTML, browser 3 viewports pass; live Hostinger on `b9e9eb7816`; candidate not pushed) | |
| Backend / gateway / deployment | UMBA-owned additive — `umba/gateway` (Bun/SQLite) + `deploy/` Compose/K8s/Helm | **IMPLEMENTED BUT NOT VERIFIED** (gateway unit tests pass; compose config renders base/dev/prod; full Compose `up`, production TLS/proxy, backups/restore drill not executed) | Docker CLI/daemon absent on this host |

## 6. Attribution, NOTICE, and copyleft

- Root `LICENSE` (MIT) preserves upstream `Copyright (c) 2025 opencode` and adds UMBA copyright; `NOTICE` records upstream OpenCode MIT notice, BackAI Apache-2.0 external notice, and artwork palette note.
- Desktop `packages/desktop/LICENSE` (MIT, Anomaly) and `THIRD_PARTY_NOTICES.md` (1,237 lines) cover desktop third-party fonts/dictionaries/engines/459 Cargo deps.
- `packages/ui`, `packages/http-recorder` MIT notices preserved; `packages/process-daemon` MIT (James Long).
- **No copyleft licence was identified in checked-out UMBA source.** BackAI (Apache-2.0) is external and not vendored.
- **Gap:** no root-level consolidated `THIRD_PARTY_NOTICES.md` covering the JS workspace and `umba/`/`deploy/`/`docs/` additions; desktop notice covers desktop only.

## 7. Modified vs added files (source-verified)

**Modified upstream files (branding + hygiene):** enumerated in `docs/BRANDING_CHANGES.md` (artwork, palette/theme, `package.json`, `README.md`, CLI strings, TUI theme/logo/dialogs, desktop packaging/installer strings, plugin locales, gateway console copy). Layout, navigation, components, engine logic, and features unchanged.

**Additive UMBA code (not upstream):** `umba/` (gateway, console, mock LLM, scripts, tests), `deploy/` (Compose overlay, gateway Dockerfile, env example, K8s manifest, Helm chart), `docs/`, `NOTICE`, `packages/desktop/plugins/{umba-account,umba-lifecycle}` plus branding asset files under `packages/identity/`, `.github/assets/`, favicon/icon dirs.

**Files changed `e5d6b27694..HEAD` in this tree:** 378 files, +157,561/−863, dominated by `packages/desktop` (139), `docs/evidence` (48), `umba/gateway` (32), `packages/tui` (20), `packages/ui` (12). Non-`umba/`/`deploy/`/`docs/`/`services/` changes are confined to branding/hygiene files listed in `BRANDING_CHANGES.md` plus the gateway fixes committed in this branch (see `PRODUCT_GAP_AUDIT.md`).

## 8. Sync / security-update strategy

- Upstream `dev` is the sync source; `main` has no common ancestor with it, so each sync is a squashed snapshot commit authored by `ivonexauce`.
- Security fixes land by re-applying the snapshot, resolving branding conflicts per `BRANDING_CHANGES.md`, rebuilding the engine, running `bun run check`, gateway tests, and `e2e-gateway.sh`.
- Updater trust: production builds fail closed without compile-time `UMBA_UPDATE_FEED_URL`, `UMBA_UPDATE_ED25519_PUBLIC_KEYS`, and OS signing identity; upstream OpenCode/Anomaly update hosts are rejected. No UMBA signed feed exists yet (release blocker; see `PRODUCTION_READINESS_REPORT.md`).

## 9. Verification gaps and risks

| Item | Status | Required before relying on it |
| --- | --- | --- |
| Fresh `git fetch upstream` to confirm current `dev` tip | NOT VERIFIED | Run read-only fetch; compare to `e5d6b27694` |
| Consolidated root `THIRD_PARTY_NOTICES.md` for JS workspace + `umba/` | NOT IMPLEMENTED | Generate or extend desktop notice; verify no unclear/copyleft deps |
| Trademark clearance for "UMBA CODE" / lion mark | NOT VERIFIED | External trademark search/registration; owner action |
| Real provider keys, live Stripe, OAuth/SSO/2FA, production auth endpoint | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | Provision staging/prod credentials; end-to-end test |
| Independent penetration test | NOT IMPLEMENTED | Scope ready in `PENTEST_SCOPE.md`; commission external tester |
| Production signing (macOS/Windows/Linux/Ed25519 feed) | BLOCKED BY EXTERNAL CREDENTIALS OR APPROVAL | Protected `release` environment + secrets; see `RELEASE_ENVIRONMENT_AND_SIGNING_RUNBOOK.md` |

## 10. Conclusion

UMBA CODE reuses upstream OpenCode (MIT) as a minimally rebranded, selectively integrated code base: the engine and desktop shell are preserved upstream behaviour with branding applied in place, authentication and SaaS foundations delegate to the externally pinned BackAI (Apache-2.0, not vendored), and UMBA owns the gateway, console, website, deployment overlays, docs, and two desktop plugins. No unclear-licence material was copied; attribution/NOTICE is preserved for OpenCode and documented for BackAI and desktop third-party parts. Trademark clearance, a consolidated third-party notice, production signing, live credentials, and independent penetration testing remain external/unverified and must be closed before any public production release.
