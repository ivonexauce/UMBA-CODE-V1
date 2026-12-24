# Phase D4 — Database and Migration Reliability Audit

## Scope
Gateway SQLite schema (`umba/gateway/src/db.ts`), legacy credential import (`packages/core/src/database/migration/20260805200742_import_legacy_credentials.ts`), desktop storage (`packages/desktop/crates/opencode-storage`), and CLI engine databases.

## Schema and Startup
`umba/gateway/src/db.ts` initializes idempotent tables with `CREATE TABLE IF NOT EXISTS`:
`workspaces`, `projects`, `workspace_providers`, `desktop_auth_flows`, `desktop_auth_sessions`, `desktop_auth_tokens`, `gateway_usage_events`.

`SECRET_PREFIX = "enc:v1:"` marks encrypted provider settings and stored BackAI session cookies. Production startup fails closed if `UMBA_PROVIDER_ENCRYPTION_KEY` is absent or not a base64 32-byte key (`config.ts:211-214`, `crypto.ts:37-43`); development uses a mode-0600 key file in the data directory.

## Migration Behaviors Verified
| Check | Result | Evidence |
|-------|--------|----------|
| Fresh gateway database initialization | PASS | `umba/gateway/test/security.test.ts`, `hardening.test.ts` (90/90 gateway tests pass) |
| Existing database startup (idempotent `CREATE TABLE IF NOT EXISTS`) | PASS | Repeated Drive/functional launches on same isolated profile |
| Legacy `auth.json` → credential table migration | PASS | Phase D3: copied authorized `auth.json` into fresh `/tmp/umba-d3-drive/xdg-data/opencode`, engine DB created with 3 credential rows (`google`, `nvidia`, `openrouter`) |
| Migration idempotency | PASS | Migration skipped on subsequent engine restarts; 3 rows remained after restarts |
| Interrupted startup recovery | PARTIAL | Phase D2/D3 `last-exit` recorded `Interrupted` state and app recovered; no simulated crash-in-middle-of-migration test |
| Transaction handling | PASS (unit) | Auth code atomic `WHERE code_used_at IS NULL`, refresh rotation and reuse revocation tested in `desktop-auth.test.ts` |
| Backup excludes encryption key by design | PASS (unit) | `umba/gateway/src/backup.ts:147`, `hardening.test.ts` |
| Key rotation / lost key recovery | BLOCKED | No automated key rotation; losing `UMBA_PROVIDER_ENCRYPTION_KEY` makes stored secrets unrecoverable |

## Failures / Blockers
- **Production**: Postgres superuser default `afstack` must be replaced with managed Postgres credentials before deployment; no automated migration of encrypted secrets across keys.
- **NOT TESTED**: Production-sized Postgres migration, concurrent multi-instance writes, restore drill on real infrastructure (no Docker daemon available locally).

## Safe Procedures
- Never delete production DB or `.encryption-key`; back up DB and separately store the encryption key in a secret manager.
- Verify backup by restoring to an isolated staging path and checking checksums + key decryptability.
