// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import { changeDoc, scanResult, specDoc, worktreeList } from "./model";

/** Spec topic and change folder names; rejects path separators and `..`. */
const entryId = z.string().regex(/^[A-Za-z0-9._-]+$/).refine((id) => id !== "." && id !== "..");

/** Absolute workspace directory on the daemon host (WorkspaceSnapshot.directory). */
const cwd = z.string().min(1);

export const scanRpc = defineRpc({
  name: "openspec.scan",
  input: z.object({ cwd }),
  output: scanResult,
});

export const readSpecRpc = defineRpc({
  name: "openspec.spec",
  input: z.object({ cwd, id: entryId }),
  output: specDoc,
});

export const readChangeRpc = defineRpc({
  name: "openspec.change",
  input: z.object({ cwd, id: entryId, archived: z.boolean() }),
  output: changeDoc,
});

/** Git worktrees of the repository that contains `cwd`. */
export const worktreesRpc = defineRpc({
  name: "openspec.worktrees",
  input: z.object({ cwd }),
  output: worktreeList,
});

export const watchSubscription = defineSubscription({
  name: "openspec.watch",
  input: z.object({ cwd }),
  event: z.object({ type: z.literal("changed") }),
});
