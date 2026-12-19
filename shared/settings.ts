// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { changeAction, DEFAULT_ACTIONS } from "./actions";

/**
 * Which worktrees the panel's worktree switcher offers:
 * - `all`: Paseo workspaces of the project plus every git worktree of the repository
 * - `paseo`: only Paseo workspaces of the project
 * - `off`: hide the worktree switcher
 */
export const WORKTREE_SOURCES = ["all", "paseo", "off"] as const;
export type WorktreeSourceMode = (typeof WORKTREE_SOURCES)[number];

export const viewerSettings = defineSettings({
  id: "viewer",
  scope: "host",
  version: 1,
  schema: z.object({
    worktreeSource: z.enum(WORKTREE_SOURCES).default("all"),
    /** Change action buttons; see shared/actions.ts. */
    actions: z.array(changeAction).default(DEFAULT_ACTIONS),
  }),
});
