# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[unreleased]: https://github.com/framatsch/paseo-openspec/compare/v0.7.1...HEAD
[0.7.1]: https://github.com/framatsch/paseo-openspec/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/framatsch/paseo-openspec/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/framatsch/paseo-openspec/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/framatsch/paseo-openspec/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/framatsch/paseo-openspec/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/framatsch/paseo-openspec/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/framatsch/paseo-openspec/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/framatsch/paseo-openspec/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/framatsch/paseo-openspec/releases/tag/v0.1.0
