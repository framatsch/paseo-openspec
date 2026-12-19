# AGENTS.md — OpenSpec Viewer (`paseo-openspec`)

Generic project instructions for all coding agent IDEs (**Antigravity `agy`**, **Claude Code**, **OpenCode**).
`CLAUDE.md` delegates here via `@AGENTS.md`.

## 1. Project Overview

Read-only [OpenSpec](https://github.com/Fission-AI/OpenSpec) viewer built as a native [Paseo](https://paseo.sh) plugin:

- **Plugin ID**: `openspec-viewer` (`paseo-plugin.json`)
- **Package**: `paseo-openspec-viewer` (`package.json`)
- **License**: `AGPL-3.0-or-later`
- **Minimum Paseo version**: `requirements.paseo: ">=0.18.0"`
- **Local checklist**: `TODO.md` (when present locally; work through open items top-down and keep verified state accurate)

## 2. Commands

```bash
npm install                               # dev dependencies for typecheck/tests only; Paseo supplies runtime modules
npm run typecheck                         # client (no Node, no DOM) + server (Node)
npm test                                  # parser/scan/overlaps tests (server/*.test.ts)
npm run test:tools                        # helper CLI unit tests (tools/*.test.mjs)
npm run audit:client                      # cross-platform client & root-layout audit
node tools/commit-helper.mjs --check-headers
paseo plugin install "$PWD"               # first install from local workspace into local daemon
paseo plugin reload openspec-viewer       # reload after edits (never restart daemon)
paseo plugin ls                           # verify "running" status
paseo plugin logs openspec-viewer       # inspect subprocess stdout/stderr & errors
```

Always run `npm run typecheck && npm test && npm run audit:client` before every reload or commit.

## 3. Source of Truth for the Paseo Plugin API

- Paseo docs: `https://paseo.sh/llms.txt` → plugin pages (`reference.md`, `hooks.md`, `providers.md`, `sidebar-views.md`, `publishing.md`, `migration.md`).
- Local SDK types: `node_modules/@getpaseo/plugin/dist/*.d.ts`.
- Skill reference: `paseo-plugin` (built-in) and `.agents/skills/paseo-dev/SKILL.md`.
- If Paseo docs and this file disagree, the Paseo docs win.

## 4. Architecture & Layout Rules (Enforced by Paseo's Bundler)

Paseo compiles client and server entries into separate bundles and rejects cross-boundary imports (including `import type` and transitive imports):

- **Root directory**: Only `index.client.tsx` and `index.server.ts` may exist as TypeScript entry modules at the plugin root. Any other `.ts`/`.tsx`/`.js`/`.jsx` module at the root causes a Paseo compile error.
- **`client/`**: May import ONLY `@getpaseo/plugin`, `@getpaseo/plugin/client`, `@getpaseo/plugin/client/ui`, `react`, `react-native`, `zod`, `@tanstack/react-query`, and relative modules in `client/` or `shared/`. Never import `server/`, `node:*`, or `@getpaseo/plugin/client/host`.
- **`shared/`**: Holds Zod RPC/subscription contracts, pure helper algorithms, and plain values/types. Imports ONLY `shared/` modules, `zod`, and `@getpaseo/plugin` root (`defineRpc`, `defineSubscription`, `PluginTheme`).
- **`server/`**: May use Node APIs (`node:fs`, `node:path`, `node:child_process`, etc.); never import `client/`, `react`, or `react-native`.
- **`tools/`**: Standalone Node ESM developer CLI scripts (`.mjs`) — never imported by `index.client.tsx`, `index.server.ts`, `client/`, `server/`, or `shared/`.

## 5. Cross-Platform Client Rules (Desktop, Web, iOS, Android)

Client UI runs inside Paseo on desktop, browsers, iOS, and Android:

- **React Native primitives only**: Use `View`, `Text`, `Pressable`, `ScrollView`, `FlatList`, `TextInput`. No HTML elements (`div`, `span`, etc.), no `className`, no CSS strings, no `onClick`, and no DOM globals (`window`, `document`, `localStorage`, `navigator`).
- **No `"DOM"` lib**: Never add `"DOM"` to `tsconfig.json` or write `/// <reference lib="dom" />`. Any web-only code must live in `client/web.ts`, gate each export on `Platform.OS === "web"`, and provide a native fallback/no-op.
- **Theme & layout**: Take every color from `theme.colors` (e.g., `foreground`, `foregroundMuted`, `surface0`, `accent`). Never hardcode hex/rgb colors. Derive responsive spacing and stacking from `layout.compact` (and `useWindowDimensions()` where needed).
- **Markdown**: Render Markdown via `Markdown` from `@getpaseo/plugin/client/ui` with string children only.
- **Icons**: Pass Lucide icon names as strings (e.g., `"BookOpenCheck"`). Never import `lucide-react-native` or `react-native-svg`.
- **Paseo data & RPCs**:
  - Read Paseo-owned host/workspace state with `useHosts()`, `useWorkspaces()`, `useWorkspace(id, selector)`, `useAgent(id, selector)`, `usePaseo()`, and `useTabState()`. Select only needed fields.
  - Use `defineRpc` / `defineSubscription` (`shared/rpc.ts`) + `server.handle` (`index.server.ts`) + `useRpc` / `useSubscription` + TanStack Query for daemon-side filesystem/CLI work.
  - Entry `contribute(ctx)` must return a cleanup function releasing registrations, watchers, timers, and subscriptions.

## 6. Product, License & Security Rules

- **Read-only plugin code**: The plugin itself never writes to user repositories. The only exception is user-defined change actions (`shared/actions.ts`): after the user confirms the dialog, they start a Paseo agent from an agent profile with a user-edited prompt. Any writes are made by that agent, never by plugin code.
- **Lossless parser**: Every source line must land in a parsed bucket or a verbatim fallback; `checkCoverage` and `server/parse.test.ts` enforce this. Every parser change requires a fixture in `server/__fixtures__/` and a test.
- **Path traversal & command safety**: All file reads must go through `child()` in `server/scan.ts`; never concatenate user input into paths directly. Validate RPC IDs via `entryId` in `shared/rpc.ts`. Run external CLIs (`openspec`, `git`) with `execFile` (no shell interpolation).
- **License header**: Every `.ts`, `.tsx`, and `.mjs` source file starts on line 1 with:
  `// SPDX-License-Identifier: AGPL-3.0-or-later`
- **Trademark**: Never use the name or logo "spek" anywhere in code, docs, fixtures, or release notes.
- **Managed vs local installs**: Never edit, build, or commit inside `~/.paseo/plugins/` (managed daemon storage). Develop in this repository only.

## 7. Agent Assembly & Cross-IDE Skills

Canonical definitions live in `.agents/agents/` and `.agents/skills/`.
`.claude/agents`, `.claude/skills`, `.opencode/agents`, and `.opencode/skills` symlink to `../.agents/*` so **Antigravity (`agy`)**, **Claude Code**, and **OpenCode** share one source of truth. Agent models inherit the active session model.

### Agents (`.agents/agents/`)

| Agent | Role |
|---|---|
| `paseo-engineer` | Implements Paseo client/server/shared code following `@getpaseo/plugin` contracts, RN cross-platform rules, and read-only/lossless invariants |
| `paseo-reviewer` | Read-only reviewer auditing Paseo bundler boundaries, cross-platform UI safety, path security, parser coverage, and SPDX headers |
| `changelog-writer` | Maintains `CHANGELOG.md` (`## [Unreleased]`) in Keep a Changelog 1.1.0 format from verified changes only |

### Skills (`.agents/skills/`)

| Skill | Use |
|---|---|
| `commit-helper` | Emoji/category commit format (`node tools/commit-helper.mjs`) and SPDX header validation |
| `safe-commit` | Full pre-commit validation gate (`typecheck`, `test`, `test:tools`, `audit:client`, SPDX headers) before authorized commits |
| `release-helper` | Default direct release flow on `main` (no repo PR): version bump, `CHANGELOG.md` rotation, git tag, GitHub release via `node tools/release-helper.mjs --release --gh-release`, and Paseo plugin registry submission |
| `release-pr` | Optional release through a pull request on `main`: changelog summary, release branch, PR body from `CHANGELOG.md` (`--pr`), tag + GitHub release after merge (`--publish`), and Paseo plugin registry submission |
| `ci-green-loop` | Bounded (max 3 iterations) GitHub Actions failure diagnosis and repair |
| `paseo-dev` | Safe local Paseo plugin install, reload, log inspection, and troubleshooting |

## 8. Safety & Authorization

- Keep changes scoped to the task and preserve unrelated user work.
- Never commit, push, create tags, publish releases, or switch/reset branches without explicit user authorization.
- Never bypass failing checks or delete tests to make a check pass.
