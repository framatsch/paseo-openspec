---
name: release-pr
description: Release paseo-openspec through a pull request - write the changelog summary, commit the work on a release branch, open a PR whose body holds the summary and changelog for the new version, then tag and publish the GitHub release after the merge. Only with explicit authorization.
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

## Failure handling

- `gh` not authenticated: stop and ask the user to run `gh auth login`; the release commit stays local or on the pushed branch.
- Checks fail: fix the cause, never pass `--skip-checks` to hide a failure.
- PR needs changes after review: commit on the release branch; if the changelog changes, edit the `[X.Y.Z]` section directly (do not rerun `--pr`).
