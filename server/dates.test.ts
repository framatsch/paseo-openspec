// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm, appendFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { entryKey, linkArchived, parseGitLog } from "./dates";
import { scan } from "./scan";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "__fixtures__");

test("entryKey maps paths to entries", () => {
  assert.equal(entryKey("specs/auth/spec.md"), "specs/auth");
  assert.equal(entryKey("changes/add-sso/specs/auth/spec.md"), "changes/add-sso");
  assert.equal(entryKey("changes/archive/2026-10-01-init-auth/tasks.md"), "changes/archive/2026-10-01-init-auth");
  assert.equal(entryKey("changes/archive/notes.md"), null);
  assert.equal(entryKey("config.yaml"), null);
  assert.equal(entryKey("changes\\add-sso\\proposal.md"), "changes/add-sso");
});

test("parseGitLog: newest commit is the update, oldest the creation", () => {
  const log =
    "\0" + "2026-03-01T10:00:00+00:00\n\nchanges/a/tasks.md\nspecs/x/spec.md\n" +
    "\0" + "2026-01-01T10:00:00+00:00\n\nchanges/a/proposal.md\nchanges/a/tasks.md\n";
  const spans = parseGitLog(log);
  const a = spans.get("changes/a");
  assert.equal(a?.updated, Date.parse("2026-03-01T10:00:00Z"));
  assert.equal(a?.created, Date.parse("2026-01-01T10:00:00Z"));
  assert.equal(spans.get("specs/x")?.created, Date.parse("2026-03-01T10:00:00Z"));
});

test("linkArchived keeps the creation date of the moved change", () => {
  const spans = parseGitLog(
    "\0" + "2026-03-01T00:00:00Z\n\nchanges/archive/2026-03-01-a/tasks.md\nchanges/a/tasks.md\n" +
    "\0" + "2026-01-01T00:00:00Z\n\nchanges/a/proposal.md\n",
  );
  linkArchived(spans);
  const archived = spans.get("changes/archive/2026-03-01-a");
  assert.equal(archived?.created, Date.parse("2026-01-01T00:00:00Z"));
  assert.equal(archived?.updated, Date.parse("2026-03-01T00:00:00Z"));
});

test("scan: file times without git history", async () => {
  const result = await scan(fixtures);
  assert.ok(result.specs[0].updatedAt);
  assert.ok(result.changes.every((c) => c.createdAt && c.updatedAt));
});

function gitAvailable(): boolean {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

test("scan: dates from a real git history, archive move, uncommitted edit", { skip: !gitAvailable() }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "openspec-dates-"));
  try {
    await cp(path.join(fixtures, "openspec"), path.join(dir, "openspec"), { recursive: true });
    const git = (args: string[], date?: string) =>
      execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
        env: { ...process.env, ...(date ? { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } : {}) },
        stdio: "ignore",
      });
    git(["init", "-q"]);
    git(["add", "."]);
    git(["commit", "-q", "-m", "one"], "2026-01-01T10:00:00Z");
    await appendFile(path.join(dir, "openspec/changes/add-sso/tasks.md"), "\n- [x] extra\n");
    git(["commit", "-q", "-am", "two"], "2026-02-01T10:00:00Z");

    let result = await scan(dir);
    let sso = result.changes.find((c) => c.id === "add-sso");
    assert.equal(sso?.createdAt, "2026-01-01T10:00:00.000Z");
    assert.equal(sso?.updatedAt, "2026-02-01T10:00:00.000Z");
    assert.equal(result.specs[0].updatedAt, "2026-01-01T10:00:00.000Z");

    git(["mv", "openspec/changes/add-sso", "openspec/changes/archive/2026-03-01-add-sso"]);
    git(["commit", "-q", "-m", "archive"], "2026-03-01T10:00:00Z");
    result = await scan(dir);
    sso = result.changes.find((c) => c.id === "2026-03-01-add-sso");
    assert.equal(sso?.createdAt, "2026-01-01T10:00:00.000Z");
    assert.equal(sso?.updatedAt, "2026-03-01T10:00:00.000Z");

    // Uncommitted edit: the update time follows the file, creation stays with git.
    await appendFile(path.join(dir, "openspec/specs/auth/spec.md"), "\n");
    result = await scan(dir);
    const auth = result.specs.find((s) => s.id === "auth");
    assert.equal(auth?.createdAt, "2026-01-01T10:00:00.000Z");
    assert.ok(Date.parse(auth?.updatedAt ?? "") > Date.parse("2026-06-01T00:00:00Z"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
