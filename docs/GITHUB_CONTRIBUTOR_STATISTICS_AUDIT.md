# GitHub Contributor Statistics Audit

Date: 2026-12-17 (UTC; 2026-12-18 local)
Repository: `ivonexauce/UMBA-CODE-V1` (repository ID `1500908647`)
Default branch: `main`

## 1. Initial contributor count

The owner reported that the GitHub repository homepage still displayed approximately **1,166 contributors** after `main` was rewritten to eight commits authored and committed by `ivonexauce`.

During this audit the homepage sidebar displayed **1,167** contributors (`Contributors 1,167 (1,167) + 1,153 contributors`) with the old upstream avatars. The count is therefore still stale on the GitHub repository homepage as of the latest check (`2026-12-17T22:38Z`).

Immediately after the history rewrite, the REST contributors endpoint was also still serving a cached upstream contributor list (for example `Hona` 5437, `rekram1-node` 3569, `kitlangton` 3434, `thdxr` 3189, `opencode-agent[bot]` 2881). That cached list spanned multiple pages and matched the scale of the upstream OpenCode contributor corpus, not the rewritten repository.

## 2. Repository homepage observation

- The repository homepage HTML shell does not embed the contributor data directly; it contains a loading skeleton for the Contributors sidebar. The sidebar is loaded asynchronously from `GET https://github.com/ivonexauce/UMBA-CODE-V1/_sidebar` with `Accept: application/json`.
- A direct request to `/_sidebar` at `2026-12-17T22:38:54Z` (HTTP 200, `cache-control: no-cache`, ETag `W/"237e6a62782a4e829a54361364967f08"`) returned:
  - `"contributorCount": 1167`
  - a contributor list beginning with `Hona`, `rekram1-node`, `kitlangton`, `thdxr`, `opencode-agent[bot]`, `adamdotdevin`, `actions-user`, `Brendonovich`, `iamdavidhill`, `jlongster`, `fwang`, `nexxeln`.
- An incognito-cache-busted browser load of `https://github.com/ivonexauce/UMBA-CODE-V1` rendered the sidebar as `Contributors 1,167 (1,167) + 1,153 contributors`, with the old upstream avatars.
- This homepage sidebar data is therefore **confirmed stale**: it reports 1,167 contributors even though the only reachable contributor in `main` is `ivonexauce`.

## 3. GitHub API results

Repository metadata (`GET /repos/ivonexauce/UMBA-CODE-V1`):

- `id`: `1500908647`
- `full_name`: `ivonexauce/UMBA-CODE-V1`
- `default_branch`: `main`
- `visibility`: `public`
- `fork`: `false`, `parent`: `null`, `source`: `null`
- `license`: `MIT`
- `pushed_at`: `2026-12-17T22:31:54Z`
- `updated_at`: `2026-12-17T19:28:03Z`

Contributors API (`GET /repos/ivonexauce/UMBA-CODE-V1/contributors?per_page=100&anon=1`) after GitHub refreshed this endpoint, verified at `2026-12-17T22:40:23Z`:

| Type | Login | ID | Contributions |
| --- | --- | --- | --- |
| User | `ivonexauce` | `84311415` | `8` |

Total contributors returned: **1**.

Before GitHub refreshed this endpoint, it returned stale upstream authors with an ETag (`W/"e252aa6f4bd7ea3c012751a610ee085d39ae7ffee5f5dc43c649f852bfa82ada"`), `Last-Modified: Thu, 17 Dec 2026 19:28:03 GMT`, and a paginated upstream list. The refreshed response has ETag `W/"1fe154db67e62cb39b0df634532eda2345b1b134f891a903d59bc651acf55c1e"` and only `ivonexauce` (its per-contributor count was cached at 8 while the 9th commit was newer; see sections 4, 5, and 12).

For comparison, the upstream `anomalyco/opencode` contributors API currently paginates to 1,121 pages at `per_page=1&anon=1`, confirming the old cached list came from the upstream contributor corpus rather than from the rewritten `main`.

## 4. Statistics API results

`GET /repos/ivonexauce/UMBA-CODE-V1/stats/contributors`:

- Earlier in the refresh cycle it returned HTTP `202 Accepted` while GitHub recalculated statistics.
- Verified at `2026-12-17T22:40Z`: only `ivonexauce total=9` (9 commits in the current week).

`GET /repos/ivonexauce/UMBA-CODE-V1/graphs/contributors-data`:

- Verified at `2026-12-17T22:39Z`: a single-element array containing only `ivonexauce` (`id` 84311415, `total` 9, 9 weekly commits).

`GET /repos/ivonexauce/UMBA-CODE-V1/stats/participation`:

- Returned a 52-week array of zeros at the time of checking. This is a separate GitHub statistics cache and does not affect the contributor list or commit history.

## 5. Actual published commit count

`GET /repos/ivonexauce/UMBA-CODE-V1/commits?sha=main&per_page=100` returns exactly **8 commits** at audit baseline, forming a single linear root-to-head chain. No upstream commits are reachable from `main`.

After the follow-up README logo/audit-document commit (`68c1138a8f`) described in section 10, the published chain contained **9 commits**, preserving the original eight commits unmodified. A second documentation-only commit correcting this audit report brings the chain to **10 commits**, again without modifying the original eight.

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

The follow-up commit `68c1138a8f` (and the documentation correction commit that contains this report update) has the same author and committer identity. Local `main`, local `origin/main`, and remote `refs/heads/main` matched `68c1138a8f` before the documentation correction commit. GitHub reports both author and committer as linked to `ivonexauce`.

## 7. Branch and tag verification

`git ls-remote --heads --tags origin` returns exactly one ref:

- `68c1138a8fbabaee02ca465627a657807668633b  refs/heads/main` (before the documentation correction commit)

There are no remote tags and no other remote branches. Old upstream history is not reachable from any remote ref. Locally, `upstream-history` remains at `0d1ffab9acf5fd21a0d8dd7c1e1e151274339b18` and is intentionally not pushed; the `upstream` remote points to `anomalyco/opencode`.

## 8. Caching investigation

- **Stale REST contributor response:** Confirmed initially; resolved on GitHub's side after refresh. The endpoint now returns only `ivonexauce`.
- **Stale statistics calculation:** Confirmed transiently. `/stats/contributors` returned HTTP 202 while recalculating, then resolved to only `ivonexauce` (first 7, then 8, then 9 commits as commits were added).
- **Stale homepage sidebar data:** **Confirmed still present.** The repository page's asynchronous `/_sidebar` response returns `contributorCount: 1167` and old upstream contributor logins, even with cache-busting request headers, while the REST API, statistics API, and contributor graph data all report only `ivonexauce`.
- **Actual contributor count from reachable history:** 1 (`ivonexauce`).
- **Unexpected branches/tags:** None on the remote.
- **Attribution error:** None; all commits are GitHub-linked to `ivonexauce`.
- **GitHub profile contribution graph:** Separate surface from the repository contributor list and not used for this diagnosis.
- **Contributor graph page:** `/graphs/contributors` HTML and `/graphs/contributors-data` JSON contain only `ivonexauce` and none of the old upstream names.

## 9. Root cause

GitHub's repository sidebar contributor summary is still served from a cached/indexed contributor record derived from the pre-rewrite upstream OpenCode history (or the earlier full-history push prior to the `main` rewrite). Local Git commands, normal pushes, and repository API refreshes do not synchronously purge this GitHub-side sidebar cache. The reachable Git history, REST contributors endpoint, statistics endpoint, and contributors graph have all recalculated to the sole contributor `ivonexauce`, but the repository homepage sidebar still displays the stale upstream-derived count of 1,167 and old upstream avatars.

The issue is therefore a GitHub-side cache/index invalidation problem requiring GitHub Support to recalculate/purge the repository contribution sidebar cache. It is not caused by remote refs, commit attribution, `LICENSE`/`NOTICE` metadata, or the local repository state.

## 10. Changes made

No history rewrite, force-push, remote-ref deletion, repository visibility change, or GitHub API mutation was used for the contributor investigation.

One necessary follow-up commit was made after the user explicitly reported the broken README logo on GitHub:

- Replaced the README banner assets with compact 784×176 PNGs (`.github/assets/logo-ornate-light.png`, `.github/assets/logo-ornate-dark.png`) and updated `README.md` plus localized README files to reference them.
- Removed the 222 KB SVG banner files whose embedded base64 light mark was invalid: `packages/identity/mark-light.svg` had a duplicate `height` attribute, which broke the light-theme logo image in browsers/GitHub.
- Fixed the duplicate attribute in `packages/identity/mark-light.svg` and updated `docs/BRANDING_CHANGES.md`.
- Added this audit document: `docs/GITHUB_CONTRIBUTOR_STATISTICS_AUDIT.md`.
- Verified the fixed README logo on GitHub in the browser: the `<img alt="UMBA CODE">` loaded from `/ivonexauce/UMBA-CODE-V1/raw/main/.github/assets/logo-ornate-light.png` with `complete: true`, `naturalWidth: 784`, `naturalHeight: 176`.

A second documentation-only commit updated this audit document to record that the repository homepage sidebar cache remained stale after the API endpoints refreshed. These follow-up commits do not modify any of the original eight commits.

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

State at latest verification (`2026-12-17T22:40Z`):

- **Reachable history:** 1 contributor, `ivonexauce` (9 commits at that time; 10 after the documentation correction commit). All commits are authored and committed by `ivonexauce` and GitHub-linked to `ivonexauce`.
- **GitHub REST contributors API:** lists only `ivonexauce`.
- **GitHub statistics API / contributor graph data:** only `ivonexauce` (`total=9` at that time).
- **GitHub repository homepage sidebar:** still displays **1,167 contributors** (`+ 1,153 contributors`) and old upstream avatars from the stale `/_sidebar` response.

## 13. Whether GitHub Support is required

**Yes.** The homepage sidebar cache is a GitHub-side surface that local Git operations cannot purge. GitHub Support is required to request recalculation/removal of the stale contributor sidebar cache for repository ID `1500908647`.

Suggested GitHub Support request:

> Subject: Stale repository contributor sidebar cache after history rewrite — ivonexauce/UMBA-CODE-V1
>
> Repository: `ivonexauce/UMBA-CODE-V1` (repository ID `1500908647`, public, default branch `main`)
>
> The repository's `main` branch now contains only clean commits authored and committed by `ivonexauce` (original 8 commits plus 1–2 documentation/logo follow-up commits by `ivonexauce`). There are no other remote branches or tags (`git ls-remote --heads --tags origin` returns only `refs/heads/main`).
>
> The GitHub REST contributors API (`/repos/ivonexauce/UMBA-CODE-V1/contributors`), statistics API (`/stats/contributors`), and contributor graph data (`/graphs/contributors-data`) all report only `ivonexauce` as a contributor. However, the repository homepage Contributors sidebar still displays 1,167 contributors with old upstream contributors because `GET /ivonexauce/UMBA-CODE-V1/_sidebar` still returns `"contributorCount": 1167` and old upstream contributor logins (Hona, rekram1-node, kitlangton, thdxr, etc.).
>
> This stale homepage contributor count/data appears to be cached from a previous full upstream history that was replaced before publishing the clean history. Please purge/recalculate the cached repository contributor sidebar data for repository ID `1500908647` so the homepage shows only the current contributor `ivonexauce`.
>
> Current verified API output: `/contributors` returns only `ivonexauce` (id `84311415`); `/stats/contributors` returns only `ivonexauce` (total 9 at time of check); `/graphs/contributors-data` returns only `ivonexauce` (total 9). The stale `/_sidebar` endpoint still returns `"contributorCount": 1167`.

Do not claim the homepage is fixed until GitHub Support refreshes or purges the cache and a fresh check of `/_sidebar` returns a contributor count consistent with `main`.

## 14. Remaining actions

- Submit the GitHub Support request above (or open a GitHub Support ticket at `https://support.github.com/contact`) with repository ID `1500908647` and the evidence from sections 2–4.
- After GitHub Support responds or the cache refreshes, re-verify `GET https://github.com/ivonexauce/UMBA-CODE-V1/_sidebar` returns a contributor count of 1 with only `ivonexauce`, and re-check the rendered homepage sidebar.
- No further Git history rewrites, force-pushes, or remote-ref deletions are needed or authorized.
- Keep the README logo and audit-document follow-up commits on `main` as normal fast-forward commits (do not amend or rewrite prior commits).
