# UMBA CODE V1 Security Report

## Scope and method

This report records the security controls implemented for the V1 desktop-first iteration and what was actually verified. It is an engineering self-assessment with automated/unit/static and live functional checks, **not** an independent penetration test or certification. Verification date: 2026-12-18 on a macOS arm64 development host. See `V1_BACKAI_AUTHENTICATION.md`, `V1_DOCKER_LIFECYCLE.md`, `V1_KUBERNETES_LIFECYCLE.md` and `V1_RELEASE_READINESS.md` for detail.

## Trust boundaries

| Boundary | Untrusted / trusted | Control |
| --- | --- | --- |
| System browser → gateway auth pages | Browser is untrusted | Strict CSP/security headers, DOM text-only script, escaped HTML, same-origin `approve`/`deny`, rate limit, no tokens in browser storage. |
| Desktop plugins → gateway APIs | Desktop local process | PKCE S256, state, registered client/redirect, one-time code, opaque bearer tokens hashed at rest, refresh rotation/reuse revocation. |
| Desktop window half ↔ app half | Plugin contract boundary | Window half receives only sanitized state; token material stays in app half + OS secure credential store (`Secrets`). |
| Gateway API clients → BackAI/engines | Clients untrusted | Server-side identity/tentant checks; cookie or bearer auth; tenant-scoped SQLite lookups; session/project path binding; model allowlist; operator cookies stripped. |
| Coding agent/tools → host/container | Agent is intentionally powerful inside workspace | Per-workspace Linux UID via `setpriv` when root, workspace-scoped HOME/TMPDIR, random engine Basic Auth, workspace-scoped engine tenant key, container boundary; no Docker socket or CLI in gateway image. |
| Gateway → BackAI services | Internal network | BackAI ports unpublished on host, runtime volumes including Docker socket reset, no host port exposure in base; TLS expected at operator reverse proxy. |
| Secrets at rest | Host/volume/backups | Provider keys + desktop session cookies/codes encrypted AES-256-GCM (`UMBA_PROVIDER_ENCRYPTION_KEY` recommended); desktop tokens stored as SHA-256 hashes; `.env` files gitignored mode 600. |

## Implemented controls

### Desktop account authentication

- **Public client authorization-code + PKCE S256** in gateway `desktop-auth.ts`: client ID `umba-code-desktop`, exact redirect URI `${UMBA_PUBLIC_URL}/desktop-auth/callback`, state regex `[A-Za-z0-9._~-]{16,256}`, challenge 43 chars, verifier 43–128 chars, method must be `S256` (plain rejected). RFC 7636 S256 vector covered in both gateway and plugin tests.
- **State binding/replay protection**: reusing a state with different client/redirect/challenge fails (`State was already used for another request`); completed states rejected; used flows rejected; flows/codes expire (600 s flow, 120 s code default).
- **BackAI browser session required for approval**: `POST /api/desktop-auth/approve` requires sanitized BackAI session cookie verified via `whoami`; missing/invalid returns 401. Cross-origin `Origin` mismatch returns 403 `ORIGIN_NOT_ALLOWED`.
- **Code and token handling**: one-time `umba_ac_` code stored as SHA-256 hash + encrypted copy; compared with `timingSafeEqual` over SHA-256 digests; marked used atomically (`WHERE code_used_at IS NULL`), replay rejected. Access `umba_at_` and refresh `umba_rt_` tokens are random opaque values stored only as SHA-256 hashes; access TTL 900 s, refresh 30 days. Refresh rotates the pair and revokes the session on reuse of a rotated token, invalid BackAI session, or concurrent rotation; logout revokes locally and best-effort signs out BackAI; revoke endpoint idempotent.
- **Bearer isolation**: `/api/umba/*` resolves `Authorization: Bearer` against desktop sessions; invalid/expired bearer returns `401 INVALID_TOKEN` and does **not** fall back to cookies. Valid bearer maps to the session's tenant/user identity and encrypted BackAI cookie.
- **Rate limiting**: in-memory fixed window of 240 requests/60 s per client key on `/api/desktop-auth/*` (`x-forwarded-for` first value or `cf-connecting-ip` or `local`), returning `429 RATE_LIMITED`. Suitable only as a coarse single-instance control; not a distributed or trusted-proxy-aware rate limiter.
- **Desktop plugin fail-closed behavior**: refuses sign-in when `Secrets.Available()` is false; if writing either token fails, clears secrets and revokes the exchanged token remotely; rejects insecure/non-loopback/credentialed gateway URLs (allows HTTPS or local development loopback); validates token prefixes/account/lifetime before storing; network failure keeps still-valid access session with recovery/unverified state; revoked refresh clears secrets; dispose stops in-flight flow without storing tokens; token snapshots test ensures no token material in published state/window contract.
- **Token-free UI**: account window settings show status/account/gateway URL only. Console `localStorage` stores only workspace/project/session/model selection IDs.

### Browser and API hardening

- Static allowlist with strict headers on console/desktop-auth pages and responses: `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`; JSON/HTML responses `Cache-Control: no-store`. No `Access-Control-Allow-Origin` emitted.
- DOM-only console/auth scripts: no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval`/`new Function`/inline handlers; console tests assert CSP-compatible assets and injection-sink absence; desktop-auth HTML is escaped (`escapeHtml`) and JS uses `textContent`.
- Gateway request validation: JSON object-only with size limits (1 MiB default, 4 MiB prompts), string length/format validation, path validation (`safeRelativePath` rejects absolute paths, `..` segments, control chars, oversize; normalizes), session ID regex, UUID validation, model allowlist (`400 MODEL_NOT_ALLOWED`), message pagination clamp, unknown routes 404.
- Tenant/workspace/project/session authorization: SQLite workspace lookup scoped by `(tenant_id, workspace_id)`, project tenant check, session location directory check on every session route; cross-tenant workspace/session access returns 404 without existence leak. Documented earlier E2E script (`umba/scripts/e2e-gateway.sh`, 25 checks with prompt mode) covered cross-tenant, path traversal, model rejection, provider isolation; this was previously verified per existing docs and not re-run in this pass.
- Existing gateway auth: Better Auth cookie proxying with header allowlist and manual redirect; `sanitizeCookie` removes `backai-operator.*` / `__Secure-backai-operator.*` cookies before runtime/customer-app calls; `whoami` failure returns 401 for 401/403 and 503 for backend/5xx, never processes unauthenticated requests.
- Workspace engine keys: minted via BackAI `/api/v1/me/keys` scopes `llm:read`, `llm:write`; stored in gateway SQLite mode 0600; never returned in gateway API responses/logs; passed to workspace engine config only.
- Provider credentials: provider settings stored encrypted in `settings_enc` using AES-256-GCM (`encryptSecret`/`decryptSecret` with `UMBA_PROVIDER_ENCRYPTION_KEY` base64 32 bytes, or per-salt scrypt fallback); API returns masked values (`***<last4>`), plaintext never returned after create/update; provider CRUD is tenant/workspace-scoped and tested (unit + prior E2E). Provider secrets do not flow through BackAI identity endpoints.

### Lifecycle plugin safety (Docker/Kubernetes)

- Fixed action allow-lists (`docker.js` 23 actions; `k8s.js` 19 actions); unknown actions rejected; no arbitrary shell commands/flags; argv passed directly to `Process.RunAsync`; validated names/paths/URLs-ish fields; relative paths prevent traversal; rejects credential-shaped inputs (tests). Project-scoped `cwd`, per-action timeouts, output truncated to 6000 chars, strict success summary (`ok === true`, code 0, not timedOut).
- Confirmation model: read-only actions `none`; mutating/destructive actions `confirm`; production environment or prod-like context/namespace requires typed `production` token via `authorizePlan`; `compose-down` deliberately omits `--volumes` so named volumes persist; destructive actions flagged; controller blocks concurrent execution and after dispose.
- No Kubernetes/Docker credential storage in plugin settings: kubectl/helm use their own local kubeconfig/context; no free-form kubeconfig editor; no Docker socket mount in gateway/Compose runtime.
- Manifest/Helm generation helpers emit credential-free resources with a no-secrets comment and are tested.

### Deployment hardening

- **Compose base**: only `gateway` publishes a host port, default `127.0.0.1:8088`; BackAI ports reset (`ports: !reset []`); runtime volumes reset (removes `/var/run/docker.sock` and app mounts); excluded services moved to explicit `umba-excluded` profile; runtime sandbox `e2b` with no key (disabled); multi-tenancy and billing enabled; `UMBA_REPOSITORY_ROOT` exported by wrapper for build context; `.umba/` and deploy `.env` gitignored; fetch script generates random `AF_STACK_AUTH_SECRET`, `AF_STACK_KMS_KEY`, `AF_STACK_APP_DB_PASSWORD` and chmod 600 env.
- **Compose prod profile**: requires HTTPS `UMBA_PUBLIC_URL`; gateway read-only rootfs + tmpfs `/tmp` + `no-new-privileges` + drop ALL + minimal six capabilities (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `KILL`, `SETGID`, `SETUID`) for workspace ownership/UID switching; JSON log rotation 10m×5 on gateway/postgres/runtime/customer-app.
- **Docker image**: no Docker CLI/socket installed; runs as root only to `chown` workspace dirs and `setpriv` engines to unique UID `UMBA_ENGINE_UID_BASE + slot` on Linux; engine random 48-hex Basic Auth password; workspace directories 0700; gateway SQLite mode 0600.
- **Kubernetes/Helm**: `automountServiceAccountToken: false`, pod `seccompProfile: RuntimeDefault`, read-only rootfs, drop ALL + six capabilities, no privilege escalation/privileged, resource requests/limits, startup/readiness `/api/umba/health`/liveness probes; single replica `Recreate` RWO; secrets referenced via optional/`existingSecret` external reference, never in values/manifest; ingress disabled by default.
- **Logging hygiene**: gateway logs structured JSON with IDs/errors, never prompt text, cookies, API keys, engine passwords; engine logs stored under workspace volume; debug modes not enabled by default.

## Verification evidence (executed)

| Check | Result |
| --- | --- |
| `cd umba && bun test` | **117 pass, 0 fail, 1362 `expect()` calls across 9 files** in ~1.23 s. `umba/gateway/test`: 44 tests, 5 files (196 expects); `umba/tests`: 73 tests, 4 files (1166 expects). |
| Desktop-auth gateway tests (`desktop-auth.test.ts`) | 14 tests / 88 expects: PKCE vector, bearer parse, invalid client/callback/plain PKCE/state, state rebinding, encrypted/hashed storage + one-time exchange, denial/expiry, BackAI cookie requirement, access expiry/refresh rotation, invalidated BackAI refresh fails closed, logout/revoke, branded/escaped pages/no inline script, cross-origin approve rejection, input validation, invalid bearer no fallback. |
| Account plugin tests (`desktop-account-plugin.test.ts`) | 32 tests: PKCE/flow secrets fail-closed, gateway URL rules, authorize URL, token validation, keychain availability/storage failure revoke, restore/refresh states, polling/denial/expiry/failure/consumed, dispose, no-token snapshots. |
| Lifecycle plugin tests (`desktop-lifecycle-plugin.test.ts`) | 21 tests: allow-listed Docker/K8s argv, no shell/socket flags, destructive & production confirmation, input rejection, plan explanation/result success rules, controller flows, credential-free manifest/values, I18n completeness. |
| Deploy tests (`desktop-deploy.test.ts`) | 9 tests: Compose base/dev/prod hardenings, excluded services, no Docker socket, env example, prod HTTPS requirement/error, deploy.sh fake-docker selection/missing BackAI, `bash -n` syntax, manifest/chart invariants and default paths. |
| Branding tests (`desktop-branding.test.ts`) | 11 tests: palette SVGs/favicon, icon dimension/readability, banners, theme tokens, locales counts (`rune/en.json` 50, `official/en.json` 83 `UMBA CODE`), manifests, build/package/installer metadata, preserved identifiers, Rust strings/links, updater feed risk documented. |
| Desktop guardrails | `cd packages/desktop && bash scripts/guardrails.sh` → `guardrails: ok (14/14 passed in 27.8s)`. |
| Compose config validation | `UMBA_DEPLOY_PROFILE=base|dev` and `UMBA_DEPLOY_PROFILE=prod UMBA_PUBLIC_URL=https://code.example.com` → `deploy.sh config --quiet` exit 0 each. |
| Helm/K8s validation | `helm lint` 1 chart 0 failed; `helm template` exit 0; `kubectl apply --dry-run=client --validate=false -f deploy/k8s/umba-code.yaml` created 5 resources in dry-run only. |
| Live account flow (gateway source + local BackAI + mock LLM) | Health ok/backai true; console `/` 200; authorize page 200 (short state rejected 400); browser sign-up reached verified callback; poll approved; wrong verifier 400 `INVALID_GRANT`; correct exchange 200 Bearer/`expires_in 900`; code replay 400; session 200; `/api/umba/me` bearer 200; invalid bearer 401 `INVALID_TOKEN`; refresh rotation 200; old refresh reuse 401; logout 200; session after logout 401; wrong client 400. |
| UI evidence | 4 viewport PNGs 1600×1200 in `docs/evidence/v1-ui-audit/` with index and flow record. |

## Not verified / residual risks

1. **Independent security testing absent**: no penetration test, load test, fuzzing, contest/escape test, symlink-escape test, or formal threat model review. CSRF for existing browser-cookie `/api/umba/*` routes was not independently tested (no custom CSRF token; relies on SameSite/cookie behavior and JSON content type). Gateway auth-page same-origin check only rejects mismatched `Origin`; requests without `Origin` pass same-origin logic and rely on browser session/cookie behavior.
2. **Native desktop and OS keychain untested**: account plugin uses injected test doubles for `Secrets`; actual macOS Keychain / Windows Credential Manager / Linux Secret Service behavior, access control, locked-keychain errors, and release packaging/signing were not exercised (Rune build unavailable).
3. **Updater trust blocker**: `packages/desktop/features/updater/src/config.rs` still defaults to `https://opencode.ai/update` with upstream trust/signing identifiers; updater copy is rebranded but update pipeline untested and not pointed at UMBA-owned signed feed. Must disable/override before release; otherwise an upstream update could replace the product.
4. **BackAI Beta/pre-alpha**: upstream status and known rough edges (no idempotency keys, limited rate-limit headers, boot migrations, some SDK/job features incomplete); pinned minimal Compose keeps dev Postgres superuser `afstack`/`afstack` internal-only (not rotated); `AF_STACK_KMS_KEY`/auth/app DB secrets are generated by fetch script but secret rotation/escrow/backup restore not executed; debug logs could expose bearer prefixes upstream. See `V1_BACKAI_AUTHENTICATION.md`.
5. **Gateway/session security constraints**: single instance in-memory rate limit keyed on forwarded header values (trusts `x-forwarded-for`/`cf-connecting-ip`; must be behind a proxy that sets them, and it is not a substitute for edge rate limiting/WAF); no gateway-wide rate limit/audit/metrics export beyond structured logs; desktop-auth throttle resets on restart; SQLite `engine_key` and engine Basic Auth password stored plaintext in mode-0600 file; `UMBA_PROVIDER_ENCRYPTION_KEY` unset uses weaker per-salt derived key; key rotation tooling not implemented; login/session 2FA/social/email verification/password reset/deletion not tested.
6. **Deployment hardening not runtime-validated**: prod Compose overlay, K8s manifest/chart, read-only rootfs, capability drops, loopback port binding and TLS reverse proxy were validated statically (config/lint/template/dry-run) or via unit tests, not by running full stacks/clusters and attacking them. Full Compose stack build/up not completed on host; BackAI runtime image build previously timed out; TLS/reverse proxy not configured; backup/restore not executed.
7. **Other**: path checks are lexical (symlink escape untested); agent shell tools run with workspace engine UID; no per-workspace CPU/memory/PID limits in Compose; desktop native installers not signed/verified; non-English locales/localized READMEs not rebranded; auto-update feed unresolved.
8. **Policy constraints**: repository policy for `packages/desktop` prohibits adding automated Rust tests there; JS plugin/deploy tests live under `umba/tests`. This limits native Rust-side verification in this environment.

## Recommendations before production

1. Resolve updater trust: disable auto-update in signed builds or configure a UMBA-owned signed release feed/keys, and verify update signing end to end.
2. Build and verify native desktop packages on each target OS with real OS secure-store integration, code signing/notarization, and updater-disabled builds; add manual QA scripts for account/lifecycle settings UI.
3. Harden BackAI deployment: rotate/remove default Postgres superuser, externalize secrets, set real KMS/auth keys and `UMBA_PROVIDER_ENCRYPTION_KEY`, enable TLS/reverse proxy with security headers, execute backup/restore drills, add WAF/rate limiting, monitoring/alerting and log retention; track BackAI maturity.
4. Add gateway-level audit logging/metrics, production-safe rate limiting not reliant on untrusted forwarded headers, CSRF review for cookie-authenticated routes, key-rotation procedure, and tests for concurrent desktop sessions/revocation.
5. Complete independent security review/pentest and run full Compose and Kubernetes deployment tests, including ingress/TLS, backup restore, and failure recovery.
