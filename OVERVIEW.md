OpenSpec Viewer is a read-only browser for OpenSpec specifications and changes inside each Paseo workspace on desktop, web, iOS, and Android.

It opens as a workspace tab with views for Overview, Specs, Changes, Graph, and Archive. An Explorer launcher displays the workspace overview and opens any selected tile, spec, or change directly in the workspace tab, alongside a workspace header button and a Command Center action.

When a panel opens, the daemon subprocess scans only the `openspec/` directory of that workspace and watches it for live updates while open. For projects with several worktrees or checkouts, a worktree switcher above the tabs shows the same views for any other git worktree of the repository, including worktrees created outside Paseo, and a comparison matrix lists which changes are active in which worktree and how far their tasks are. Specifications are parsed losslessly into structured requirements (including numbered headings and MUST/SHALL emphasis), foldable GIVEN/WHEN/THEN scenarios, delta specs, and task progress, falling back to verbatim Markdown for non-standard layouts. A Source toggle switches any spec or artifact view to raw Markdown.

Requires Paseo 0.18.0 or newer. No accounts or tokens are required. One optional setting chooses whether the worktree switcher offers Paseo workspaces and git worktrees, Paseo workspaces only, or is hidden.

Capabilities, data access, and limits:

- Strictly read-only: never writes to workspace files and sends no data outside the host.
- Reads only real files inside `openspec/` in the opened workspace and its sibling worktrees (`specs/<id>/spec.md`, `<id>.md`, or a fallback `.md` file, plus `changes/` and `changes/archive/`) without following symbolic links, and runs `git worktree list` to find those worktrees.
- The Overview highlights overlapping changes (down to colliding requirement names) and an interactive weekly/monthly archive activity histogram, while the structured Graph tab provides active impact clusters, a change-by-spec matrix, a 3-column Focus Explorer with co-changed specs, and per-spec chronological change history strips.
- Known limits: only the viewed worktree is watched live, other worktrees are rescanned on demand; live refresh relies on recursive filesystem watch events from the daemon OS and falls back to periodic polling when events are unavailable.
