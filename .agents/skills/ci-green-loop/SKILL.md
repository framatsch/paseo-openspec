---
name: ci-green-loop
description: Diagnose and repair paseo-openspec GitHub Actions failures in bounded iterations with explicit commit and push authorization.
---

# CI Green Loop

Use this workflow when GitHub Actions (`.github/workflows/ci.yml`) fails.

1. **Confirm scope & authorization**:
   Check current branch and `git status --short`. Confirm which branch/run is in scope and whether commits and pushes are explicitly authorized. Never mutate `main` or force-push without explicit permission.
2. **Inspect CI run**:
   Run `gh run list --limit 5`, identify the failing run ID, and inspect logs with `gh run view <run-id> --log-failed` (or `gh run view --job <job-id> --log-failed`).
3. **Reproduce & diagnose locally**:
   Read the failing source/test files and reproduce with the exact CI commands:
   `npm ci` (if lockfile changed), `npm run typecheck`, `npm test`, `npm run test:tools`, `npm run audit:client`.
4. **Apply minimal fix & verify**:
   Fix the root cause while preserving Paseo bundler boundaries, cross-platform RN rules, and SPDX headers. Re-run the full local verification suite.
5. **Bounded iterations**:
   Commit (via `safe-commit` + `commit-helper`) and push only when authorized, then watch the triggered CI run (`gh run watch <run-id>`). Stop on success, missing permissions/secrets, repeated identical failure, or after **3 iterations** maximum. Report run ID, root cause, changed files, and actual CI status.
