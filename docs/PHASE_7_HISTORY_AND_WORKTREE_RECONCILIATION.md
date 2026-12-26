# Phase 7 — History and Worktree Reconciliation

Date: 2026-12-22
Method: read-only Git inspection plus GitHub API read-only queries. No reset, clean, force-checkout, branch deletion, history rewrite or worktree deletion was performed.

---

## 1. `.github/` checkout inconsistency investigation

Phase 6 recorded that `.github/` and `SECURITY.md` existed in the git tree but were not checked out in the working tree. The investigation below tests every plausible cause against the actual `production-hardening` worktree.

| Hypothesis | Check | Result |
|---|---|---|
| Sparse checkout | `git config --get core.sparseCheckout` / `core.sparseCheckoutCone` | Both unset; no `.git/info/sparse-checkout` in the worktree |
| Worktree-specific checkout | Worktree `gitdir` → `.git/worktrees/UMBA-CODE-V1-production`; `HEAD` = `b6769025af`; `logs/HEAD` shows normal commits since worktree creation | Normal linked worktree, no sparse/filter config |
| Index inconsistency | `git status --porcelain -- .github SECURITY.md` | Empty output (clean) |
| Skip-worktree / assume-unchanged bits | `git ls-files -v .github SECURITY.md` | Every entry is `H` (cached, normal); none `S` or lower-case |
| Ignore rules | `git check-ignore -v .github SECURITY.md` | No matching ignore rule |
| Case sensitivity / wrong path | `ls -la .github`, `ls -la SECURITY.md`; `find .github -type f \| wc -l` | Directory exists with 112 files; `SECURITY.md` exists at worktree root |
| Content mismatch | `git diff --name-only HEAD -- .github SECURITY.md` | 0 files differ |
| Different worktree being inspected | Other worktrees also contain `.github`; primary worktree (`UMBA-CODE-V1`) is on `phase4-chrome-extension` | All four worktrees have `.github` present |
| Stale state in Phase 6 | File mtimes in `production-hardening` are `2026-12-20 22:52`; worktree reflog shows it was checked out then, before the Phase 6 run (2026-12-22) | Phase 6 finding is not reproducible against the current tree |

**Conclusion:** `.github/` (112 files) and `SECURITY.md` are fully checked out, tracked, visible and byte-identical to `HEAD` in `production-hardening`. No sparse-checkout, skip-worktree, case, ignore, or index defect exists. The working tree is consistent with the branch. No repair was required, and none was made. Phase 6's report was inaccurate for this worktree (most likely an inspection of the wrong path). This report records the correction; the Phase 6 files were left untouched as historical records.

Verification commands and outputs (baseline):

```
$ find .github -type f | wc -l
112
$ git ls-files .github | wc -l
112
$ git diff --name-only HEAD -- .github SECURITY.md | wc -l
0
$ git status --porcelain -- .github SECURITY.md | wc -l
0
$ git ls-files -v .github SECURITY.md | grep -v '^H ' | wc -l
0
```

## 2. Branch lineage reconciliation

```
main (78bd910eb3)
 └─ desktop-first (227951cd02)                         [4 commits]
     └─ phase3 / phase4-chrome-extension (f9ce7de3cc)  [9 more commits]
         ├─ production-hardening (b6769025af)          [12 more commits]
         │    └─ (new) feature/umba-code-website-production-readiness
         └─ website-release-phase2 (7cad05dc6f)        [9 more commits]
```

Verified with `git rev-list --left-right --count`:

- `main...production-hardening` → `0 26`
- `main...website-release-phase2` → `0 23`
- `website-release-phase2...production-hardening` → `9 12`
- `production-hardening...main` → `0` commits only on production-hardening side? No: main has 0 commits that production-hardening lacks.

`git merge-base main website-release-phase2` = `78bd910eb3` (main tip); `main` is a strict ancestor of both branches, so neither branch has discarded upstream `main` commits.

### Integration direction decision

- `production-hardening` contains all of `main` plus the production hardening work (security, gateway, release, signing job, Windows packaging).
- `website-release-phase2` contains all of `main` plus desktop-first and Phase 3 branding, then the website, but **lacks** the 12 hardening commits.
- Integrating `production-hardening` into the website branch would carry the hardening work into website history, but the resulting branch would still need a PR against `main`. Integrating website into the hardening line keeps the hardened line as the base and makes the diff against `main` the union of both.
- Chosen integration: new branch `feature/umba-code-website-production-readiness` created at `production-hardening` (`b6769025af`), then merge `website-release-phase2` (`7cad05dc6f`) into it. Any conflicts are resolved in favour of retaining both the hardening changes and the website, with tests re-run afterwards.

`production-hardening` itself remains in place and unmodified as a ref. Existing PRs #1 and #2 are left untouched.

## 3. Worktrees — preservation record

4 pre-existing worktrees were present at baseline:

1. `/Users/umbaconsultingengineers/UMBA-CODE-V1` — `phase4-chrome-extension` @ `f9ce7de3cc`
2. `/Users/umbaconsultingengineers/UMBA-CODE-V1-production` — `production-hardening` @ `b6769025af`
3. `/Users/umbaconsultingengineers/UMBA-CODE-V1-website` — `website-release-phase2` @ `7cad05dc6f`
4. `/Users/umbaconsultingengineers/UMBA-CODE-V1-working` — `feature/phase-d1-desktop-build` @ `b463004146`

All four remain. The Phase 7 implementation branch is exercised inside worktree #2 by switching that worktree to the new branch (no new worktree created, no worktree removed). Switching does not move the `production-hardening` branch ref.

Untracked files in worktree #2 before switching: `.umba` symlink, 3 gateway test files, 51 docs. These carried over unchanged when the branch was created and were preserved through all operations. The 2 pre-existing modified files (`umba/gateway/src/db.ts`, `umba/gateway/tsconfig.json`) were carried unchanged and were included in the implementation commits.

## 4. Untracked/rescue history preservation

- `rescue/dangling-f72a606` at `f72a60612f` — untouched.
- `docs/` Phase 1–6 files — untouched (verified by checksum/mtime not being rewritten; they were only read).
- `/Users/umbaconsultingengineers/UMBA-CODE-V1-consolidation-backup-2026-12-22/` — untouched.
- `UMBA-CODE-V1-release-artifacts/` — untouched.

## 5. Remote history

No force-push, no history rewrite, no tag changes, no branch deletions. The Phase 7 branch push (when performed) is a fast-forward creation of a new remote branch only.

## 6. PRs #1 and #2

Both remain open and unchanged at baseline. They are historical feature PRs against `desktop-first` and `main`; Phase 7 does not modify, close, or merge them.
