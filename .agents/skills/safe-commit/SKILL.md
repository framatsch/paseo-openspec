---
name: safe-commit
description: Run pre-commit validation (typecheck, server/tool tests, client cross-platform audit, SPDX headers, diff check) and prepare a scoped commit only when explicitly authorized.
---

# Safe Commit

Run every check below before any authorized commit. Report blockers rather than bypassing or skipping checks.

1. **Scope & cleanliness**:
   Run `git status --short` and `git diff --check`. Identify task-owned files, preserve unrelated user changes, and confirm no secrets or ignored local files are staged.
2. **Typecheck**:
   Run `npm run typecheck` (verifies client without Node/DOM and server with Node).
3. **Tests**:
   Run `npm test && npm run test:tools`.
4. **Paseo client & layout audit**:
   Run `npm run audit:client` (checks React Native cross-platform rules in `client/` and `index.client.tsx` and verifies no stray modules at the repo root).
5. **License headers & trademark**:
   Run `node tools/commit-helper.mjs --check-headers` and confirm `// SPDX-License-Identifier: AGPL-3.0-or-later` on every `.ts`, `.tsx`, and `.mjs` file. Confirm no "spek" trademark references exist.
6. **Manifest check**:
   Confirm `paseo-plugin.json` (`id`, `name`, `description`, `requirements.paseo`) matches the APIs used.
7. **Commit (only if explicitly authorized)**:
   Load `commit-helper`, validate the message with `node tools/commit-helper.mjs --validate --message "..."`, stage explicit task-owned paths (`git add <paths...>`), and commit. No push, tag, or release is implied.
