# OpenSpec Viewer for Paseo

Read-only browser for [OpenSpec](https://github.com/Fission-AI/OpenSpec) specs and changes,
as a native [Paseo](https://paseo.sh) plugin (desktop, web, iOS, Android).

![OpenSpec Viewer](assets/paseo-openspec.png)

## Features

- Specs as outline: requirements, MUST/SHALL emphasis, foldable scenarios (GIVEN/WHEN/THEN)
- Changes with one tab per artifact (proposal, design, specs, tasks), delta badges and task progress
- Overview with requirement-level conflict detection and an interactive weekly/monthly archive activity histogram
- Structured Graph tab with Active Impact clusters, Change × Spec matrix, and a 3-column Focus Explorer showing co-changed specs and per-spec change history
- Spec detail pages with a chronological change history strip across active and archived changes
- Search across specs, active changes and archive
- Raw Markdown source toggle, live refresh on file changes
- Worktree switcher: view any git worktree of the repository (including ones created outside Paseo) and compare active changes across all worktrees

The plugin never writes to your repository and sends no data anywhere. It reads `openspec/`
in your workspaces and their git worktrees and runs `git worktree list` to find them.

## Install

Requires Paseo ≥ 0.18.0.

```bash
paseo plugin add git:framatsch/paseo-openspec
paseo plugin ls
```

Pin a release with `--ref <tag>`. Update with `paseo plugin update openspec-viewer`.
Open it inside any workspace via the `+` tab menu, the Explorer dock, the workspace header button, or `Ctrl+K` / `⌘K`.

## Development

```bash
npm install
npm run typecheck && npm test
paseo plugin install "$PWD"
paseo plugin reload openspec-viewer
```

## License

[AGPL-3.0-or-later](LICENSE)
