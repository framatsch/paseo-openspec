# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[unreleased]: https://github.com/framatsch/paseo-openspec/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/framatsch/paseo-openspec/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/framatsch/paseo-openspec/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/framatsch/paseo-openspec/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/framatsch/paseo-openspec/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/framatsch/paseo-openspec/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/framatsch/paseo-openspec/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/framatsch/paseo-openspec/releases/tag/v0.1.0
