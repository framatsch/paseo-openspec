// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFile } from "node:child_process";
import type { ValidationResult } from "../shared/model";

/**
 * Runs `openspec validate --all --json` in the workspace.
 * The report is passed through unmapped; mapping findings to specs is an open TODO.
 */
export function validate(cwd: string): Promise<ValidationResult> {
  return new Promise((resolve) => {
    execFile(
      "openspec",
      ["validate", "--all", "--json"],
      { cwd, timeout: 60_000, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && (error as NodeJS.ErrnoException).code === "ENOENT") {
          resolve({ available: false, exitCode: null, report: null, stderr: "openspec CLI not found on the daemon host" });
          return;
        }
        let report: unknown = null;
        try {
          report = stdout.trim() ? JSON.parse(stdout) : null;
        } catch {
          report = stdout;
        }
        const code = error && typeof error.code === "number" ? error.code : error ? 1 : 0;
        resolve({ available: true, exitCode: code, report, stderr: String(stderr) });
      },
    );
  });
}
