OpenSpec Viewer is a read-only browser for OpenSpec specifications and changes inside each Paseo workspace on desktop, web, iOS, and Android.

It opens as a workspace tab with views for Overview, Specs, Changes, Graph, and Archive. An Explorer launcher displays the workspace overview and opens any selected tile, spec, or change directly in the workspace tab, alongside a workspace header button and a Command Center action.

When a panel opens, the daemon subprocess scans only the `openspec/` directory of that workspace and watches it for live updates while open. For projects with several worktrees or checkouts, a worktree switcher above the tabs shows the same views for any other git worktree of the repository, including worktrees created outside Paseo, and a comparison matrix lists which changes are active in which worktree and how far their tasks are. Specifications are parsed losslessly into structured requirements (including numbered headings and MUST/SHALL emphasis), foldable GIVEN/WHEN/THEN scenarios, delta specs, and multi-line task progress, falling back to verbatim Markdown for non-standard layouts. A Source toggle switches any spec or artifact view to raw Markdown, and detail titles include a copy button.

Change detail views also offer configurable change actions (by default *Implement* and *Archive*) configured under plugin settings alongside the worktree switcher option. Each action opens a confirmation dialog where you pick or change an agent profile, edit the prompt template, and choose the current worktree or a new git worktree on a new branch before starting a Paseo agent.

Requires Paseo 0.18.0 or newer. No accounts or tokens are required. Settings let you choose whether the worktree switcher offers Paseo workspaces and git worktrees, Paseo workspaces only, or is hidden, and let you edit, hide, or add change actions.

Capabilities, data access, and limits:

- Strictly read-only plugin code: never writes to workspace files and makes no external network calls.
- Reads only real files inside `openspec/` in the opened workspace and its sibling worktrees (`specs/<id>/spec.md`, `<id>.md`, or a fallback `.md` file, plus `changes/` and `changes/archive/`) without following symbolic links, and runs `git worktree list` to find those worktrees.
- Change actions read `agentProfiles` from the host Paseo daemon configuration and, only after explicit confirmation in the dialog, start a Paseo agent via `paseo.agents.create` with the user-edited prompt (optionally creating a new git worktree on a new branch). The confirmed prompt is sent by Paseo to your selected agent provider, and only that agent may modify files.
- The Overview highlights overlapping changes (down to colliding requirement names) and an interactive weekly/monthly archive activity histogram, while the structured Graph tab provides active impact clusters, a change-by-spec matrix, a 3-column Focus Explorer with co-changed specs, and per-spec chronological change history strips.
- Known limits: only the viewed worktree is watched live, other worktrees are rescanned on demand; live refresh relies on recursive filesystem watch events from the daemon OS and falls back to periodic polling when events are unavailable.
