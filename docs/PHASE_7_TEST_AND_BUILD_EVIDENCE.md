# Phase 7 — Test and Build Evidence

Date: 2026-12-22 (UTC)
Worktree: `/Users/umbaconsultingengineers/UMBA-CODE-V1-production`
Branch: `feature/umba-code-website-production-readiness`
Environment: macOS arm64, Bun 1.5.0, Node v26.8.1, cargo 1.99.0

All commands below were executed locally on the merged branch and the results are recorded from their actual exit codes and output summaries. No test was skipped or weakened. `timeout` was unavailable on macOS, so commands were run directly with the tool timeout.

## 1. Summary table

| # | Check | Command (working directory) | Exit | Result |
|---|---|---|---|---|
| 1 | Frozen lockfile consistency | `bun install --frozen-lockfile --lockfile-only` (repo root) | 0 | Lockfile accepted; warnings only about 3 pre-existing unused patches |
| 2 | Gateway test suite | `cd umba/gateway && bun test` | 0 | **77 pass, 0 fail, 670 expect() calls, 9 files**; 394 ms |
| 3 | Gateway TypeScript | `npx tsc --noEmit -p umba/gateway/tsconfig.json` (repo root) | 0 | Clean |
| 4 | Gateway oxlint | `npx oxlint umba/gateway/src umba/gateway/test` (repo root) | 0 | Clean |
| 5 | Provider error unit tests | `cd packages/ai && bun test test/provider-error.test.ts` | 0 | **58 pass, 0 fail, 167 expect() calls** |
| 6 | Effect-simplification rule tests | `bun run test:effect-simplification-rules` | 0 | 10 passed, 0 failed |
| 7 | Effect-simplification lint | `bun run lint:effect-simplifications` | 0 | No violations |
| 8 | Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` | 0 | All guardrail checks passed (tables, plugin-props, external-open, net-trust, engine-revision, office-engine, cursor-allow, text-clip, private-strings) |
| 9 | Website tests | `cd services/website && bun test` | 0 | **66 pass, 0 fail, 2193 expect() calls, 6 files**; 4.59 s |
| 10 | Website bun typecheck | `cd services/website && bun run typecheck` | 0 | No type errors in 42 files |
| 11 | Website tsc | `cd services/website && bun run typecheck:tsc` | 0 | Clean |
| 12 | Website production build | `cd services/website && bun run build` | 0 | 55 client modules, 27 SSR modules; wrote 41 routes + 404.html, sitemap.xml, robots.txt, csp-hashes.json, .htaccess; CSP hash `sha256-TfUL0tPpi6CjnJ+mWT48RFqx3K1jbB0v/07i68dBpGM=`; warning only about JS chunk >500 kB |
| 13 | Root lint | `bun run lint` (repo root) | 0 | Pass with existing anti-slop warnings (not introduced by Phase 7) |
| 14 | Root TypeScript | `bun run typecheck:tsc` (repo root) | 0 | 34/34 tasks successful (first run 3m 3.945s; later cached run 919 ms) |
| 15 | Desktop Rust compile | `cd packages/desktop && cargo test --no-run` | 0 | Test binaries compiled; no failures |
| 16 | Lockfile audit | `bun audit --json` | 1 (findings) | 86 advisories across 17 packages: 3 critical, 42 high, 34 moderate, 7 low — see §4 |
| 17 | Diff whitespace check | `git diff --check` | 0 | No whitespace errors |
| 18 | Local server route/security crawl | Python `urllib` against `node server.mjs` on port 4391 | 0 | 15 valid routes 200, unknown route 404, `/api/health` 503; headers present; 2217 internal links, 0 missing (see `PHASE_7_WEBSITE_ACCEPTANCE_REPORT.md`) |
| 19 | Live read-only header check | `curl -sS -I https://code.umbaconsulting.com/` | 0 | HTTP/2 200, CSP/HSTS/XFO/COOP/cache/robots headers present |
| 20 | Seeded backup/restore drill | `bun run umba/gateway/src/backup.ts create/verify/restore` in isolated temp dirs | 0 | See `PHASE_7_BACKUP_AND_RESTORE_REPORT.md` |

## 2. Gateway test suite composition (77 tests / 9 files)

| File | Coverage area |
|---|---|
| `test/db-startup.test.ts` | P0 TDZ startup/migration regression (fresh, upgraded, repeated startup) |
| `test/security-regression.test.ts` | Workspace tenant isolation, migration idempotency, `secretEquals` |
| `test/hardening.test.ts` | At-rest encryption, rate limits, audit log/redaction, metrics, backup/restore, workspace isolation; includes new WAL-mode backup regression test |
| `test/security.test.ts` | Encryption round-trip, migration, CSRF, auth proxy |
| `test/desktop-auth.test.ts` | PKCE S256, code reuse, refresh rotation/reuse, CSRF |
| `test/providers.test.ts` | Provider CRUD, masking, validation |
| `test/console.test.ts` | Console API/workspace behavior |
| `test/backai.test.ts` | BackAI integration behavior |
| `test/http.test.ts` | HTTP routing/middleware behavior |

The suite grew from the Phase 6 baseline of 76 pass / 667 expectations / 9 files to 77 pass / 670 expectations / 9 files because Phase 7 added:
- regression test: backup of a WAL-mode database after clean shutdown removed `-wal`/`-shm` sidecar files (`umba/gateway/test/hardening.test.ts`);
- fix: `createGatewayBackup()` opens the source database read-write so SQLite can attach to WAL-mode files before `VACUUM INTO`.

## 3. Website test suite composition (66 tests / 6 files)

| File | Tests (per existing acceptance report plus Phase 7 run) |
|---|---|
| `test/unit.test.ts` | Release parsing, OS detection, formatting, API normalizers, docs, models, SEO |
| `test/prerender.test.ts` | All routes, SEO metadata, CSP, sitemap, robots |
| `test/server.test.ts` | Static server, proxy, security headers |
| `test/account-console.test.ts` | Account flow, console gate, API keys |
| `test/content-pages.test.ts` | Docs search/copy, Models filter, Download states |
| `test/console-workspace.test.ts` | Projects, providers CRUD/masked secrets, models catalog, unavailable state |

Total 66 pass / 0 fail / 2193 expectations / 6 files (~4.6 s).

## 4. Dependency audit findings

`bun audit --json` after the Phase 7 website Vite 7.3.7 → 7.3.8 upgrade:

- Packages with advisories: 17
- Total advisories: 86 — **3 critical, 42 high, 34 moderate, 7 low**
- Critical advisories: 3 entries for **Vite** development-server RCE/security fixes:
  - `vite >=7.0.0 <7.3.8`
  - `vite >=8.2.0 <8.2.5`
  - `vite >=4.0.0 <6.4.6`
- High-severity packages listed by `bun audit`: `fast-uri`, `happy-dom`, `parse5`, `sharp`, `tar`, `undici`, `ws`, `zod` (multiple advisories each for some).
- Website direct Vite was upgraded to `7.3.8` and its workspace lock entry resolves to 7.3.8 (`services/website/node_modules/vite/package.json` = 7.3.8). The website tests, typecheck, and build all pass with the upgraded version.
- Residual advisories arise from other workspace dependencies/dev toolchains (root catalog pins and lockfile resolutions for other packages, e.g. `vite@7.3.7`, `vite@8.2.4`, `vite@6.4.5`, `happy-dom@20.11.1`, transitive tar/undici etc.). They were **not** mass-upgraded in Phase 7 because changing the whole monorepo dependency graph is outside the website scope and would require full cross-package regression. They remain tracked risks for a follow-up dependency-maintenance PR (Dependabot configuration is added in this PR).

`bun audit` exit code 1 reflects advisories, not a test failure. No claim is made that the dependency tree is vulnerability-free.

## 5. Build artifact note

- `services/website/dist/` is tracked on purpose for Hostinger.
- Phase 7 rebuild changed the hashed JS bundle from `index-BYgbPM_p.js` to `index-B6VM-QRW.js`; all 41 prerendered HTML files reference the new hash.
- `dist/static/index-yDnjUYBQ.css` remained unchanged.
- `.ssr/` and `node_modules/` remain ignored and untracked.

## 6. Reproducibility notes

- Website dependencies are installed into `services/website/node_modules` via the workspace lockfile update (`bun install -F @umba/website`).
- `bun install --frozen-lockfile --lockfile-only` exits 0 after the lockfile update; the three patch warnings (`@standard-community/standard-openapi`, `@ai-sdk/mistral`, `@ai-sdk/google`) are pre-existing warnings about patches whose packages are not installed in this workspace tree and do not fail the install.
- Root `bun run typecheck:tsc` may use Turbo cache on repeat runs; the first uncached run completed 34 tasks in 3m 3.945s.
- No generated secrets, `.env` files, or node_modules were committed.
