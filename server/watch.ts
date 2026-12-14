// SPDX-License-Identifier: AGPL-3.0-or-later
import { watch, type FSWatcher } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import path from "node:path";

export interface WatchOptions {
  /** Quiet period before a burst of file events is reported. */
  debounceMs?: number;
  /** Poll interval while native watching works (safety net for missed events). */
  slowPollMs?: number;
  /** Poll interval when native watching is unavailable. */
  fastPollMs?: number;
  /** Set to false to skip `fs.watch` and rely on polling only (tests, exotic filesystems). */
  native?: boolean;
}

async function collectFingerprint(dir: string, prefix: string, out: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => null);
  if (entries === null) return;
  await Promise.all(
    entries.map(async (entry) => {
      if (entry.isSymbolicLink()) return;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      const s = await lstat(full).catch(() => null);
      if (!s || s.isSymbolicLink()) return;
      out.push(`${rel}\0${s.size}\0${s.mtimeMs}`);
      if (s.isDirectory()) {
        await collectFingerprint(full, rel, out);
      }
    }),
  );
}

/**
 * Cheap fingerprint of `root`: relative path, size and mtime of every real entry (never following symlinks).
 * `""` when the directory does not exist or is a symlink.
 */
export async function fingerprint(root: string): Promise<string> {
  const rootStat = await lstat(root).catch(() => null);
  if (!rootStat?.isDirectory()) return "";
  const parts: string[] = [];
  await collectFingerprint(root, "", parts);
  return "dir\n" + parts.sort().join("\n");
}

/**
 * Watches `<cwd>/openspec` and calls `onChange` (debounced) whenever its content changes,
 * including the directory being created or removed after the watch started.
 *
 * Native `fs.watch` (recursive; Node >= 20 on Linux) is the primary source. A periodic
 * fingerprint poll catches filesystems that deliver no events and takes over completely
 * when `fs.watch` is unavailable.
 *
 * The returned promise settles only when `signal` aborts: Paseo closes a subscription as
 * soon as its handler's promise settles.
 */
export function watchOpenSpec(
  cwd: string,
  onChange: () => void,
  signal: AbortSignal,
  options: WatchOptions = {},
): Promise<void> {
  const { debounceMs = 300, slowPollMs = 15_000, fastPollMs = 2_000, native = true } = options;
  const base = path.resolve(cwd);
  const root = path.join(base, "openspec");

  let closed = false;
  let lastPrint: string | null = null;
  let debounce: NodeJS.Timeout | null = null;
  let pollTimer: NodeJS.Timeout | null = null;
  let polling = false;
  let rootWatcher: FSWatcher | null = null;
  let baseWatcher: FSWatcher | null = null;
  let nativeBroken = !native;

  const report = async () => {
    const print = await fingerprint(root);
    if (closed) return;
    const changed = lastPrint !== null && print !== lastPrint;
    lastPrint = print;
    if (changed) onChange();
  };

  const schedule = () => {
    if (closed) return;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      void armRoot().then(report);
    }, debounceMs);
  };

  const closeRoot = () => {
    rootWatcher?.close();
    rootWatcher = null;
  };

  /** Starts the recursive watcher once `openspec/` exists; drops it when the directory is gone. */
  const armRoot = async () => {
    if (closed || nativeBroken) return;
    const exists = await lstat(root).then((s) => s.isDirectory(), () => false);
    if (closed) return;
    if (!exists) {
      closeRoot();
      return;
    }
    if (rootWatcher) return;
    try {
      rootWatcher = watch(root, { recursive: true }, schedule);
      rootWatcher.on("error", (error) => {
        // Typically the directory was removed or replaced; re-evaluate on the next tick.
        console.error("openspec watch failed", root, error);
        closeRoot();
        schedule();
      });
    } catch (error) {
      console.error("openspec watch unavailable, polling instead", root, error);
      nativeBroken = true;
      restartPoll();
    }
  };

  const armBase = () => {
    if (nativeBroken) return;
    try {
      baseWatcher = watch(base, (_event, name) => {
        if (name === null || String(name) === "openspec") schedule();
      });
      baseWatcher.on("error", (error) => {
        console.error("workspace watch failed, polling instead", base, error);
        baseWatcher?.close();
        baseWatcher = null;
        nativeBroken = true;
        closeRoot();
        restartPoll();
      });
    } catch (error) {
      console.error("workspace watch unavailable, polling instead", base, error);
      nativeBroken = true;
    }
  };

  const poll = async () => {
    if (polling || closed) return;
    polling = true;
    try {
      await armRoot();
      await report();
    } finally {
      polling = false;
    }
  };

  function restartPoll() {
    if (closed) return;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => void poll(), nativeBroken ? fastPollMs : slowPollMs);
  }

  return new Promise<void>((resolve) => {
    const stop = () => {
      closed = true;
      if (debounce) clearTimeout(debounce);
      if (pollTimer) clearInterval(pollTimer);
      closeRoot();
      baseWatcher?.close();
      baseWatcher = null;
      resolve();
    };
    if (signal.aborted) {
      stop();
      return;
    }
    signal.addEventListener("abort", stop, { once: true });

    armBase();
    restartPoll();
    void armRoot()
      .then(() => fingerprint(root))
      .then((print) => {
        if (lastPrint === null) lastPrint = print;
      });
  });
}
