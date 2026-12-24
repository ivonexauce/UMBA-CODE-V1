# Phase D5 — Rollback Plan

All steps are owner-authorized contingencies; none executed.

## 1. Git / GitHub Integration Rollback
- If a PR is opened and needs closure: close the PR (do not delete the feature branch).
- If merged into the target branch: `git revert -m 1 <merge-commit>` and push the revert commit. **Never** reset, force-push, or rewrite history.
- Preserve all worktrees and `docs/evidence/phase-d*/` history.

## 2. Release Publication Rollback
- If a draft/prerelease `v0.0.0-dev-1-rc1` is published: unpublish or delete the draft release in GitHub Releases; remove the tag only if no external consumers exist.
- Retain Phase D3 artifact checksums (`6e02093f...` DMG, `eae0d8ba...` ZIP) to identify exact binaries in circulation.

## 3. Desktop Install Rollback (End User)
- Quit `UMBA CODE Dev`; remove the app from `/Applications` (or the extracted folder); delete only the isolated test profile if disposable. Do not delete user projects or `~/.local/state/opencode/service.json`.
- Reinstall a prior verified artifact by SHA-256.

## 4. Website Rollback (Hostinger — Owner Action)
- Switch Hostinger Web App branch back to the previous known-good commit or redeploy prior committed `services/website/dist/`.
- Clear `UMBA_GATEWAY_ORIGIN` if gateway proxy is unhealthy; verify `/`, `/download`, `/docs/getting-started`, `/models` return HTTP 200.
- No database schema rollback required for the static website.

## 5. Gateway / VPS Rollback (If Deployed Later)
- Restore previous gateway image tag and Postgres snapshot before restarting; verify `/healthz`, `/readyz`, encrypted credential decryptability with `UMBA_PROVIDER_ENCRYPTION_KEY`, and audit log integrity.
- Never roll back a DB migration without checking reversibility; keep the encryption key backed up separately from DB backups.
