// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import type { ChangeSummary } from "../shared/model";
import {
  baseName,
  buildWorktreeMatrix,
  changeName,
  normalizePath,
  orderColumns,
  parseWorktreePorcelain,
  type WorktreeColumn,
} from "../shared/worktrees";

const change = (id: string, tasks: [number, number] | null = null, archivedOn: string | null = null): ChangeSummary => ({
  id: archivedOn ? `${archivedOn}-${id}` : id,
  archived: archivedOn !== null,
  archivedOn,
  artifactCount: 1,
  parts: [],
  summary: null,
  capabilities: [],
  deltas: [],
  deltaCount: 0,
  tasks: tasks ? { done: tasks[0], total: tasks[1] } : null,
});

const column = (key: string, changes: ChangeSummary[], extra: Partial<WorktreeColumn> = {}): WorktreeColumn => ({
  key,
  label: key,
  branch: key,
  current: false,
  primary: false,
  changes,
  ...extra,
});

test("changeName strips the archive date prefix", () => {
  assert.equal(changeName(change("add-auth", null, "2026-03-01")), "add-auth");
  assert.equal(changeName(change("add-auth")), "add-auth");
});

test("rows cover changes active in any worktree, sorted by name", () => {
  const rows = buildWorktreeMatrix([
    column("main", [change("b-feature", [1, 4])]),
    column("wt", [change("a-feature", [0, 2]), change("b-feature", [3, 4])]),
  ]);
  assert.deepEqual(rows.map((r) => r.id), ["a-feature", "b-feature"]);
  assert.equal(rows[0]!.onlyIn, "wt");
  assert.equal(rows[0]!.cells[0], null);
  assert.equal(rows[1]!.onlyIn, null);
  assert.equal(rows[1]!.divergent, true);
});

test("identical progress is not divergent", () => {
  const [row] = buildWorktreeMatrix([
    column("main", [change("x", [2, 3])]),
    column("wt", [change("x", [2, 3])]),
  ]);
  assert.equal(row!.divergent, false);
});

test("archived copies show up next to active ones but do not create rows", () => {
  const rows = buildWorktreeMatrix([
    column("main", [change("done-elsewhere", [3, 3], "2026-02-01"), change("only-archived", null, "2026-01-01")]),
    column("wt", [change("done-elsewhere", [2, 3])]),
  ]);
  assert.deepEqual(rows.map((r) => r.id), ["done-elsewhere"]);
  assert.equal(rows[0]!.cells[0]!.archived, true);
  assert.equal(rows[0]!.onlyIn, null);
  // Archived copies are ignored for progress divergence.
  assert.equal(rows[0]!.divergent, false);
});

test("an active copy wins over an archived one in the same worktree", () => {
  const [row] = buildWorktreeMatrix([column("main", [change("x", null, "2026-01-01"), change("x", [1, 2])])]);
  assert.equal(row!.cells[0]!.archived, false);
});

test("orderColumns puts current, then primary, then others by label", () => {
  const ordered = orderColumns([
    column("z", []),
    column("main", [], { primary: true }),
    column("b", []),
    column("here", [], { current: true }),
  ]);
  assert.deepEqual(ordered.map((c) => c.key), ["here", "main", "b", "z"]);
});

test("parseWorktreePorcelain reads NUL-separated output", () => {
  const out = [
    "worktree /repo", "HEAD aaa", "branch refs/heads/main", "",
    "worktree /repo/.claude/worktrees/x", "HEAD bbb", "branch refs/heads/feature/x", "locked reason", "",
    "worktree /tmp/detached", "HEAD ccc", "detached", "",
    "worktree /tmp/gone", "HEAD ddd", "branch refs/heads/gone", "prunable gitdir file points to non-existent location", "",
  ].join("\0");
  assert.deepEqual(parseWorktreePorcelain(out), [
    { path: "/repo", branch: "main", head: "aaa", main: true, locked: false },
    { path: "/repo/.claude/worktrees/x", branch: "feature/x", head: "bbb", main: false, locked: true },
    { path: "/tmp/detached", branch: null, head: "ccc", main: false, locked: false },
  ]);
});

test("parseWorktreePorcelain reads line-separated output and skips bare entries", () => {
  const out = "worktree /srv/repo.git\nbare\n\nworktree /srv/wt\nHEAD eee\nbranch refs/heads/dev\n\n";
  assert.deepEqual(parseWorktreePorcelain(out), [
    { path: "/srv/wt", branch: "dev", head: "eee", main: false, locked: false },
  ]);
  assert.deepEqual(parseWorktreePorcelain(""), []);
});

test("normalizePath and baseName", () => {
  assert.equal(normalizePath("/a/b/"), "/a/b");
  assert.equal(normalizePath("C:\\work\\repo\\"), "C:/work/repo");
  assert.equal(normalizePath("/"), "/");
  assert.equal(baseName("/repo/.claude/worktrees/strategy-templates/"), "strategy-templates");
});
