OpenSpec Viewer is a read-only browser for OpenSpec specifications and changes inside each Paseo workspace on desktop, web, iOS, and Android.

It opens as a workspace tab with views for Overview, Specs, Changes, Archive, Timeline, Graph, and Validation. An Explorer launcher displays the workspace overview and opens any selected tile, spec, or change directly in the workspace tab, alongside a workspace header button and a Command Center action.

When a panel opens, the daemon subprocess scans only the `openspec/` directory of that workspace and watches it for live updates while open. Specifications are parsed losslessly into structured requirements (including numbered headings and MUST/SHALL emphasis), foldable GIVEN/WHEN/THEN scenarios, delta specs, and task progress, falling back to verbatim Markdown for non-standard layouts. A Source toggle switches any spec or artifact view to raw Markdown.

Requires Paseo 0.18.0 or newer. No accounts, tokens, or plugin configuration are required. Installing `git` on the daemon host enables commit-based creation and update dates in the Timeline (otherwise file modification times are used). Installing the `openspec` CLI on the daemon host enables on-demand `openspec validate --all --json` checks in the Validation tab.

Capabilities, data access, and limits:

- Strictly read-only: never writes to workspace files and sends no data outside the host.
- Reads only `openspec/` inside the opened workspace (`specs/<id>/spec.md`, `<id>.md`, or a fallback `.md` file, plus `changes/` and `changes/archive/`), optionally runs `git log` and `git status` scoped to `openspec/`, and runs `openspec validate --all --json` only when triggered from the Validation tab.
- Interactive dependency graph shows specs, changes, overlap warnings, zoom and pan, draggable nodes with collision avoidance, and a layout reset action.
- Known limits: validation requires the `openspec` CLI on the daemon host and currently renders raw JSON output; live refresh relies on recursive filesystem watch events from the daemon OS, which some network filesystems do not emit.
