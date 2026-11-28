---
name: commit-helper
description: Format and validate paseo-openspec emoji/category commit messages and SPDX AGPL-3.0-or-later headers; commit only explicitly authorized task-owned paths.
---

# Commit Helper

Use `node tools/commit-helper.mjs` for read-only category suggestions, SPDX header checks, and message validation. Inspect `git status` and `git diff` before staging. Preserve unrelated work and never add secrets or local-only ignored files (`TODO.md`, `PUBLISHING.md`, `.env*`). A coding request alone is never commit or push authorization.

## Commit Format

```text
<emoji> <category>: <concise title>

[Optional body explaining what changed and why it matters]
```

First line must be 10–100 characters and start with one of these categories (with Keep a Changelog mapping):

| Emoji | Category | Use for | CHANGELOG |
|---|---|---|---|
| `✨` | `feat` | New plugin capability or user-facing feature | Added |
| `🔧` | `fix` | Bug fix in any runtime layer | Fixed |
| `🖥️` | `client` | React Native UI, views, graph, timeline, styles | Changed |
| `⚙️` | `server` | Daemon scan, parser, git dates, validator, watcher | Changed |
| `🧩` | `shared` | Zod RPC/subscription contracts, pure layout/graph math | Changed |
| `🧪` | `test` | Fixtures and tests (`server/*.test.ts`, `tools/*.test.mjs`) | Changed |
| `📝` | `docs` | `AGENTS.md`, `README.md`, `CHANGELOG.md`, skills/agents | Changed |
| `📦` | `ci` | Workflows, `package.json`, `paseo-plugin.json`, `tools/` | Changed |
| `🔒` | `security` | Path traversal, input validation, read-only/license checks | Security |

## Workflow

1. Suggest category from diff (read-only):
   `node tools/commit-helper.mjs --suggest`
2. Check SPDX headers (`// SPDX-License-Identifier: AGPL-3.0-or-later`):
   `node tools/commit-helper.mjs --check-headers`
   (Only if missing headers need to be added: `node tools/commit-helper.mjs --fix-headers <paths...>`)
3. Validate the proposed message before committing:
   `node tools/commit-helper.mjs --validate --message "✨ feat: add cross-IDE agent harness"`
4. Only when explicitly authorized by the user:
   - Run `safe-commit` checks first.
   - Stage explicit task-owned paths (`git add <path1> <path2> ...` — never `git add -A`).
   - Run `git commit -m "..."` (or `-m title -m body`).
   - Never push, tag, or create a release unless separately authorized.
