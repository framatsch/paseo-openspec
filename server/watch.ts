// SPDX-License-Identifier: AGPL-3.0-or-later
import { watch, type FSWatcher } from "node:fs";
import { findRoot } from "./scan";

/**
 * Watches the openspec directory of `cwd` and calls `onChange` (debounced).
 * Recursive fs.watch needs Node >= 20 on Linux. Missing directory: no events (see TODO).
 */
export async function watchOpenSpec(
  cwd: string,
  onChange: () => void,
  signal: AbortSignal,
): Promise<void> {
  const root = await findRoot(cwd);
  if (!root || signal.aborted) return;
  let timer: NodeJS.Timeout | null = null;
  let watcher: FSWatcher | null = null;
  try {
    watcher = watch(root, { recursive: true }, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(onChange, 300);
    });
    watcher.on("error", (error) => console.error("openspec watch failed", root, error));
  } catch (error) {
    console.error("openspec watch unavailable", root, error);
    return;
  }
  signal.addEventListener(
    "abort",
    () => {
      if (timer) clearTimeout(timer);
      watcher?.close();
    },
    { once: true },
  );
}
