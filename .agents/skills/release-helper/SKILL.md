---
name: release-helper
description: Synchronize paseo-openspec versions, rotate CHANGELOG.md, and prepare tagged Git/GitHub releases via tools/release-helper.mjs only when explicitly authorized.
---

# Release Helper

Manage version bumps and releases for `paseo-openspec` using `node tools/release-helper.mjs`. Never bump versions, commit, tag, push, or publish a GitHub release without explicit user authorization.

This skill covers the direct flow (release commit pushed to `main`). For a release through a pull request, use the `release-pr` skill (`--pr`, then `--publish` after the merge). Both flows need a 1–3 sentence summary paragraph at the top of `## [Unreleased]`; it becomes the `## Summary` of the generated notes. Preview the notes with `node tools/release-helper.mjs <X.Y.Z> --print-notes`.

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
