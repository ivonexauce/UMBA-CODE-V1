# GitHub Contributor Statistics Audit

Date: 2026-12-17 (UTC; 2026-12-18 local)
Repository: `ivonexauce/UMBA-CODE-V1`
Default branch: `main`

## 1. Initial contributor count

The owner reported that the GitHub repository homepage still displayed approximately **1,166 contributors** after `main` was rewritten to eight commits authored and committed by `ivonexauce`.

The exact historical 1,166 figure was not present in the repository page HTML fetched during this audit. Immediately after the history rewrite, however, the REST contributors endpoint was still serving a cached upstream contributor list (for example `Hona` 5437, `rekram1-node` 3569, `kitlangton` 3434, `thdxr` 3189, `opencode-agent[bot]` 2881). That cached list spanned multiple pages and matched the scale of the upstream OpenCode contributor corpus, not the rewritten repository.

## 2. Repository homepage observation

- Current `https://github.com/ivonexauce/UMBA-CODE-V1` page HTML: **0** occurrences of `1166` or `1,166`, **0** occurrences of `Hona`, `rekram1-node`, `kitlangton`, or `thdxr`; only `ivonexauce` appears as an account in the page data.
- An in-browser load of the repository homepage confirmed `1166` and the old contributor names were absent from the rendered document text and HTML.
- The rendered homepage initially showed the GitHub skeleton placeholders for the Contributors and Languages sidebar sections in raw HTML (loaded progressively). The stale 1,166 display was therefore a cached/indexed GitHub-side contributor data issue, not content rendered from the current `main` tree.

## 3. GitHub API results

Repository metadata (`GET /repos/ivonexauce/UMBA-CODE-V1`):

- `id`: `1500908647`
- `full_name`: `ivonexauce/UMBA-CODE-V1`
- `default_branch`: `main`
- `visibility`: `public`
- `fork`: `false`, `parent`: `null`, `source`: `null`
- `license`: `MIT`
- `pushed_at`: `2026-12-17T19:44:00Z`
- `updated_at`: `2026-12-17T19:28:03Z`

Contributors API after refresh (`GET /repos/ivonexauce/UMBA-CODE-V1/contributors?per_page=100&anon=1`, verified at `2026-12-17T22:27:35Z`):

| Type | Login | ID | Contributions |
| --- | --- | --- | --- |
| User | `ivonexauce` | `84311415` | `8` |

Total contributors returned: **1**.

Before GitHub refreshed its legacy contributor cache, the same endpoint returned stale upstream authors with an ETag (`W/"e252aa6f4bd7ea3c012751a610ee085d39ae7ffee5f5dc43c649f852bfa82ada"`), `Last-Modified: Thu, 17 Dec 2026 19:28:03 GMT`, and a paginated upstream list. The refreshed response has ETag `W/"1fe154db67e62cb39b0df634532eda2345b1b134f891a903d59bc651acf55c1e"` and only `ivonexauce`.

For comparison, the upstream `anomalyco/opencode` contributors API currently paginates to 1,121 pages at `per_page=1&anon=1`, confirming the old cached list came from the upstream contributor corpus rather than from the rewritten `main`.

## 4. Statistics API results

`GET /repos/ivonexauce/UMBA-CODE-V1/stats/contributors`:

- Earlier in the refresh cycle it returned HTTP `202 Accepted` while GitHub recalculated statistics.
- Once recalculated it returned only: `ivonexauce total=8` (8 commits in the current week).

`GET /repos/ivonexauce/UMBA-CODE-V1/stats/participation`:

- Returned a 52-week array of zeros at the time of checking. This is a separate GitHub statistics cache and does not affect the contributor list or commit history.

## 5. Actual published commit count

`GET /repos/ivonexauce/UMBA-CODE-V1/commits?sha=main&per_page=100` returns exactly **8 commits** at audit baseline, forming a single linear root-to-head chain. No upstream commits are reachable from `main`.

After the single follow-up README logo/audit-document commit described in section 10, the published chain contains **9 commits**, preserving the original eight commits unmodified.

## 6. Author and committer verification

All eight baseline commits have identical author and committer identity:

- Name: `ivonexauce`
- Email: `84311415+ivonexauce@users.noreply.github.com`
- GitHub-linked author: `ivonexauce`
- GitHub-linked committer: `ivonexauce`
- `Co-authored-by` / `Signed-off-by` trailers: none

| Commit | Parents | Author = Committer | Subject |
| --- | --- | --- | --- |
| `84447dc6366b6dce523b27f3176fdf6747abbc56` | none (root) | `ivonexauce <84311415+ivonexauce@users.noreply.github.com>` | `chore(branding): rebrand OpenCode as UMBA CODE` |
| `9ebb31c95fdb42bf2bde64869efee15809d1b949` | `84447dc636…` | same | `feat(gateway): add BackAI-authenticated gateway, console, and tests` |
| `252f85b542aac81e1954b82bbbc5e84e00280551` | `9ebb31c95f…` | same | `feat(deploy): add minimal BackAI compose overlay and gateway image` |
| `c6a52e35c57033e9d86421161079345dc9df9cf9` | `252f85b542…` | same | `docs: document UMBA CODE architecture, integration, deployment, and security` |
| `cb6a76e8cefe0f1a000d9ce50996cf72c7e63d08` | `c6a52e35c5…` | same | `docs: record final verification results` |
| `f702553b60a0d245a68c638b5c575c7effeefcaf` | `cb6a76e8ce…` | same | `docs: reflect clean ivonexauce-authored history` |
| `11be55cbb82621846bac9d44a37c1d6334eadd0b` | `f702553b60…` | same | `fix(license): attribute UMBA CODE to ivonexauce and set repository metadata` |
| `1be54b890c5eba7bbfbbe5f5212009076af552d8` | `11be55cbb8…` | same | `docs: add contributor attribution` |

Local `main`, local `origin/main`, and remote `refs/heads/main` all matched `1be54b890c5eba7bbfbbe5f5212009076af552d8` at baseline.

## 7. Branch and tag verification

`git ls-remote --heads --tags origin` at baseline returned exactly one ref:

- `1be54b890c5eba7bbfbbe5f5212009076af552d8  refs/heads/main`

There are no remote tags and no other remote branches. Old upstream history is not reachable from any remote ref. Locally, `upstream-history` remains at `0d1ffab9acf5fd21a0d8dd7c1e1e151274339b18` and is intentionally not pushed; the `upstream` remote points to `anomalyco/opencode`.

## 8. Caching investigation

- **Stale REST contributor response:** Confirmed. The endpoint returned the old upstream author list with `Cache-Control: private, max-age=60, s-maxage=60`, even though the current `main` commits and `/stats/contributors` showed only `ivonexauce`.
- **Stale statistics calculation:** Confirmed transiently. `/stats/contributors` returned HTTP 202 while recalculating, then resolved to only `ivonexauce` (first 7, then 8 commits as commits were added).
- **Stale homepage display:** Consistent with the stale contributor cache/index; the live page HTML and browser render currently contain no `1166` and no old contributor names.
- **Actual contributor count from reachable history:** 1 (`ivonexauce`) at baseline.
- **Unexpected branches/tags:** None on the remote.
- **Attribution error:** None; all commits are GitHub-linked to `ivonexauce`.
- **GitHub profile contribution graph:** Separate surface from the repository contributor list and not used for this diagnosis.
- **Profile/repository page render:** After refresh, the repository contributors graph page `/graphs/contributors` contains only `ivonexauce` and none of the old upstream names.

## 9. Root cause

GitHub's legacy repository contributor cache/index continued to serve statistics derived from the pre-rewrite upstream OpenCode history after `main` was force-replaced and the other remote refs were removed. Local Git commands, normal pushes, and new commits do not synchronously purge that GitHub-side cache. Once GitHub refreshed its contributor index, all reachable-history surfaces (`/contributors`, `/stats/contributors`, and `/graphs/contributors`) reflected the actual rewritten history: the sole contributor `ivonexauce`.

## 10. Changes made

No history rewrite, force-push, remote-ref deletion, repository visibility change, or GitHub API mutation was used for the contributor investigation.

One necessary follow-up commit was made after the user explicitly reported the broken README logo on GitHub:

- Replaced the README banner assets with compact 784×176 PNGs (`.github/assets/logo-ornate-light.png`, `.github/assets/logo-ornate-dark.png`) and updated `README.md` plus localized README files to reference them.
- Removed the 222 KB SVG banner files whose embedded base64 light mark was invalid: `packages/identity/mark-light.svg` had a duplicate `height` attribute, which broke the light-theme logo image in browsers/GitHub.
- Fixed the duplicate attribute in `packages/identity/mark-light.svg` and updated `docs/BRANDING_CHANGES.md`.
- Added this audit document: `docs/GITHUB_CONTRIBUTOR_STATISTICS_AUDIT.md`.

This follow-up commit does not modify any of the original eight commits.

## 11. Changes deliberately not made

- Did not rewrite or force-push `main`.
- Did not delete or recreate the repository or `main`.
- Did not delete remote branches/tags (none existed).
- Did not delete local `upstream-history`.
- Did not modify `LICENSE`, `NOTICE`, or upstream attribution.
- Did not change repository visibility.
- Did not mutate GitHub repository settings or contributor data through the API.
- Did not alter valid commit authorship or add fake attribution.

## 12. Final contributor count

Current verified API result after cache refresh: **1 contributor**, `ivonexauce`.

- Baseline published history: 8 commits, all authored/committed by `ivonexauce` (`/contributors` contributions = 8, `/stats/contributors` total = 8).
- After the single follow-up README/audit commit: 9 commits, all authored/committed by `ivonexauce` (the follow-up commit is also by `ivonexauce`).

## 13. Whether GitHub Support is required

Not required based on current verified state: the contributor API, statistics API, contributor graph page, and repository page no longer show the old upstream contributor list or 1,166. If a browser still displays the old count, hard-refresh the browser page. If GitHub later regresses to serving stale contributor statistics for this repository, open a GitHub Support request asking for contributor statistics/cache recalculation, referencing repository ID `1500908647`, branch `main`, and the current verified API output.

## 14. Remaining actions

- None required for the contributor discrepancy; GitHub's cache has refreshed and verified state matches the rewritten history.
- Keep the follow-up logo commit on `main` as a normal fast-forward commit (do not amend or rewrite prior commits).
- If UI staleness reappears, capture a fresh `/contributors` response header and `/stats/contributors` output and escalate to GitHub Support.
