---
name: release-helper
description: Synchronize paseo-openspec versions, rotate CHANGELOG.md, prepare tagged Git/GitHub releases via tools/release-helper.mjs, and submit updates to the Paseo plugin registry only when explicitly authorized.
---

# Release Helper

Manage version bumps and releases for `paseo-openspec` using `node tools/release-helper.mjs`. Never bump versions, commit, tag, push, or publish a GitHub release without explicit user authorization.

This skill covers the **default** direct release flow on `main` (`--release --gh-release`, without opening a pull request on `paseo-openspec`). Use the `release-pr` skill only when a pull request review on `main` is explicitly desired (`--pr`, then `--publish` after the merge). Both flows need a 1–3 sentence summary paragraph at the top of `## [Unreleased]`; it becomes the `## Summary` of the generated notes. Preview the notes with `node tools/release-helper.mjs <X.Y.Z> --print-notes`.

## 1. Inspect Current State

- Read `package.json` (`version`), `package-lock.json` (`version` & `packages[""].version`), `paseo-plugin.json` (`requirements.paseo`), `CHANGELOG.md` (`## [Unreleased]`), and latest tag (`git describe --tags --abbrev=0`).
- Check tool options: `node tools/release-helper.mjs --help`.

## 2. Dry-Run Preview

Preview manifest changes (or `--snapshot` for `<X.Y.Z>-dev.0`):

```bash
node tools/release-helper.mjs <X.Y.Z> --dry-run
node tools/release-helper.mjs <X.Y.Z> --release --dry-run
```

## 3. Pre-Release Paseo Checklist

Before an authorized release:

1. Verify `CHANGELOG.md` `## [Unreleased]` has accurate entries (use `changelog-writer` if needed; never put unchecked `TODO.md` items in the changelog).
2. Run `npm run typecheck && npm test && npm run test:tools && npm run audit:client && node tools/commit-helper.mjs --check-headers`.
3. Verify `paseo-plugin.json`: `id`, `name`, `description`, `requirements.paseo`, and (if present) `icon`/`media` pointing to PNG/JPG/WebP/GIF/MP4/WebM (SVG is rejected by Paseo's registry).
4. If `OVERVIEW.md` exists, verify it contains plain factual prose and **never** includes `paseo plugin add`, `npm install`, or `npm i` (rejected by Paseo's registry validator).

## 4. Execute Authorized Release

When explicitly authorized to release version `X.Y.Z`:

```bash
node tools/release-helper.mjs <X.Y.Z> --release
# Optional, only if GitHub release is also authorized:
node tools/release-helper.mjs <X.Y.Z> --release --gh-release --yes
```

`release-helper.mjs --release` runs the validation checks, updates `package.json`, `package-lock.json`, and `CHANGELOG.md` (rotating `[Unreleased]` into `[X.Y.Z] - YYYY-MM-DD` with compare/tag links), commits only those manifests, creates annotated tag `vX.Y.Z`, pushes `HEAD` and `vX.Y.Z` to `origin`, and optionally creates a GitHub release via `gh release create`.

After release, if testing against a `git:` installation in Paseo:
`paseo plugin update openspec-viewer && paseo plugin ls`

## 5. Submit the Update to the Paseo Plugin Registry (authorized)

The listing `framatsch/openspec-viewer` is installed from a Git source, and the registry does not follow Git tags on its own: every new version needs its own submission. A submission is an issue in `getpaseo/plugins`; a GitHub Action labels it `submission` and `paseo-bot` opens a review PR (`submit/issue-<n>`), which a reviewer merges. Users with the registry install receive the version only after that merge.

This publishes text on a public repository outside this project, so show the draft to the user and get explicit approval first.

1. Resolve the release commit: `git rev-parse v<X.Y.Z>^{commit}`.
2. Check the previous submission for reference if needed: `gh issue list -R getpaseo/plugins --author @me --state all --limit 3`.
3. Write the body to a temp file, following the issue form `submit-plugin.yml` (headings must match):

   ```markdown
   ### Source

   https://github.com/framatsch/paseo-openspec
   tag: v<X.Y.Z>
   commit: <full sha>

   ### Categories

   - [ ] Daemon management
   - [ ] Themes
   - [ ] Providers
   - [ ] Orchestration
   - [ ] Git
   - [X] Workspaces
   - [ ] Sidebar
   - [ ] Extras
   - [X] Utils

   ### Notes

   Update for existing listing `framatsch/openspec-viewer` (`v<prev>` → `v<X.Y.Z>`).
   - <2–4 bullets from the changelog summary and entries, user perspective>
   - Data access: <only if it changed — new or restricted files read, commands run, network; reviewers check this against the review policy>
   Screenshot: https://raw.githubusercontent.com/framatsch/paseo-openspec/<full sha>/assets/paseo-openspec.png
   ```

4. Create the issue with the plugin name as title, then delete the temp file:

   ```bash
   gh issue create -R getpaseo/plugins --title "OpenSpec Viewer" --body-file <file>
   ```

5. Report the issue URL. Afterwards, check that the label was applied and the review PR exists: `gh issue view <n> -R getpaseo/plugins --json labels,state` and `gh pr list -R getpaseo/plugins --search "submit/issue-<n>"`. Answer reviewer requests on that PR, not with a new issue.

Rules: no `paseo plugin add` / `npm install` commands in the notes, follow `AGENTS.md` trademark rules, and always mention any change in data access or executed commands—even when it tightens or reduces access.
