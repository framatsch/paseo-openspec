---
name: release-pr
description: Release paseo-openspec through a pull request - write the changelog summary, commit the work on a release branch, open a PR whose body holds the summary and changelog for the new version, tag and publish the GitHub release after the merge, and submit the update to the Paseo plugin registry. Only with explicit authorization.
---

# Release via Pull Request

Use this skill when a new version should go through a pull request (merge request) instead of a direct push to `main`. The PR body and the GitHub release notes are both generated from the same `CHANGELOG.md` section by `node tools/release-helper.mjs`, so they always match.

Never commit, push, open a PR, tag, or publish without explicit user authorization. Ask once, naming every outward step (push branch, open PR, later tag + GitHub release).

## 1. Inspect

```bash
git status --short && git describe --tags --abbrev=0
node -p "require('./package.json').version"
node tools/release-helper.mjs --help
```

Pick the next version with SemVer (pre-1.0: new features or removals → minor, fixes only → patch). Exclude local-only files (`.serena/`, `TODO.md`, `.env*`) from every commit.

## 2. Changelog with summary

`CHANGELOG.md` `## [Unreleased]` must contain:

1. **A summary paragraph** (1–3 sentences, plain prose, user perspective) directly below the heading and above the first `###` subsection. It says what the release brings, not how it is built. It becomes the `## Summary` of the PR body and the GitHub release.
2. Categorized Keep a Changelog entries (`### Added`, `Changed`, `Removed`, `Fixed`, …) for every verified change, including tooling and docs. Delegate to the `changelog-writer` agent when the diff is large.

Example:

```markdown
## [Unreleased]

Projects with several git worktrees can now switch the whole panel between them and compare their changes. The Validation tab has been removed.

### Added

- [client] ...
```

If `OVERVIEW.md` describes changed behavior, update it too (factual prose, no install commands).

Preview the notes exactly as the PR and release will show them:

```bash
node tools/release-helper.mjs <X.Y.Z> --print-notes
```

## 3. Validate

Run the `safe-commit` gate:

```bash
npm run typecheck && npm test && npm run test:tools && npm run audit:client \
  && node tools/commit-helper.mjs --check-headers && git diff --check
```

## 4. Release branch and work commit (authorized)

```bash
git switch -c release/v<X.Y.Z>          # branch first, keep main equal to origin/main
git add <task-owned paths>               # never .serena/, TODO.md, secrets
git commit -m "<emoji> <category>: <title>"   # validate with commit-helper --validate --message
```

Use the `commit-helper` format and end the message with the attribution line the session requires.

## 5. Release commit, push, and PR (authorized)

Dry run first, then the real run:

```bash
node tools/release-helper.mjs <X.Y.Z> --pr --dry-run --footer "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
node tools/release-helper.mjs <X.Y.Z> --pr --yes --footer "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

`--pr` runs the checks, bumps `package.json` / `package-lock.json`, rotates `[Unreleased]` into `## [X.Y.Z] - YYYY-MM-DD` (the summary paragraph moves with it), commits `📦 ci: release vX.Y.Z`, pushes the branch, and runs `gh pr create` against `main` with this body:

```markdown
## Summary
<summary paragraph>

## What's changed in vX.Y.Z
<### Added / Changed / Removed / Fixed entries>

## Checks
- [x] `npm run typecheck` …

**Full changelog**: https://github.com/<owner>/<repo>/compare/v<prev>...v<X.Y.Z>

<footer>
```

It refuses to run on `main`, when the tag exists, or when the summary paragraph is missing (`--allow-no-summary` overrides). Report the PR URL to the user.

## 6. After the merge: tag and GitHub release (authorized)

```bash
git switch main && git pull --ff-only
node tools/release-helper.mjs <X.Y.Z> --publish --dry-run
node tools/release-helper.mjs <X.Y.Z> --publish --yes
```

`--publish` checks that `main` is clean and `package.json` is at `X.Y.Z`, creates the annotated tag `vX.Y.Z` on `HEAD`, pushes the tag, and runs `gh release create` with notes built from the `[X.Y.Z]` changelog section (summary, entries, compare link).

If Paseo tests against a `git:` installation afterwards: `paseo plugin update openspec-viewer && paseo plugin ls`.

## 7. Submit the update to the Paseo plugin registry (authorized)

The listing `framatsch/openspec-viewer` is installed from a Git source, and the registry does not follow Git tags on its own: every new version needs its own submission. A submission is an issue in `getpaseo/plugins`; a GitHub Action labels it `submission` and `paseo-bot` opens a review PR (`submit/issue-<n>`), which a reviewer merges. Users with the registry install receive the version only after that merge.

This publishes text on a public repository outside this project, so show the draft to the user and get explicit approval first.

1. Resolve the release commit (the tag may point at a merge commit): `git rev-parse v<X.Y.Z>^{commit}`.
2. Look at the previous submission for the format: `gh issue list -R getpaseo/plugins --author @me --state all --limit 3`.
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
   - Data access: <only if it changed — new files read, commands run, network; reviewers check this against the review policy>
   Screenshot: https://raw.githubusercontent.com/framatsch/paseo-openspec/<full sha>/assets/paseo-openspec.png
   ```

4. Create it with the plugin name as title, then delete the temp file:

   ```bash
   gh issue create -R getpaseo/plugins --title "OpenSpec Viewer" --body-file <file>
   ```

5. Report the issue URL. A minute later, check that the label was applied and the review PR exists: `gh issue view <n> -R getpaseo/plugins --json labels,state` and `gh pr list -R getpaseo/plugins --search "submit/issue-<n>"`. Answer reviewer requests on that PR, not with a new issue.

Rules: no `paseo plugin add` / `npm install` commands in the notes, no "spek", and mention any change in data access or executed commands, even when it reduces access.

## Failure handling

- `gh` not authenticated: stop and ask the user to run `gh auth login`; the release commit stays local or on the pushed branch.
- Checks fail: fix the cause, never pass `--skip-checks` to hide a failure.
- PR needs changes after review: commit on the release branch; if the changelog changes, edit the `[X.Y.Z]` section directly (do not rerun `--pr`).
