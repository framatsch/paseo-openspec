// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFile } from "node:child_process";
import type { WorktreeList } from "../shared/model";
import { parseWorktreePorcelain } from "../shared/worktrees";

/** Lists the git worktrees of the repository containing `cwd`. Read-only; never throws. */
export function listWorktrees(cwd: string): Promise<WorktreeList> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["worktree", "list", "--porcelain", "-z"],
      { cwd, timeout: 10_000, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          // ENOENT: git missing. Anything else (not a repository, missing cwd): no worktrees.
          resolve({ available: (error as NodeJS.ErrnoException).code !== "ENOENT", worktrees: [] });
          return;
        }
        resolve({ available: true, worktrees: parseWorktreePorcelain(String(stdout)) });
      },
    );
  });
}
