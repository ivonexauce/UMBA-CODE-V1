# Contributing (UMBA CODE V1)

See the repository root [`CONTRIBUTING.md`](../CONTRIBUTING.md) for upstream OpenCode contribution
rules and licensing. In addition, for UMBA CODE changes:

## Workflow

- Create a focused feature/fix branch from the appropriate base; do not force-push, amend, rewrite
  history, or merge without authorization.
- Never commit secrets, `.env` files, or content under `.umba/` (gitignored). Run
  `git status --short` and review the diff before committing.
- Use conventional commit messages: `type(scope): summary` (`feat`, `fix`, `docs`, `chore`,
  `refactor`, `test`).
- Preserve upstream OpenCode and BackAI attribution/licensing and existing UMBA branding identifiers.

## Checks

Run from package directories, not the repository root:

```bash
cd umba && bun test                          # gateway + desktop plugin/release tests
cd packages/core && bun test test/permission.test.ts test/tool-shell.test.ts
cd packages/desktop && bash scripts/guardrails.sh
cd umba/tests/updater-trust && cargo test
```

Website changes live in the `feature/umba-code-website` worktree:

```bash
cd services/website && bun run build
```

Rebuild and commit `services/website/dist` with source changes (Hostinger deploys the committed
`dist` without a build command), then verify live routes/headers and viewports 375×812, 768×1024,
1280×800, 1440×900, 1920×1080.

## Security

- Do not add shell execution, credential logging, or literal `innerHTML`/`eval` patterns.
- Cookie-authenticated mutations must keep exact same-origin `Origin` checks; bearer requests
  must never fall back to cookies on invalid tokens.
- New credential storage must use `encryptSecret`/`decryptSecret` (AES-256-GCM) and never return
  raw secrets in responses.
- Report security issues privately as described in [`SECURITY.md`](../SECURITY.md) /
  [`docs/SECURITY.md`](SECURITY.md).
