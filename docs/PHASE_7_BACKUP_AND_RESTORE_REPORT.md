# Phase 7 — Backup and Restore Drill Report

Date: 2026-12-22 (UTC)
Worktree: `/Users/umbaconsultingengineers/UMBA-CODE-V1-production`
Tool under test: `umba/gateway/src/backup.ts` (`umba-gateway-backup-v1`)
Data scope: isolated temporary copies only. **No production database, no production encryption key and no verified consolidation backup was modified.**

## 1. Verified backup baseline (read-only)

Path: `/Users/umbaconsultingengineers/UMBA-CODE-V1-consolidation-backup-2026-12-22/`

Command: `shasum -a 256 -c SHA256SUMS-BACKUP.txt`

| Check | Result |
|---|---|
| Exit code | 0 |
| Entries OK | 58 |
| Entries failed / missing | 0 |

The backup was read only; nothing was written or overwritten.

## 2. What the gateway backup contains

`createGatewayBackup(dataDir, outputDir)`:

- copies regular files other than `.encryption-key` and SQLite sidecars;
- snapshots SQLite with `VACUUM INTO` (consistent single-file copy, `integrity_check = ok`);
- writes `backup-manifest.json` with format, timestamp, per-file SHA-256/size and SQLite integrity;
- excludes `.encryption-key` and notes that the encryption key must be stored separately in a secret manager.

`restoreGatewayBackup(backupDir, dataDir)`:

- re-verifies the backup (`verifyGatewayBackup`) and refuses invalid manifests, hashes, paths or SQLite integrity;
- refuses non-empty target directories unless `--force` is explicit;
- restores into a staging directory, rechecks SQLite integrity, then atomically renames into place with mode `0700` (files `0600`).

## 3. Defect found and fixed during the drill

The first seeded drill failed with `unable to open database file` (`SQLITE_CANTOPEN`) in `create`.

Root cause: `createGatewayBackup` opened the source database with `new Database(dbPath, { readonly: true })`. The gateway runs SQLite in WAL mode (`umba/gateway/src/db.ts` and the live `umba/gateway/data/umba.sqlite` both report `journal_mode = wal`). After a clean shutdown or checkpoint removes `-wal`/`-shm`, SQLite cannot open a WAL-mode database in read-only mode without an existing `-shm`, because it cannot create one. A read-write connection can attach to the WAL-mode database, and the only statement executed is `VACUUM INTO`, which reads the source and writes the staged snapshot.

Fix (in `umba/gateway/src/backup.ts`): open the source connection read-write, with a comment explaining why; keep `VACUUM INTO` as the only write-path operation.

Regression test added (`umba/gateway/test/hardening.test.ts`): creates a WAL-mode database, checkpoints, closes it, deletes `-wal`/`-shm`, runs backup → verify → restore and asserts the row survives. Gateway suite: **77 pass / 0 fail / 670 expect() calls / 9 files**.

## 4. Drill A — local development data copy + seeded workspace/project/note

Location: `/private/var/folders/t7/1bsxsh6928g1xl6rgqyg_81m0000gn/T/opencode/umba-drill-seeded.7NfWym` (temporary).

Setup:

- copied `umba/gateway/data` to a temporary source directory (local development data, not production);
- appended a synthetic workspace `ws_drill` ("Phase 7 Drill") and project `prj_drill`;
- created `workspaces/ws_drill/notes.txt` with drill content;
- appended a synthetic audit line;
- ran `PRAGMA wal_checkpoint(truncate)` and removed `-wal`/`-shm` to simulate a cleanly stopped gateway.

Commands (from repo root):

```
bun run umba/gateway/src/backup.ts create <tmp>/backup <tmp>/source
bun run umba/gateway/src/backup.ts verify <tmp>/backup
bun run umba/gateway/src/backup.ts restore <tmp>/backup <tmp>/restored
```

Results:

| Step | Exit | Duration |
|---|---|---|
| create | 0 | 0.044 s |
| verify | 0 | 0.027 s |
| restore | 0 | 0.027 s |
| total | 0 | 0.098 s |

Verification:

| Check | Source | Restored |
|---|---|---|
| workspaces / projects / workspace_providers / desktop_auth_flows | 1 / 1 / 0 / 60 | 1 / 1 / 0 / 60 |
| seeded workspace name | Phase 7 Drill | Phase 7 Drill |
| `PRAGMA integrity_check` | ok | ok |
| `audit.jsonl` SHA-256 | matches restored | matches source |
| `umba.sqlite` SHA-256 | matches backup | matches backup |
| `workspaces/ws_drill/notes.txt` | "phase7 restore drill evidence" | identical |
| `.encryption-key` present | yes (source) | **no** (backup and restored) |
| `backup-manifest.json` | present | — |
| manifest file list | 3 files: `audit.jsonl` (27,077 B), `umba.sqlite` (143,360 B), `workspaces/ws_drill/notes.txt` (30 B) | 3 files restored |

The backup directory also contains `backup-manifest.json` (4 files on disk in total). Empty workspace directories under `workspaces/` are copied as directories but only listed files are restored; no file was lost.

## 5. Drill B — encrypted-secret round trip with separate encryption key

Location: `/private/var/folders/t7/1bsxsh6928g1xl6rgqyg_81m0000gn/T/opencode/umba-drill-enc.1NmGbD` (temporary).

Setup: a fully synthetic WAL-mode database containing a table `settings` with one provider-secret value sealed by `encryptSecret()` (`enc:v1:...`), using a randomly generated temporary key supplied via `UMBA_PROVIDER_ENCRYPTION_KEY` (never printed or persisted). No `.encryption-key` file existed. Backup/verify/restore were run, then the restored ciphertext was decrypted in a separate process with the same temporary key, and again with a different random key.

Results:

| Check | Result |
|---|---|
| create / verify / restore exit codes | 0 / 0 / 0 |
| create / verify / restore durations | 0.041 s / 0.028 s / 0.027 s |
| backup manifest files | `audit.jsonl` (22 B), `umba.sqlite` (12,288 B) |
| backup SQLite SHA-256 == restored SQLite SHA-256 | true |
| key file in source / backup / restored | false / false / false |
| decrypt restored value with original temporary key | `DECRYPT_OK` |
| decrypt restored value with wrong key | rejected (`DECRYPT_FAILED`, exit 2) |

This confirms the backup preserves ciphertext integrity and that decryption depends on key custody outside the backup, as designed.

## 6. RPO / RTO evidence

| Metric | Measured in drill | Scope of evidence |
|---|---|---|
| Backup duration | 0.044 s (Drill A), 0.041 s (Drill B) | Synthetic/local dataset (~143 KB SQLite + small workspace tree); **not** production-scale |
| Verify duration | 0.027–0.028 s | Same |
| Restore duration | 0.027 s | Same |
| Data loss within snapshot | None observed (row/file/hash comparisons all matched) | Snapshot consistency only; no continuous replication or WAL shipping exists |
| RPO | Proposed 24 h (daily backup) — **unverified in production** | No production backup schedule, storage, retention, or monitoring is configured in this repository |
| RTO | Proposed 4 h (restore + stack restart + smoke) — **unverified in production** | No production environment was restarted or tested; drill excludes container orchestration, DNS/TLS, gateway engine readiness, and secret-manager retrieval |

The drill proves the backup/restore code path works on isolated data including a realistic WAL-mode clean-shutdown state. It does **not** prove production RPO/RTO, production backup scheduling, off-site encrypted storage, key-custody availability during an incident, or restore of a multi-service stack.

## 7. Operational requirements still owned by the operator

1. Run backups on a schedule against the production data directory (daily plus pre-deployment), storing copies encrypted off-host with retention (proposal: 35 days).
2. Escrow `UMBA_PROVIDER_ENCRYPTION_KEY` separately from backups (secret manager/HSM); without it, encrypted provider/desktop secrets cannot be decrypted.
3. Stop the gateway or quiesce writes during restore; restore into an empty directory (default) or use `--force` only after explicit confirmation.
4. Execute a production-like restore drill in a staging environment and record real RTO including orchestration/restart time.
5. Monitor backup success/failure and alert on missed backups.
6. Keep `.encryption-key`/env keys and raw backups out of Git, logs, and reports.

## 8. Rollback / cleanup

- Drill directories live only under the approved temporary root (`.../opencode/umba-drill-*`) and are not tracked by Git.
- No production data was read for writes, no consolidation backup entry changed (58/58 still OK after drill), and no repository file outside `umba/gateway/src/backup.ts` and `umba/gateway/test/hardening.test.ts` was changed for this workstream.
- Reverting the backup fix restores prior behavior (read-only source open); the regression test then fails on WAL-mode databases without sidecar files, which is the condition the fix addresses.
