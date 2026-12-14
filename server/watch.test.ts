// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fingerprint, watchOpenSpec, type WatchOptions } from "./watch";

const FAST: WatchOptions = { debounceMs: 20, slowPollMs: 100, fastPollMs: 50 };

function waitFor(predicate: () => boolean, timeoutMs = 3_000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - started > timeoutMs) return reject(new Error("timed out waiting for change"));
      setTimeout(tick, 20);
    };
    tick();
  });
}

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

async function withWorkspace(fn: (cwd: string) => Promise<void>) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "openspec-watch-"));
  try {
    await fn(cwd);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test("fingerprint is empty for a missing directory and changes with content", async () => {
  await withWorkspace(async (cwd) => {
    const root = path.join(cwd, "openspec");
    assert.equal(await fingerprint(root), "");
    await mkdir(path.join(root, "specs", "auth"), { recursive: true });
    const empty = await fingerprint(root);
    assert.notEqual(empty, "");
    await writeFile(path.join(root, "specs", "auth", "spec.md"), "# Auth\n");
    assert.notEqual(await fingerprint(root), empty);
  });
});

for (const native of [true, false]) {
  const mode = native ? "native" : "polling";
  // Native mode: keep the safety-net poll out of the way so fs.watch alone must deliver.
  const opts: WatchOptions = native ? { ...FAST, slowPollMs: 60_000, native } : { ...FAST, native };

  test(`${mode}: stays open until aborted and reports edits`, async () => {
    await withWorkspace(async (cwd) => {
      const root = path.join(cwd, "openspec");
      await mkdir(path.join(root, "specs", "auth"), { recursive: true });
      await writeFile(path.join(root, "specs", "auth", "spec.md"), "# Auth\n");

      let changes = 0;
      let settled = false;
      const controller = new AbortController();
      const done = watchOpenSpec(cwd, () => changes++, controller.signal, opts);
      void done.then(() => (settled = true));

      await settle();
      assert.equal(settled, false, "handler promise must stay pending while subscribed");
      assert.equal(changes, 0, "no change event without a change");

      await writeFile(path.join(root, "specs", "auth", "spec.md"), "# Auth\n\nEdited.\n");
      await waitFor(() => changes >= 1);

      controller.abort();
      await done;
      assert.equal(settled, true);
      const after = changes;
      await writeFile(path.join(root, "specs", "auth", "spec.md"), "# Auth\n\nAgain.\n");
      await settle();
      assert.equal(changes, after, "no events after abort");
    });
  });

  test(`${mode}: reports openspec/ created after subscribing`, async () => {
    await withWorkspace(async (cwd) => {
      let changes = 0;
      const controller = new AbortController();
      const done = watchOpenSpec(cwd, () => changes++, controller.signal, opts);
      await settle();

      await mkdir(path.join(cwd, "openspec", "changes", "add-sso"), { recursive: true });
      await waitFor(() => changes >= 1);

      const before = changes;
      await writeFile(path.join(cwd, "openspec", "changes", "add-sso", "tasks.md"), "- [ ] one\n");
      await waitFor(() => changes > before);

      controller.abort();
      await done;
    });
  });
}

test("an already aborted signal resolves immediately", async () => {
  await withWorkspace(async (cwd) => {
    const controller = new AbortController();
    controller.abort();
    await watchOpenSpec(cwd, () => assert.fail("no events expected"), controller.signal, FAST);
  });
});

test("fingerprint returns empty for a symlinked openspec root and ignores symlinked entries", async () => {
  await withWorkspace(async (tmp) => {
    const outside = path.join(tmp, "outside");
    await mkdir(path.join(outside, "nested"), { recursive: true });
    await writeFile(path.join(outside, "target.md"), "v1");
    await writeFile(path.join(outside, "nested", "item.md"), "n1");

    const symWorkspace = path.join(tmp, "sym-workspace");
    await mkdir(symWorkspace, { recursive: true });
    await symlink(outside, path.join(symWorkspace, "openspec"));
    assert.equal(await fingerprint(path.join(symWorkspace, "openspec")), "");

    const realRoot = path.join(tmp, "real-workspace", "openspec");
    await mkdir(path.join(realRoot, "specs", "auth"), { recursive: true });
    await writeFile(path.join(realRoot, "specs", "auth", "spec.md"), "# Auth\n");
    await symlink(path.join(outside, "target.md"), path.join(realRoot, "specs", "auth", "linked.md"));
    await symlink(outside, path.join(realRoot, "specs", "linked-dir"));

    const before = await fingerprint(realRoot);
    assert.ok(!before.includes("linked.md"));
    assert.ok(!before.includes("linked-dir"));

    await writeFile(path.join(outside, "target.md"), "v2 with longer content");
    await writeFile(path.join(outside, "nested", "item.md"), "n2 with longer content");
    assert.equal(await fingerprint(realRoot), before);
  });
});
