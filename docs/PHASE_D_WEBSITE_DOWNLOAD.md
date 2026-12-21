# UMBA CODE V1 — Phase D: Website Download Centre

**Product:** UMBA CODE — AI-powered engineering workspace, built on OpenCode  
**Phase:** D — Desktop-first product delivery  
**Date:** 2026-12-21  
**Worktree / branch:** `UMBA-CODE-V1-working` on `feature/phase-d-desktop-delivery`  
**Status:** Website download integration planned; no artifacts available yet to link  

---

## 1. Current website state

| Item | Value |
|------|-------|
| Website URL | `https://code.umbaconsulting.com` |
| Live branch | `feature/umba-code-website` @ `b9e9eb7816` |
| Candidate branch | `website-release-phase2` @ `7cad05dc6f` |
| Hostinger deployment | Auto-deploys on push to `feature/umba-code-website` |
| `UMBA_GATEWAY_ORIGIN` | Unset (live `/api/*` returns `503 GATEWAY_NOT_CONFIGURED`) |
| Build command | `None` (Hostinger publishes committed `dist/`) |
| Root directory | `services/website` |
| Runtime | Bun 22.x |
| Output directory | `dist` |
| Entry file | `server.mjs` |

The candidate `7cad05dc6f` is **1 commit ahead** of live and has **not been pushed**. No push or deploy has been performed.

## 2. Download Centre requirements (Phase D)

| Requirement | Status |
|-------------|--------|
| Official UMBA CODE branding | Planned |
| Clear platform selection (macOS, Windows, Linux) | Planned |
| Automatic platform detection | Planned (existing `src/lib/releases.ts`) |
| Manual download choices | Planned |
| Version number | PENDING (no artifacts yet) |
| Release date | PENDING |
| Installer architecture (arm64, x64) | PENDING |
| File size | PENDING |
| SHA-256 verification information | PENDING |
| System requirements | Planned |
| Installation instructions | Planned |
| Release notes | Planned |
| Unsupported-platform explanation | Planned |
| UMBA Account sign-in guidance | Planned (but live auth not available in Phase D) |

## 3. What is needed before website integration

1. **Built and verified macOS Apple Silicon artifacts** (DMG + ZIP + SHA-256) — IN PROGRESS
2. **Version number and release notes** — to be determined
3. **Download URLs** — must point to actual release artifacts (GitHub Releases or direct links)
4. **Human approval** to update website and/or deploy to Hostinger

## 4. What is NOT done in Phase D (website)

- ❌ No push to `feature/umba-code-website` (Hostinger auto-deploys)
- ❌ No Hostinger configuration change
- ❌ No DNS change
- ❌ No public GitHub release publication
- ❌ No fabricated download URLs or version numbers

## 5. Evidence location

Website download centre source: `services/website/src/pages/Download.tsx` and `services/website/src/lib/releases.ts`
