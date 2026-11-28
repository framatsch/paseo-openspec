---
name: paseo-dev
description: Safely install, reload, inspect logs, and troubleshoot the openspec-viewer Paseo plugin in a local daemon without touching managed installations.
---

# Paseo Plugin Development Workflow

## 1. Check Installation Source Before Editing

Run `paseo plugin ls` and inspect the `SOURCE` column for `openspec-viewer`:

- A path source (`/home/.../paseo-openspec`) runs directly from this workspace.
- A `git:`, `npm:`, or registry source (`plugins.paseo.sh/...`) is a **managed installation** under `~/.paseo/plugins/`. **Never edit, build, or commit inside `~/.paseo/plugins/`** (`paseo plugin update` overwrites it and `remove` deletes it).
- To switch a managed installation to local development (only after asking the user, since `remove` deletes saved plugin settings):
  ```bash
  paseo plugin remove openspec-viewer
  paseo plugin install "$PWD" --id openspec-viewer
  ```

## 2. Pre-Reload Gate & Reload

Always verify locally before reloading into the daemon:

```bash
npm run typecheck && npm test && npm run audit:client && node tools/commit-helper.mjs --check-headers
paseo plugin reload openspec-viewer
paseo plugin ls
paseo plugin logs openspec-viewer
```

- Never restart the daemon to pick up plugin changes (it can stop running agents).
- Confirm `openspec-viewer` shows `running` with an empty `ERROR` column in `paseo plugin ls`.

## 3. Troubleshooting

| Symptom | Check |
|---|---|
| Compile error on reload | Stray `.ts`/`.tsx` module at root, or forbidden `client/` ↔ `server/` import (`paseo plugin logs openspec-viewer`). |
| Sidebar entry missing or crashes | Confirm `running` status and that Lucide icon `"BookOpenCheck"` is valid. |
| Client runtime crash on phone/web | Run `npm run audit:client`; check for DOM globals, HTML elements, missing `theme.colors`, or non-string `Markdown` children. |
| RPC or subscription fails | Input/output rejected by `shared/rpc.ts` Zod schema or handler threw; inspect `paseo plugin logs openspec-viewer`. |
| UI shows stale code | Reload needed (`paseo plugin reload openspec-viewer`). |
