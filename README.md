# OpenSpec Viewer for Paseo

Read-only browser for [OpenSpec](https://github.com/Fission-AI/OpenSpec) specs and changes,
as a native [Paseo](https://paseo.sh) plugin (desktop, web, iOS, Android).

## Features

- Specs as outline: requirements, MUST/SHALL emphasis, foldable scenarios (GIVEN/WHEN/THEN)
- Changes with one tab per artifact (proposal, design, specs, tasks), delta badges and task progress
- Overview, Timeline and a zoomable dependency Graph of changes and specs
- Search and filters by project, workspace and label
- Raw Markdown source toggle, live refresh on file changes
- Optional validation via `openspec validate --all --json` if the CLI is on the daemon host

The plugin never writes to your repository and sends no data anywhere. It reads `openspec/`
in your workspaces and optionally runs `openspec validate` and `git log`.

## Install

Requires Paseo ≥ 0.18.0.

```bash
paseo plugin add git:framatsch/paseo-openspec
paseo plugin ls
```

Pin a release with `--ref <tag>`. Update with `paseo plugin update openspec-viewer`.
Open it from the sidebar entry "OpenSpec" or via Ctrl+K / ⌘K.

## Development

```bash
npm install
npm run typecheck && npm test
paseo plugin install "$PWD"
paseo plugin reload openspec-viewer
```

## License

[AGPL-3.0-or-later](LICENSE)
