# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.10.0] - 2026-12-19

The New workspace screen now offers an OpenSpec button for projects that contain an `openspec/` directory. It opens the viewer for the project before the workspace exists, since Paseo only lets plugins open workspace tabs after the first agent or terminal has started.

### Added

- [client] *OpenSpec* button on the New workspace screen, shown only when the chosen project has an `openspec/` directory. It opens a plugin screen with the full viewer (Overview, Specs, Changes, Graph, Archive, details, and change actions) for the project's root directory, without needing an open workspace. Paseo apps without New workspace items or `openScreen` simply do not show the button.

### Changed

- [client] The viewer UI is shared between the workspace tab and the new project screen; the project screen keeps its selection in memory and has no worktree switcher.

## [0.9.0] - 2026-12-19

Configurable change actions let you start a Paseo agent directly from any change detail after confirming the agent profile, prompt, and target worktree or new branch. Multi-line tasks now render in full, detail titles have a copy button, and the plugin listing uses a new icon and synthetic preview slides instead of a private workspace screenshot.

### Added

- [client] [shared] Change actions: buttons in the change detail start a Paseo agent in the change's worktree. Each action has a label, a Lucide icon, a prompt template (`{change}`, `{changeDir}`, `{cwd}`, `{tasksDone}`, `{tasksTotal}`), an agent profile (read from the daemon's `agentProfiles`), and a scope (active, archived, or all changes). A confirmation dialog lets you pick or change the profile and edit the prompt before anything starts, then opens the new agent. Actions are edited under *Settings → OpenSpec → Change actions*, with *Implement* (`/opsx:apply {change}`) and *Archive* (`/opsx:archive {change}`) as defaults. Buttons name their agent profile and show the filled prompt, profile, and run location in a floating card on hover (long-press on touch screens) that does not move the layout. The dialog offers profile cards with radio selection and model/mode tags, a monospace prompt field, a segmented *Run in* control, and a footer that says what is still missing before the agent can start. The icon is picked from a grid of curated Lucide icons instead of typed by name. Actions can be hidden without deleting them, and can run in the current worktree or in a new git worktree on a new branch (template such as `openspec/{change}`, editable in the dialog).
- [client] Copy button next to the spec, change, and delta-spec titles in the detail view; copies the name to the clipboard, since titles cannot be selected in every client (for example the browser).
- [assets] Plugin icon (`assets/icon.png`) declared in `paseo-plugin.json` and four English preview slides (`assets/promo/01-hero.png` through `04-graph-and-worktrees.png`) using synthetic sample data.

### Fixed

- [server] [client] Tasks spanning several lines (indented sub-bullets, follow-up paragraphs, code blocks) now show in full in the Tasks tab instead of only their first line, and text between tasks (for example `> Finding …` blockquotes) shows as section notes. Nested checkbox subtasks still count as tasks.

### Changed

- [docs] Added the Paseo plugin registry submission step to the `release-helper` skill and documented direct releases on `main` (without a repository PR) as the default release flow.
- [docs] Replaced the workspace screenshot (`assets/paseo-openspec.png`) in `paseo-plugin.json`, `README.md`, and the release skills with the synthetic preview slides, and updated `OVERVIEW.md` to document change actions and their data flow.

## [0.8.1] - 2026-12-14

Specification, change, and live-watch reads now strictly read real files inside `openspec/` and never follow symbolic links, addressing the Paseo plugin registry review note (`file-links`).

### Security

- [server] Refuse symbolic links at and below `openspec/` in `server/scan.ts` and `server/watch.ts`: use `lstat` for root, directory, and file checks, verify every path segment and canonical `realpath` stay inside the real `openspec/` root, and open files with `O_NOFOLLOW` and `fstat` checks before reading. Symlinked `openspec/` roots, spec/change directories, spec Markdown files, change artifacts, and `.openspec.yaml` metadata files are ignored or rejected instead of being followed.

### Changed

- [docs] The `release-pr` skill covers submitting a new version to the Paseo plugin registry (issue in `getpaseo/plugins` with tag, commit, change notes, and data-access changes).
- [docs] Updated `OVERVIEW.md` to note that symbolic links are not followed and that live refresh falls back to periodic polling when filesystem watch events are unavailable.

## [0.8.0] - 2026-12-10

Projects with several git worktrees can now switch the whole OpenSpec panel between them, including worktrees created outside Paseo, and compare which changes are active where and how far their tasks are. A new settings screen controls which worktrees are offered. The Validation tab, which only showed raw CLI output, has been removed.

### Added

- [client] [server] [shared] Worktree switcher in the OpenSpec panel toolbar for projects with several worktrees or checkouts. It switches the whole panel (Overview, Specs, Changes, Graph, Archive) to the chosen worktree; a hint with a link leads back to the workspace's own directory, and the viewed worktree is the one watched live. The switcher lists the Paseo workspaces of the project plus every git worktree of the repository, read via the new read-only `openspec.worktrees` RPC (`git worktree list --porcelain -z`), so worktrees created outside Paseo (for example by Claude Code) show up as well. Workspaces sharing a directory are merged into one entry. Each entry shows its branch, `main` / `git only` / `this workspace` tags, and the number of active changes. The switcher only appears when there are at least two worktrees.
- [client] [shared] `Compare all worktrees…` entry in the switcher opening a Change × Worktree matrix. Rows are the changes active in at least one worktree; cells show task progress (`done/total`), an archived copy with its date, or `–` when the change is missing. Rows are tagged `only in <worktree>` or `progress differs`. Picking a cell switches the panel to that worktree and opens the change. The matrix and porcelain parsing logic lives in `shared/worktrees.ts` (`buildWorktreeMatrix`, `orderColumns`, `changeName`, `parseWorktreePorcelain`); `changeName` matches archived folders despite their `YYYY-MM-DD-` prefix.
- [client] [server] [shared] Plugin settings screen (Settings → Plugins → OpenSpec Viewer) with a host-scoped `viewer` settings document. `Worktree switcher shows` selects Paseo workspaces and git worktrees (default), Paseo workspaces only, or off (hides the switcher).

### Changed

- [ci] `tools/release-helper.mjs` supports a pull request release flow: `--pr` runs the checks, bumps the version, rotates `CHANGELOG.md`, commits on the release branch, pushes it, and opens a PR whose body holds the summary, the changelog entries, the checks, and a compare link; `--publish` tags the merged release on `main` and creates the GitHub release from the same changelog section; `--print-notes` previews the notes. Releases now require a short summary paragraph at the top of the changelog section (`--allow-no-summary` opts out).
- [docs] New `release-pr` skill documenting the pull request release flow; `release-helper` and `changelog-writer` describe the summary paragraph.
- [docs] `README.md` and `OVERVIEW.md` describe the worktree switcher and no longer mention validation.

### Removed

- [client] [server] [shared] `Validation` tab, the `openspec.validate` RPC, and `server/validate.ts`. The tab only showed the raw `openspec validate --all --json` output, required the `openspec` CLI on the daemon host, and duplicated the parser warnings already surfaced as `Specs with warnings`. A tab persisted as `validation` opens the `Overview` instead.

## [0.7.1] - 2026-12-09

### Fixed

- [client] [shared] Requirement statements and scenario steps (`GIVEN` / `WHEN` / `THEN` / `AND` / `BUT`) in the spec view are now rendered as inline Markdown (bold, italic, strikethrough, `code`, links) instead of showing the raw Markdown markers. `MUST` / `SHALL` highlighting is kept, and statements with block syntax (lists, quotes, tables, code fences) go through the full `Markdown` renderer. Adds the `parseInline` parser in `shared/inline.ts`.

## [0.7.0] - 2026-12-05

### Added

- [client] [shared] Structured `Graph` tab with three focused modes instead of a single force-directed canvas:
  - **Active Impact** decomposes open changes and affected specs into crossing-minimized connected component clusters (`buildImpactClusters`) with orthogonal rail connectors, delta operation badges (`+N`, `~N`, `-N`, `↻N`, `NEW`), and a `Conflicts` filter.
  - **Impact Matrix** renders a compact Change × Spec grid with an inline requirement inspector.
  - **Focus Explorer** renders a 3-column neighborhood (`buildFocusGraph`) with breadcrumbs, cross-workspace node search, co-changed coupled specs, historical precedent, and direct `Graph` navigation buttons from `Overview` and `DetailPane`.
- [client] [shared] Chronological history visualizations built without `git` calls (`shared/history.ts`): interactive weekly/monthly `Archive activity` bar chart with bucket drill-down in `Overview`, plus per-spec `Change history` milestone strips in Focus mode and `SpecDetail`.
- [server] [shared] Per-capability delta summaries (`CapabilityDelta` operation counts and touched requirement names) in `scan()` and requirement-level collision detection in `findOverlaps()`.

### Changed

- [client] `Overview` overlapping-change cards now surface exact colliding requirement names and link directly into the focused `Graph` view.

## [0.6.0] - 2026-12-03

### Removed

- [server] [shared] Creation and update dates (`createdAt` / `updatedAt`) of specs and changes and the `git log` / `git status` calls behind them; nothing displays them anymore, so scans are faster and no longer touch `git`.
- [client] Timeline tab: with many archived changes most bars collapsed to identical dots and the list added no information beyond the Changes and Archive lists. A view persisted as `timeline` falls back to the Overview.

## [0.5.0] - 2026-12-03

### Added

- [client] [shared] Overview lists "Overlapping changes": specs that two or more open changes modify, with links to the spec and each change (`findOverlaps`).

### Removed

- [client] [shared] Graph tab and its zoom/pan canvas, force layout, and node-drag collision helpers; with many specs and changes it was an unreadable hairball. A view persisted as `graph` falls back to the Overview.

## [0.4.0] - 2026-11-30

### Changed

- [client] Graph tab shows only the graph and its legend: the "Open changes that modify the same spec" panel and the zoom / hover hint and focus info lines are removed. "Reset layout" is now a small overlay button on the graph, visible only after nodes were moved.

## [0.3.0] - 2026-11-29

### Added

- [client] Manual "↻ Refresh" button in the workspace tab toolbar, the Explorer panel header, and the error / missing-`openspec/` states; reloads all OpenSpec queries of the workspace (`useRefreshOpenSpec`).
- [server] Watcher detects an `openspec/` directory created after the panel was opened and falls back to fingerprint polling (15 s safety net, 2 s when `fs.watch` is unavailable) for filesystems without change events.

### Fixed

- [server] Live refresh while a panel is open: the `openspec.watch` subscription handler now stays pending until the subscriber releases it; previously its promise settled right after setup, so Paseo closed the subscription immediately and no change events reached the client.

## [0.2.1] - 2026-11-28

### Added

- [docs] Add Paseo registry overview (`OVERVIEW.md`) and workspace UI screenshot (`assets/paseo-openspec.png`) declared in `paseo-plugin.json` `media`.

## [0.2.0] - 2026-11-28

### Added

- [client] Per-workspace `OpenSpec` tab (`locations: ["workspace"]`) with persisted tab state (`useTabState`), compact Explorer overview launcher (`openspec-explorer`) that opens clicked tiles, specs, or changes directly in the workspace tab, workspace-scoped Command Center item, and synchronized per-workspace header quick-open button.
- [client] `"Reset layout"` action in the Graph view to restore dragged nodes to the initial layout.
- [server] Support for numbered requirement headings (`### 1. ...`, `### 2.1) ...`, `### Requirement 1: ...`) in `parseSpec` and `<id>.md` / fallback `.md` spec resolution (including `<capability>.md` delta specs).
- [ci] [docs] Generic multi-IDE agent harness (`AGENTS.md`, thin `CLAUDE.md` shim, `.agents/` canonical agents and skills symlinked for Claude Code and OpenCode), zero-dependency `tools/commit-helper.mjs` and `tools/release-helper.mjs` with unit tests, and `test:tools` + `audit:client` CI checks.

### Changed

- [client] [shared] Replaced the global multi-workspace sidebar screen and filter bar with per-workspace scanning/watching (`useWorkspaceOpenSpec`), container-width responsive layouts (`onLayout`), and stateful graph drag avoidance (`stepRoom`) with unified box+label collision radii so neighboring nodes smoothly glide aside without flipping across dragged nodes.

### Fixed

- [server] Resolved `ENOENT` errors when opening specs named `<id>.md` instead of `spec.md`, and skipped non-Markdown asset folders under `openspec/specs/` during workspace scans.

## [0.1.0] - 2026-11-27

### Added

- [client] Read-only OpenSpec viewer screen (`Overview`, `Specs`, `Changes`, `Archive`, `Timeline`, `Graph`, `Validation`), sidebar entry, Command Center item, project/workspace/label filters, and interactive zoomable dependency graph.
- [server] Workspace OpenSpec scanner, lossless spec/delta/tasks parser with coverage verification, path-traversal-safe readers, git history date resolution, `openspec validate --all --json` wrapper, and debounced file watcher.
- [shared] Zod RPC/subscription contracts and deterministic force-directed graph and collision layout helpers.

[unreleased]: https://github.com/framatsch/paseo-openspec/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/framatsch/paseo-openspec/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/framatsch/paseo-openspec/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/framatsch/paseo-openspec/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/framatsch/paseo-openspec/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/framatsch/paseo-openspec/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/framatsch/paseo-openspec/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/framatsch/paseo-openspec/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/framatsch/paseo-openspec/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/framatsch/paseo-openspec/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/framatsch/paseo-openspec/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/framatsch/paseo-openspec/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/framatsch/paseo-openspec/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/framatsch/paseo-openspec/releases/tag/v0.1.0
