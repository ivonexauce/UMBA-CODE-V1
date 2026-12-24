# Phase D4 — Gateway and Backend Reliability Audit

## Scope
`umba/gateway/src/{server,engine,config,http,ratelimit,metrics,backup,desktop-auth}.ts`, CLI service lifecycle (`packages/cli/src/services/service-config.ts`, `server-process.ts`), and desktop sidecar discovery (`packages/desktop/apps/desktop/src/workspace/servers/sidecar/`).

## Service Isolation (Verified)
| Service | Port | Registration | Status |
|---------|------|--------------|--------|
| Existing host OpenCode service (pid 1075) | 49374 | `~/.local/state/opencode/service.json` | PASS — untouched in all D1–D4 tests |
| UMBA CODE local dev engine (CLI channel `local`) | 49375 (0xc0df) | `service-local.json` | PASS — desktop build uses `OPENCODE_RUNE_SERVICE_FILE=service-local.json`, matching CLI channel |

Desktop `registration_filename()` takes `OPENCODE_DESKTOP_SERVER_CHANNEL=local` at runtime or the compiled `OPENCODE_RUNE_SERVICE_FILE` constant. Phase D1 fixed the build-time mismatch. Port collision is avoided by channel `local` vs host `stable` (`0xc0de` = 49374).

## Health, Metrics, Timeouts, Errors
- `/healthz` liveness, `/readyz` BackAI readiness, `/api/umba/health`; `/metrics` restricted to loopback or `UMBA_METRICS_TOKEN` (`server.ts:550-582`, `metrics.ts`).
- Request validation, rate limiting (`ratelimit.ts`), trusted-proxy origin checks (`http.ts`), and degraded health are unit-tested (`hardening.test.ts`).
- Provider failure classification: `provider.free-limit` (remote quota) vs `provider.invalid-request` vs `provider.auth` (`packages/core/src/session/to-session-error.ts`); tested in Phase D1/D3.

## Lifecycle Verified
- Fresh isolated launch, `/api/info` HTTP 200, integration catalog (343–344 integrations), clean SIGTERM shutdown, engine daemon persistence by design (shared CLI daemon), isolated teardown without touching host — `functional-test.sh` 15/15 pass.
- WebSocket connections: `/api/event` SSE observed; Drive UI WebSocket (`ws://127.0.0.1:49976`) served with cross-origin upgrade rejection (`rune-drive/src/server.rs:no_browsers`).
- Background processes: `opencode-pty` daemon scoped to isolated profile; no orphan leaks after teardown.

## Findings
| Finding | Status |
|---------|--------|
| Service discovery / isolation | PASS |
| Health endpoints and auth boundaries | PASS (unit) |
| Gateway test suite (`umba/gateway/test`) | PASS — 90 pass / 0 fail / 702 expects (8 files) |
| Rate limits and provider errors surfaced clearly | PASS |
| Production reverse proxy / TLS / multi-instance semantics | NOT TESTED (no Docker/TLS host) |
| Long-running load/soak and session cleanup under production traffic | NOT TESTED |

## Port Conflict Note
During Phase D3, stale test engine PID 15159 (CLI 2.6.1) briefly held port 49375, causing a transient `EADDRINUSE` and two `functional-test.sh` failures. Stopping the exact leftover PID restored 15/15 pass. This demonstrates that port-management errors are logged clearly (`Managed service port 49375 ... already in use by PID ...`) rather than silently ignored, but also that orphaned test engines can block subsequent local launches.
